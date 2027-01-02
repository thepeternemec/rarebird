import { STOCKS, type Stock } from "@rarebird/contracts";

// Shared by the collector and the browser playground. Keep this module free of Node APIs.
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Use the same qualified names for RSS queries and identity matching. These
// short catalog labels can refer to an acronym, a person or a common noun.
const qualified = new Map<string, string[]>([
  ["APi", ["APi Group"]],
  ["Employers", ["Employers Holdings"]],
  ["Northern", ["Northern Trust"]],
  ["Cooper", ["CooperCompanies", "Cooper Companies"]],
  ["Crown", ["Crown Holdings"]],
  ["Dana", ["Dana Incorporated", "Dana Inc"]],
  ["Dave", ["Dave Inc", "Dave Incorporated"]],
  ["Waters", ["Waters Corporation", "Waters Corp"]],
  ["Williams", ["Williams Companies", "Williams Cos"]],
  ["Cummins", ["Cummins Inc", "Cummins Incorporated", "Cummins Engine", "Cummins Diesel"]],
  ["Spire", ["Spire Inc", "Spire Incorporated"]],
  [
    "ON Semiconductor",
    ["onsemi", "ON Semiconductor", "ON Semiconductor Corp", "ON Semiconductor Corporation"],
  ],
  ["City", ["City Holding Company", "City Holding Co"]],
  ["Hub", ["Hub Group"]],
  ["Booking", ["Booking Holdings", "Booking.com"]],
  ["Fox", ["Fox Corp", "Fox Corporation"]],
  ["Ball", ["Ball Corporation", "Ball Corp"]],
  ["Bill", ["BILL Holdings"]],
  ["Block", ["Block Inc"]],
  ["Box", ["Box Inc"]],
  [
    "Carnival",
    [
      "Carnival Corp",
      "Carnival Corporation",
      "Carnival Cruise Line",
      "Carnival Cruise Lines",
      "Carnival plc",
    ],
  ],
  ["Gap", ["Gap Inc"]],
  ["Match", ["Match Group"]],
  ["Post", ["Post Holdings"]],
  ["Snap", ["Snap Inc", "Snapchat"]],
  ["Target", ["Target Corp", "Target Corporation"]],
]);
const searchTerms = new Map([
  ["Alphabet", "Google"],
  ["Ford", "Ford Motor"],
  ["AMD", "Advanced Micro Devices"],
  ["Dow", "Dow Inc"],
  ["Visa", "Visa Inc"],
  ["Reliance", "Reliance Steel"],
  ["Nasdaq", "Nasdaq Inc"],
]);
export const companySearchTerm = (label: string) =>
  qualified.get(label)?.[0] ?? searchTerms.get(label) ?? label;

