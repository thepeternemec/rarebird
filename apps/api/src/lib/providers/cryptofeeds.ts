/**
 * Source-first crypto ingestion.
 *
 * The catalog path is asset-first: one Google News query per topic, which scales
 * with the number of assets. Crypto-native publishers invert that — a handful of
 * feeds carries every coin in one request, so the long tail costs nothing beyond
 * mapping a headline to the assets it actually names.
 *
 * Parsing is deliberately minimal (title, link, date, id, supplied excerpt) and hands everything to
 * the existing `persistNews` path, so date windows, entity cleanup, per-topic
 * dedupe and provenance behave exactly as they do for every other source.
 */

export interface CryptoFeed {
  id: string;
  publisher: string;
  url: string;
}

/** Direct publisher endpoints. The collector deliberately rejects redirects. */
export const CRYPTO_FEEDS: readonly CryptoFeed[] = [
  { id: "coindesk", publisher: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { id: "cointelegraph", publisher: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { id: "decrypt", publisher: "Decrypt", url: "https://decrypt.co/feed" },
  { id: "utoday", publisher: "U.Today", url: "https://u.today/rss.php" },
  { id: "theblock", publisher: "The Block", url: "https://www.theblock.co/rss.xml" },
  { id: "bitcoinmagazine", publisher: "Bitcoin Magazine", url: "https://bitcoinmagazine.com/feed" },
  { id: "cryptoslate", publisher: "CryptoSlate", url: "https://cryptoslate.com/feed/" },
  { id: "cryptopotato", publisher: "CryptoPotato", url: "https://cryptopotato.com/feed/" },
  { id: "cryptopolitan", publisher: "Cryptopolitan", url: "https://www.cryptopolitan.com/feed/" },
];

export interface FeedItem {
  title: string;
  url: string;
  published_at: string | null;
  provider_uri: string;
  publisher: string;
  /** Only publisher-supplied inline RSS/Atom excerpt fields; never a headline fallback. */
  excerpt: string;
}

// A 200 response may be an HTML interstitial. A genuine feed with zero new
// items is still a successful read. Only inspect the root, never item markup.
export function assertFeedXml(xml: string): void {
  let root = xml.slice(0, 8192).trimStart();
  while (root) {
    const end = root.startsWith("<?") ? "?>" : root.startsWith("<!--") ? "-->" : root.startsWith("<!DOCTYPE") ? ">" : null;
    if (!end) break;
    const pos = root.indexOf(end);
    if (pos < 0) throw new Error("invalid_feed");
    root = root.slice(pos + end.length).trimStart();
  }
  if (!/^<(?:rss|feed|rdf:RDF)(?:\s|\/?>)/i.test(root)) throw new Error("invalid_feed");
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", middot: "·", bull: "•",
};

/** Feed text is publisher copy: decode the entities we emit back to, never execute markup. */
export function decodeText(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    // Strip real markup before decoding, so a literal "&lt;tag&gt;" survives as text.
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => numericEntity(hex, 16))
    .replace(/&#(\d+);/g, (_, dec: string) => numericEntity(dec, 10))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/\s+/g, " ")
    .trim();
}

function numericEntity(value: string, radix: number): string {
  const code = Number.parseInt(value, radix);
  return Number.isFinite(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
    ? String.fromCodePoint(code) : "\uFFFD";
}

/** Bounded HTML-to-text for excerpts, including entity-encoded HTML in RSS descriptions. */
export function feedExcerpt(value: string, title: string): string {
  let text = value.slice(0, 65_536).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Decode a bounded number of layers before stripping active elements and all markup.
  for (let pass = 0; pass < 3; pass++) {
    text = text.replace(/&#x([0-9a-f]+);/gi, (_, code: string) => numericEntity(code, 16))
      .replace(/&#(\d+);/g, (_, code: string) => numericEntity(code, 10))
      .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
  }
  text = text.replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style|iframe|object|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<[^>]*(?:>|$)/g, " ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ").trim();
  const plain = text.slice(0, 320).replace(/[\uD800-\uDBFF]$/u, "");
  const comparable = (copy: string) => copy.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const key = comparable(plain);
  return key && key !== comparable(title) && key !== comparable(title.slice(0, 320)) ? plain : "";
}

const rawTag = (block: string, name: string): string | null =>
  new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block)?.[1] ?? null;

const tag = (block: string, names: string[]): string | null => {
  for (const name of names) {
    const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block);
    if (match?.[1]) {
      const value = decodeText(match[1]);
      if (value) return value;
    }
  }
  return null;
};

/** RSS `<item>` and Atom `<entry>` in one pass; anything malformed is skipped, never guessed. */
export function parseFeed(xml: string, publisher: string): FeedItem[] {
  const lower = xml.toLowerCase();
  const opening = /<(item|entry)\b[^>]*>/gi;
  const items: FeedItem[] = [];
  let match: RegExpExecArray | null;
  while ((match = opening.exec(xml))) {
    // Advance once per complete block; repeated unmatched opening tags cannot
    // trigger quadratic rescans and hold the shared collection deadline.
    const close = `</${match[1]!.toLowerCase()}>`;
    const end = lower.indexOf(close, opening.lastIndex);
    if (end < 0) break;
    const block = xml.slice(match.index, end + close.length);
    opening.lastIndex = end + close.length;
    const title = tag(block, ["title"]);
    const atomLink = [...block.matchAll(/<link\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*\/?\s*>/gi)]
      .find(match => !/\brel\s*=\s*["'](?!alternate["'])/i.test(match[0]));
    const link = tag(block, ["link"]) ?? (atomLink ? decodeText(atomLink[2]!) : null);
    const date = tag(block, ["pubDate", "published", "updated", "dc:date", "date"]);
    const guid = tag(block, ["guid", "id"]) ?? link;
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;
    const stamp = date ? new Date(date) : null;
    let excerpt = "";
    for (const field of ["description", "summary", "content:encoded", "content"]) {
      const raw = rawTag(block, field);
      if (raw) excerpt = feedExcerpt(raw, title);
      if (excerpt) break;
    }
    items.push({
      title,
      url: link,
      published_at: stamp && Number.isFinite(stamp.getTime()) ? stamp.toISOString() : null,
      provider_uri: guid ?? link,
      publisher,
      excerpt,
    });
  }
  return items;
}

export interface AssetNameIndex {
  /** normalized phrase → beat ids. A phrase owned by several assets is ambiguous and unusable. */
  names: Map<string, string[]>;
  /** ticker → beat id, matched only in explicit market forms such as $SOL or SOL/USDT. */
  tickers: Map<string, string>;
  /** beat id → ticker, for deciding whether a common-word label was explicitly identified. */
  tickerById: Map<string, string>;
}

export interface NameableBeat {
  beat_id: string;
  label: string;
  ticker: string;
  keywords: string[];
}

const normalize = (value: string) => value
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Catalog labels that are ordinary English words. A crypto publisher writes about
 * crypto all day, so "context" cannot separate "Is Safe (for Now)" from a Safe
 * token; these need an explicit market form — $CASH, CASH/USDT or (CASH) — before
 * a prose mention is allowed to become an asset mapping.
 */
const NON_IDENTIFYING = new Set([
  "cap", "cash", "comedian", "dolphin", "four", "gas", "gate", "genius", "grass", "holo", "just", "kite",
  "lighter", "nano", "oasis", "olympus", "orca", "pearl", "plasma", "prom", "rain", "railgun", "render",
  "request", "safe", "score", "seeker", "shuffle", "sky", "spark", "sushi", "temple", "turbo", "venus",
  "vision", "beam", "dash", "flare", "flow", "fluid", "golem", "jupiter", "monad", "quant", "near", "strategy",
  "curve", "sand", "mana", "one", "link", "dot", "atom", "arb", "gmx", "optimism",
]);
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const quoteCurrency = "(?:USD[TC]?|BTC|ETH|EUR|BNB|XRP)";
const marketForm = new RegExp(`\\$?\\b([A-Za-z0-9]{2,10})\\s*[/-]\\s*${quoteCurrency}\\b|\\$([A-Za-z0-9]{2,10})\\b`, "g");
/** $TICKER, TICKER/USD…, or a parenthesised (TICKER): the author named the instrument. */
function explicitTickerForm(title: string, ticker: string): boolean {
  const symbol = escapeRegExp(ticker);
  return new RegExp(`\\$${symbol}\\b|\\b${symbol}\\s*[/-]\\s*${quoteCurrency}\\b|\\(\\s*${symbol}\\s*\\)`, "i").test(title);
}
/** "Optimism token", "Safe network": the word is attached to an identifying noun. */
function namingForm(title: string, phrase: string): boolean {
  return new RegExp(`\\b${escapeRegExp(phrase)}\\s+(?:token|coin|network|protocol|chain|blockchain|mainnet|foundation|labs|dao)\\b`, "i").test(title);
}
const isTickerLike = (value: string) => /^[A-Z0-9]{1,6}$/.test(value);

export function buildNameIndex(beats: readonly NameableBeat[]): AssetNameIndex {
  const names = new Map<string, string[]>();
  const tickers = new Map<string, string>();
  const tickerById = new Map<string, string>();
  const add = (phrase: string, beatId: string) => {
    const key = normalize(phrase);
    if (!key) return;
    const owners = names.get(key) ?? [];
    if (!owners.includes(beatId)) owners.push(beatId);
    names.set(key, owners);
  };
  for (const beat of beats) {
    add(beat.label, beat.beat_id);
    for (const keyword of beat.keywords) {
      // A bare symbol is handled by the explicit $/pair rule, never as prose.
      if (!keyword || isTickerLike(keyword)) continue;
      add(keyword, beat.beat_id);
    }
    const ticker = beat.ticker.toUpperCase();
    if (/^[A-Z0-9]{2,10}$/.test(ticker)) {
      const owner = tickers.get(ticker);
      tickers.set(ticker, owner !== undefined && owner !== beat.beat_id ? "" : beat.beat_id);
      tickerById.set(beat.beat_id, ticker);
    }
  }
  return { names, tickers, tickerById };
}

export interface AssetMatch {
  beat_id: string;
  /** How the asset was identified, so a caller can explain a mapping. */
  via: "name" | "ticker";
  phrase: string;
}

/**
 * Longest non-overlapping name wins, so "Bitcoin Cash" never also tags Bitcoin.
 * A phrase shared by several assets is dropped rather than assigned to all of them.
 */
export function matchAssets(title: string, index: AssetNameIndex, limit = 3): AssetMatch[] {
  // An instrument quoted in XRP or BNB does not also name the quote asset.
  // Strip just that occurrence before the label search, preserving any others.
  const symbols: string[] = [];
  const names = title.replace(marketForm, (form, base, cashtag) => {
    const symbol = (base ?? cashtag).toUpperCase();
    if (!index.tickers.has(symbol)) return form;
    symbols.push(symbol);
    return base ?? form;
  });
  const words = normalize(names).split(" ").filter(Boolean);
  if (!words.length) return [];
  const spans: Array<{ start: number; end: number; beat_id: string; phrase: string }> = [];
  for (let start = 0; start < words.length; start++) {
    for (let length = Math.min(4, words.length - start); length >= 1; length--) {
      const phrase = words.slice(start, start + length).join(" ");
      const owners = index.names.get(phrase);
      if (!owners || owners.length !== 1) continue;
      spans.push({ start, end: start + length, beat_id: owners[0]!, phrase });
    }
  }
  spans.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const taken: Array<{ start: number; end: number }> = [];
  const chosen: AssetMatch[] = [];
  const seen = new Set<string>();
  for (const span of spans) {
    if (chosen.length >= limit) break;
    if (taken.some(space => span.start < space.end && space.start < span.end)) continue;
    const ticker = index.tickerById.get(span.beat_id);
    if (!span.phrase.includes(" ") && NON_IDENTIFYING.has(span.phrase)
      && !(ticker && explicitTickerForm(title, ticker)) && !namingForm(title, span.phrase)) continue;
    if (seen.has(span.beat_id)) continue;
    seen.add(span.beat_id);
    taken.push({ start: span.start, end: span.end });
    chosen.push({ beat_id: span.beat_id, via: "name", phrase: span.phrase });
  }
  if (chosen.length < limit) {
    for (const symbol of symbols) {
      const beatId = index.tickers.get(symbol);
      if (!beatId || seen.has(beatId)) continue;
      seen.add(beatId);
      chosen.push({ beat_id: beatId, via: "ticker", phrase: symbol });
      if (chosen.length >= limit) break;
    }
  }
  return chosen;
}