// A word like "guidance" elsewhere in a headline cannot identify the company.
// Only accept a short form when issuer language directly follows the name.
const shortForms = new Set([
  "Apple",
  "Ball",
  "Bill",
  "Block",
  "Box",
  "Booking",
  "Carnival",
  "Cummins",
  "Dave",
  "Spire",
  "Waters",
  "Williams",
  "Fox",
  "Gap",
  "Match",
  "People",
  "Snap",
  "Target",
]);
const issuerContext = String.raw`(?=(?:['’]s|,)?\s+(?:Inc(?:orporated)?|Corp(?:oration)?|shares|stock|earnings|CEO|CFO|dividend|buyback|revenue|guidance|acquires|reports|announces|(?:raises|cuts|withdraws) (?:its )?(?:guidance|outlook|dividend))\b)`;
const cumminsRecall = String.raw`(?=\s+recalls?\s+(?:[\d,]+\s+)?(?:diesel\s+)?(?:engines?|trucks?|generators?)\b)`;
const appleProducts = /\b(?:iPhones?|iPads?|macOS|App Store|Tim Cook)\b/i;
function aliasPattern(name: string, label: string) {
  // "on semiconductor capacity" is an ordinary preposition. Legal names,
  // onsemi and explicit ON tickers have their own matches.
  if (name === "ON Semiconductor") return /\bON (?:[Ss]emiconductor|SEMICONDUCTOR)\b/;
  const literal = escape(name).replace(/ (Inc|Corp|Incorporated|Corporation)$/, ",? $1");
  let suffix = "";
  if (name === label && name !== "Apple" && shortForms.has(name)) {
    suffix = name === "Cummins" ? `(?:${issuerContext}|${cumminsRecall})` : issuerContext;
  }
  return new RegExp("\\b" + literal + "\\b" + suffix, "i");
}
const aliases = STOCKS.flatMap((stock) => {
  const fullNames = qualified.get(stock.label) ?? stock.keywords;
  const names = new Set(fullNames);
  if (!qualified.has(stock.label) || shortForms.has(stock.label)) names.add(stock.label);
  return [...names]
    .filter((name) => name.length > 2 && !/^[A-Z0-9]{1,6}$/.test(name))
    .map((name) => ({
      stock,
      name,
      lower: name.toLowerCase(),
      pattern: aliasPattern(name, stock.label),
    }));
}).sort((a, b) => b.name.length - a.name.length);
const appleIssuer = new RegExp("\\bApple\\b" + issuerContext, "i");
const symbols = new Map(STOCKS.map((s) => [s.ticker.toUpperCase(), s]));
// HP is a brand used in coverage of HP Inc. (HPQ), but the NYSE ticker
// belongs to Helmerich & Payne. A bare "HP announces" identifies neither.
const explicitOnly = new Set(["HP", "COO", "HR", "IT"]);
const ambiguousSymbols = new Set(["LPG", "ON", "ALL", "ICE"]);
const reviewIds = new Set(
  STOCKS.filter(
    (s) =>
      qualified.has(s.label) ||
      shortForms.has(s.label) ||
      explicitOnly.has(s.ticker) ||
      ambiguousSymbols.has(s.ticker) ||
      ["V", "RS", "NDAQ", "DOW", "KO", "ETN", "NE", "INTC", "GOOGL", "GOOG", "CRI"].includes(
        s.ticker,
      ),
  ).map((s) => s.beat_id),
);
// An all-caps name alone is ambiguous. In a direct comparison, accept the
// exact catalog name only when the opposite company is independently matched.
const comparison = /\s+(?:vs\.?|versus|or)\s+/i;
function comparisonPeer(title: string, known: Stock[]) {
  const [left, right] = title.split(comparison, 2);
  if (!left || !right) return;
  const before = left.match(/\b([A-Z][A-Z0-9]{2,5})$/)?.[1];
  const after = right.match(/^([A-Z][A-Z0-9]{2,5})(?=\s*[:?,!—–]|$)/)?.[1];
  for (const [symbol, opposite] of [
    [before, right],
    [after, left],
  ] as const) {
    if (!symbol) continue;
    const peer = symbols.get(symbol);
    if (!peer || peer.label !== symbol) continue;
    if (
      known.some(
        (s) =>
          s.beat_id !== peer.beat_id &&
          [s.label, ...s.keywords].some(
            (name) =>
              name.length > 2 && new RegExp("\\b" + escape(name) + "\\b", "i").test(opposite),
          ),
      )
    )
      return peer;
  }
}
// People in leadership headlines can share the names of listed companies.
// Keep issuers elsewhere in the headline and all explicit ticker references.
const boardAppointee =
  /\b(?:appoints?|elects?|names?|nominates?|hires?)\s+(?!(?:\w+ )?(?:technologies|inc|corp|corporation|group)\b)[\p{L}’'.-]+(?:\s+[\p{L}’'.-]+){1,3}(?=\s+(?:to (?:the |its )?(?:board|audit committee)|as (?:new |its )?(?:CEO|CFO|president|director|chair\w*|chief|head|VP))\b)/iu;
export function matchStocks(title: string): Stock[] {
  const matches = new Map<string, Stock>();
  for (const match of title.matchAll(
    /(?:\$|\b(?:NYSE|NASDAQ|Nasdaq):\s*|\((?![A-Za-z]+:))([A-Z][A-Z0-9.\-]{0,9})\b/g,
  )) {
    const symbol = match[1]!;
    // "(IT support)" is a description. Keep "(IT)", prices and exchange-qualified symbols.
    if (explicitOnly.has(symbol) && match[0].startsWith("(")) {
      const suffix = title.slice(match.index + match[0].length);
      const market = /^\s+(?:NYSE|NASDAQ|US\s+Equity|USD\s+\d+(?:\.\d+)?)\s*\)/i;
      if (/^\s+\p{L}/u.test(suffix) && !market.test(suffix)) continue;
    }
    const stock = symbols.get(symbol);
    if (stock) matches.set(stock.beat_id, stock);
  }
  // Remove only the incidental phrase from the alias search. Keep explicit
  // tickers, other companies and the original reporting intact.
  let remaining = title
    .replace(boardAppointee, " ")
    .replace(/\bC[ .-]+Spire\b/gi, " ")
    .replace(/\b(?:Eaton Vance|Noble Yeats)\b/gi, " ")
    .replace(/\bCoca[- ]Cola (?:HBC|Europacific Partners|FEMSA|Bottling)\b/gi, " ")
    .replace(/\bAmazon (?:lakes?|river|rainforest|basin)\b/gi, " ")
    .replace(/\b(?:price targets?|target cuts?(?=\s*(?:$|[.,:;!?]|by\b|from\b|to\b)))\b/gi, " ")
    .replace(/\b(?:Seth Rollins|Harrison Ford)\b/gi, " ")
    .replace(
      /\bCarter['’]s(?=\s+(?:son|daughter|wife|husband|brother|sister|mother|father|widow)\b)/gi,
      " ",
    )
    .replace(/(?<!H&R )\bblock[- ](?:transactions?|trades?|buybacks?|repurchases?)\b/gi, " ")
    .replace(/\bDow\s+futures\b/gi, " ")
    .replace(
      /\b(?:Dow\s*(?:[,&/]|and)\s*(?:S&P\s*500|Nasdaq)|(?:S&P\s*500|Nasdaq)\s*(?:[,&/]|and)\s*Dow)(?!\s+(?:Inc|Chemical)\b)\b/gi,
      " ",
    )
    .replace(
      /\b(?:a toast (?:to|for)|(?:champagne|midnight) toast|toast\s*[:–—-]\s*(?:the )?best of bread|toast (?:tribute band|concert))\b/gi,
      " ",
    )
    .replace(
      /\b(?:(?:events?|concerts?|festivals?|parades?) in|(?:city|town) of|downtown) Corning\b(?!\s+(?:Inc|Incorporated)\b)/gi,
      " ",
    );
  if (/\bMoneyist\b/i.test(title) && /\b(?:letter|reader|column)\b/i.test(title))
    remaining = remaining.replace(
      /\b(?:from|by) (?:a )?Walmart (?:worker|employee|cashier)\b/gi,
      " ",
    );
  const normalized = remaining.toLowerCase().replace(/, /g, " ");
  // An explicit share class takes precedence over a generic issuer name.
  const identified = new Set([...matches.values()].map((s) => s.label));
  for (const { stock, lower, pattern } of aliases) {
    if (!normalized.includes(lower) || !pattern.test(remaining)) continue;
    // "Intel" also means intelligence in political and sports reporting.
    // Keep an explicit company reference even alongside intelligence news.
    if (
      stock.ticker === "INTC" &&
      /\b(?:(?:shared?|shares|sharing|gather(?:ed|ing)?|leak(?:ed|ing)?|secret|classified|military|foreign|defen[cs]e|U\.?S\.?|CIA|FBI) intel\b|intel (?:on|briefings?|agencies|agency|officers?|officials?|chief|fails? to|gathering)|on loan from|transfer window)\b/i.test(
        title,
      ) &&
      !/\b(?:INTC|Intel(?:['’]s|,)? (?:Corp(?:oration)?|chips?|processors?|shares|stock|earnings|CEO|CFO|revenue|guidance|dividend))\b/i.test(
        title,
      )
    )
      continue;
    // Immigration updates and overseas namesakes routinely share these names.
    // Require issuer context for a bare name. Explicit symbols were matched above.
    if (
      stock.ticker === "V" &&
      !/\bVisa(?:['’]s|,)?\s+(?:Inc(?:orporated)?|Direct|cards?|payments?|interchange|CEO|CFO|shares|stock|earnings|revenue|profit|guidance|dividend|buyback|reports|posts|acquires|partners|launches|raises|cuts|announces)\b/i.test(
        title,
      ) &&
      !/\b(?:Mastercard|cardholders?|credit cards?|debit cards?|payment network|interchange fees?)\b/i.test(
        title,
      )
    )
      continue;
    if (stock.ticker === "RS" && !/\bReliance,?\s+(?:Inc(?:orporated)?|Steel)\b/i.test(title))
      continue;
    // Nasdaq normally denotes an exchange or index. Require issuer-specific evidence.
    if (
      stock.ticker === "NDAQ" &&
      !/\bNDAQ\b/.test(title) &&
      !/\bNasdaq(?:['’]s|,)?\s+(?:Inc(?:orporated)?|CEO|CFO|shares|stock(?! market|s? to buy|s? for)|earnings|revenue|profit|reports|posts|declares|announces|acquires|(?:agrees )?to acquire|dividend|buyback|launches|raises (?:quarterly )?dividend)\b/i.test(
        title,
      )
    )
      continue;
    // The index and its investing strategies are not evidence about Dow Inc.
    if (
      stock.ticker === "DOW" &&
      /\b(?:Dogs of the Dow|Dow Jones|Dow Industrials|Dow 30|the Dow)\b/i.test(title) &&
      !/\bDow (?:Inc|Chemical)\b/i.test(title)
    )
      continue;
    if (
      stock.ticker === "AAPL" &&
      !appleProducts.test(title) &&
      (!appleIssuer.test(title) ||
        /\b(?:apple[- ](?:snails?|soda|juice|pie|orchards?|cider|trees?)|golden apple)\b/i.test(
          title,
        ))
    )
      continue;
    remaining = remaining.replace(pattern, " ");
    if (identified.has(stock.label)) continue;
    identified.add(stock.label);
    matches.set(stock.beat_id, stock);
    if (matches.size >= 4) break;
  }
  // Ticker-led releases are common in first reports, while arbitrary uppercase words are not identities.
  for (const match of title.matchAll(
    /\b([A-Z][A-Z0-9.\-]{1,5})\s+(?:announces|reports|raises guidance|cuts guidance|wins|agrees|acquires|files|recalls|halts|appoints|launches|SEC filing)\b/gi,
  )) {
    // An acronym inside another issuer's name or a job title isn't a ticker.
    if (explicitOnly.has(match[1]!)) continue;
    if (ambiguousSymbols.has(match[1]!) && match.index !== 0) continue;
    // Event verbs may be title-cased, but a ticker must be uppercase.
    const stock = symbols.get(match[1]!);
    if (stock) matches.set(stock.beat_id, stock);
  }
  const result = [...matches.values()];
  if (result.length && result.length < 4 && comparison.test(title)) {
    const peer = comparisonPeer(title, result);
    if (peer && !matches.has(peer.beat_id)) result.push(peer);
  }
  return result.slice(0, 4);
}

// Published editions can include ambiguous aliases from earlier rule versions.
export function reviewedCandidates(title: string, candidates: string[]) {
  const paired = comparison.test(title);
  if (!paired && !boardAppointee.test(title) && !candidates.some((id) => reviewIds.has(id))) {
    return null;
  }
  const valid = new Set(matchStocks(title).map((s) => s.beat_id));
  return paired ? [...valid] : candidates.filter((id) => valid.has(id));
}
