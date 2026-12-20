import { createHash } from "node:crypto";
import { SEED_BEATS } from "@rarebird/contracts";
import { z } from "zod";

/**
 * Read-only HIP-4 outcome support. This module never signs, trades or asks a
 * model to grade a contract. Provider payloads are untrusted input: every
 * displayed field is normalized, bounded and derived from a verified rule.
 */
export const HYPERLIQUID_INFO_URL = "https://api.hyperliquid.xyz/info";
export const HYPERLIQUID_OUTCOMES_URL = "https://app.hyperliquid.xyz/outcomes";
export const HYPERLIQUID_DOCS_URL = "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint";
export const HYPERLIQUID_OBSERVATION_MS = 12 * 60_000;
export const HYPERLIQUID_SAMPLE_MS = 70 * 60_000;
export const HYPERLIQUID_MAX_BYTES = 32 * 1024;
const MINUTE = 60_000;
const CLOSE_COUNT = 61;
const closeBoundary = (time: number) => Math.floor(time / MINUTE) * MINUTE;
const at = z.string().datetime();
const decimal = z.string().regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/).max(80);
const positive = decimal.refine(value => Number(value) > 0 && Number.isFinite(Number(value)), "positive decimal");
const nonnegative = decimal.refine(value => Number(value) >= 0 && Number.isFinite(Number(value)), "nonnegative decimal");

export const HyperliquidLevelSchema = z.object({
  price: positive, size: positive, orders: z.number().int().nonnegative().nullable(),
}).strict();
export const HyperliquidBookSchema = z.object({
  coin: z.string().max(80), observed_at: at, received_at: at,
  bids: z.array(HyperliquidLevelSchema).min(1).max(5), asks: z.array(HyperliquidLevelSchema).min(1).max(5),
}).strict();
export type HyperliquidBook = z.infer<typeof HyperliquidBookSchema>;

export const HyperliquidPerpSchema = z.object({
  beat_id: z.string().regex(/^b_[0-9a-f]{12}$/), symbol: z.string().min(1).max(20), label: z.string().min(1).max(80),
  observed_at: at, timestamp_basis: z.literal("receipt"),
  mark: positive, oracle: positive, funding_rate: decimal, funding_interval_hours: z.literal(1),
  open_interest: nonnegative, day_notional_volume: nonnegative,
  source_url: z.literal(HYPERLIQUID_INFO_URL),
}).strict();
export type HyperliquidPerp = z.infer<typeof HyperliquidPerpSchema>;
export const HyperliquidPerpSampleSchema = z.object({
  observed_at: at, mark: positive, oracle: positive, funding_rate: decimal,
  open_interest: nonnegative, day_notional_volume: nonnegative,
}).strict();

export const HyperliquidRuleSchema = z.object({
  kind: z.enum(["recurring_price_binary", "template_binary_price"]),
  comparison: z.literal("above"),
  settlement_kind: z.enum(["mark", "twap"]),
  settlement_reference: z.string().min(1).max(240),
  averaging_seconds: z.number().int().positive().nullable(),
  period: z.string().max(20).nullable(),
  verified_against: z.string().url().max(300),
}).strict();
export const HyperliquidContractSchema = z.object({
  key: z.string().regex(/^hyperliquid:\d+:0$/), outcome_id: z.number().int().safe().nonnegative(),
  side_index: z.literal(0), side_label: z.literal("Yes"), coin: z.string().regex(/^#\d+$/), asset_id: z.number().int().safe().nonnegative(),
  underlying_symbol: z.string().max(20), beat_id: z.string().regex(/^b_[0-9a-f]{12}$/),
  question: z.string().min(1).max(500), threshold: positive, expiry: at,
  side_labels: z.tuple([z.literal("Yes"), z.literal("No")]), rule_hash: z.string().regex(/^[0-9a-f]{64}$/),
  rule: HyperliquidRuleSchema, venue: z.string().max(40).nullable(), deployer: z.string().regex(/^0x[0-9a-fA-F]{40}$/).nullable(),
  venue_url: z.string().url().max(500).nullable(), source_url: z.literal(HYPERLIQUID_INFO_URL),
}).strict();
export type HyperliquidContract = z.infer<typeof HyperliquidContractSchema>;

export const HyperliquidObservationSchema = z.object({
  observed_at: at, received_at: at, rule_hash: z.string().regex(/^[0-9a-f]{64}$/),
  bid: positive, ask: positive, midpoint: positive,
  mark: positive.nullable(), mark_observed_at: at.nullable(),
}).strict();
export const HyperliquidStatsSchema = z.object({
  requests: z.number().int().nonnegative(), bytes: z.number().int().nonnegative(), duration_ms: z.number().int().nonnegative(),
  dropped_rows: z.number().int().nonnegative(), catalog_outcomes: z.number().int().nonnegative(),
  eligible_contracts: z.number().int().nonnegative(), selected_contracts: z.number().int().nonnegative(),
  books_requested: z.number().int().nonnegative(), books_ok: z.number().int().nonnegative(),
}).strict();
// A compact, gap-free series. "start" is the first close boundary (T + 1),
// not the opening timestamp of the first bar or a mark observation time.
const MinuteClosesSchema = z.object({
  start: z.number().int().safe().positive().multipleOf(MINUTE),
  closes: z.array(z.number().finite().positive()).min(1).max(CLOSE_COUNT),
}).strict();
type MinuteCloses = z.infer<typeof MinuteClosesSchema>;
const lastCloseAt = ({ start, closes }: MinuteCloses) => start + (closes.length - 1) * MINUTE;

export const HyperliquidMemorySchema = z.object({
  version: z.literal(1), generated_at: at, status: z.enum(["ready", "partial"]),
  notes: z.array(z.string().max(220)).max(8), stats: HyperliquidStatsSchema,
  contexts: z.record(HyperliquidPerpSchema).default({}),
  context_series: z.record(z.array(HyperliquidPerpSampleSchema).max(8)).default({}),
  minute_closes: z.record(MinuteClosesSchema).optional().catch(undefined),
  contracts: z.record(HyperliquidContractSchema).default({}),
  books: z.record(HyperliquidBookSchema).default({}),
  observations: z.record(z.array(HyperliquidObservationSchema).max(8)).default({}),
}).strict();
export type HyperliquidMemory = z.infer<typeof HyperliquidMemorySchema>;

type Decimal = { value: bigint; scale: number };
const DECIMAL_PATTERN = /^([+-]?)(\d+)(?:\.(\d+))?$/;
function decimalValue(raw: unknown): Decimal | null {
  if (typeof raw !== "string" || raw.length > 80) return null;
  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) return null;
  let digits = (match[2]! + (match[3] ?? "")).replace(/^0+/, "") || "0";
  let scale = (match[3] ?? "").length;
  while (scale > 0 && digits.endsWith("0")) { digits = digits.slice(0, -1); scale--; }
  const value = BigInt(digits) * (match[1] === "-" && digits !== "0" ? -1n : 1n);
  return { value, scale };
}
function decimalText(value: Decimal): string {
  const negative = value.value < 0n, digits = (negative ? -value.value : value.value).toString().padStart(value.scale + 1, "0");
  const text = value.scale ? `${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}` : digits;
  return negative ? `-${text}` : text;
}
function aligned(a: Decimal, b: Decimal) {
  const scale = Math.max(a.scale, b.scale);
  return [a.value * 10n ** BigInt(scale - a.scale), b.value * 10n ** BigInt(scale - b.scale), scale] as const;
}
function decAdd(a: Decimal, b: Decimal): Decimal {
  const [x, y, scale] = aligned(a, b);
  return { value: x + y, scale };
}
function decSub(a: Decimal, b: Decimal): Decimal {
  const [x, y, scale] = aligned(a, b);
  return { value: x - y, scale };
}
function decMul(a: Decimal, b: Decimal): Decimal {
  return { value: a.value * b.value, scale: a.scale + b.scale };
}
const dec = (raw: string) => decimalValue(raw)!;
const decNum = (value: Decimal) => Number(decimalText(value));
const decInt = (value: bigint): Decimal => ({ value, scale: 0 });
const validDecimal = (raw: unknown, positiveValue = false) => {
  const value = decimalValue(raw);
  if (!value || !Number.isFinite(decNum(value)) || (positiveValue && value.value <= 0n)) return null;
  return value;
};
const canonicalDecimal = (raw: unknown, positiveValue = false) => {
  const value = validDecimal(raw, positiveValue);
  return value ? decimalText(value) : null;
};

const cryptoAssets = SEED_BEATS.filter(row => row.asset === "crypto" && ["BTC", "ETH", "SOL", "HYPE"].includes(row.ticker));
const assetBySymbol = new Map(cryptoAssets.map(row => [row.ticker, row]));
const assetByBeat = new Map(cryptoAssets.map(row => [row.beat_id, row]));
// Only the context batch includes these additional assets. Contract selection
// and the public workspace still use the four assets indexed above.
const pairAssets = ["XRP", "DOGE", "BNB", "ZEC"].flatMap(ticker => {
  const matches = SEED_BEATS.filter(row => row.asset === "crypto" && row.ticker === ticker);
  return matches.length === 1 ? matches : [];
});
const contextAssets = [...cryptoAssets, ...pairAssets];
const iso = (ms: number) => new Date(ms).toISOString();
const finiteTime = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? Date.parse(value) : NaN;

export type HyperliquidCandidate = HyperliquidContract & { distance_percent: number | null };

function descriptionFields(description: unknown, limit = 2000): Map<string, string> | null {
  if (typeof description !== "string" || !description || description.length > limit) return null;
  const fields = new Map<string, string>();
  for (const part of description.split("|")) {
    const split = part.indexOf(":");
    if (split <= 0) return null;
    const key = part.slice(0, split), value = part.slice(split + 1);
    if (!key || !value || fields.has(key)) return null;
    fields.set(key, value);
  }
  return fields;
}
function parseUtcDate(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(raw);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const ms = Date.UTC(year, month - 1, day, hour, minute);
  const date = new Date(ms);
  if (!Number.isFinite(ms) || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day
    || date.getUTCHours() !== hour || date.getUTCMinutes() !== minute) return null;
  return ms;
}
function digestRule(value: unknown) { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }

/**
 * Index every documented question member before filtering. A binary-looking
 * outcome that belongs to a question/fallback is not a standalone contract.
 */
export function parseHyperliquidCatalog(raw: unknown, now: number): { candidates: HyperliquidCandidate[]; dropped: number; outcomes: number } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { candidates: [], dropped: 1, outcomes: 0 };
  const root = raw as Record<string, unknown>;
  if (!Array.isArray(root.outcomes) || !Array.isArray(root.questions)) return { candidates: [], dropped: 1, outcomes: 0 };
  const outcomes = root.outcomes, questions = root.questions;
  const members = new Set<number>();
  for (const question of questions) {
    if (!question || typeof question !== "object" || Array.isArray(question)) return { candidates: [], dropped: outcomes.length, outcomes: outcomes.length };
    const row = question as Record<string, unknown>;
    for (const key of ["namedOutcomes", "settledNamedOutcomes"]) {
      const ids = row[key];
      if (ids === undefined) continue;
      if (!Array.isArray(ids) || ids.some(id => !Number.isInteger(id))) return { candidates: [], dropped: outcomes.length, outcomes: outcomes.length };
      ids.forEach(id => members.add(id as number));
    }
    if (row.fallbackOutcome !== undefined) {
      if (!Number.isInteger(row.fallbackOutcome)) return { candidates: [], dropped: outcomes.length, outcomes: outcomes.length };
      members.add(row.fallbackOutcome as number);
    }
  }
  const deployers = new Map<string, Set<string>>();
  if (Array.isArray(root.deployers)) for (const item of root.deployers) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.venue !== "string" || typeof row.deployer !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(row.deployer)) continue;
    const set = deployers.get(row.venue) ?? new Set();
    set.add(row.deployer.toLowerCase()); deployers.set(row.venue, set);
  }
  const candidates: HyperliquidCandidate[] = [], seen = new Set<number>();
  let dropped = 0;
  for (const item of outcomes) {
    if (!item || typeof item !== "object" || Array.isArray(item)) { dropped++; continue; }
    const row = item as Record<string, unknown>;
    const outcome = row.outcome;
    if (!Number.isInteger(outcome) || (outcome as number) < 0 || (outcome as number) > 100_000_000 || seen.has(outcome as number)) { dropped++; continue; }
    seen.add(outcome as number);
    if (members.has(outcome as number) || row.quoteToken !== "USDC") { dropped++; continue; }
    if (!Array.isArray(row.sideSpecs) || row.sideSpecs.length !== 2) { dropped++; continue; }
    const sideNames = row.sideSpecs.map(side => side && typeof side === "object" ? (side as { name?: unknown }).name : null);
    if (!sideNames.every(name => typeof name === "string")) { dropped++; continue; }
    const fields = descriptionFields(row.description);
    if (!fields) { dropped++; continue; }
    const kind = row.name === "Recurring" && fields.get("class") === "priceBinary" ? "recurring_price_binary"
      : row.name === "template:binaryPrice" ? "template_binary_price" : null;
    if (!kind) { dropped++; continue; }
    const expectedKeys = kind === "recurring_price_binary" ? ["class", "underlying", "expiry", "targetPrice", "period"]
      : ["perp", "priceDescription", "seconds", "threshold", "time"];
    if (fields.size !== expectedKeys.length || !expectedKeys.every(key => fields.has(key))) { dropped++; continue; }
    const expectedSides = kind === "recurring_price_binary" ? ["Yes", "No"] : ["template:Yes", "template:No"];
    if (expectedSides.some((name, index) => sideNames[index] !== name)) { dropped++; continue; }
    const underlying = kind === "recurring_price_binary" ? fields.get("underlying")! : fields.get("perp")!;
    const asset = assetBySymbol.get(underlying);
    if (!asset || underlying.includes(":")) { dropped++; continue; }
    const rawThreshold = kind === "recurring_price_binary" ? fields.get("targetPrice")! : fields.get("threshold")!;
    const threshold = canonicalDecimal(rawThreshold, true);
    if (!threshold) { dropped++; continue; }
    const expiry = parseUtcDate(kind === "recurring_price_binary" ? fields.get("expiry") : fields.get("time"));
    if (expiry === null || !Number.isFinite(expiry) || expiry <= now) { dropped++; continue; }
    let rule: z.infer<typeof HyperliquidRuleSchema>, seconds: number | null = null, period: string | null = null, venue: string | null = null, deployer: string | null = null;
    if (kind === "recurring_price_binary") {
      period = fields.get("period")!; if (!/^[a-zA-Z0-9_-]{1,20}$/.test(period)) { dropped++; continue; }
      rule = { kind, comparison: "above", settlement_kind: "mark", settlement_reference: `${asset.ticker} Hyperliquid perp mark price at expiry`,
        averaging_seconds: null, period, verified_against: `${HYPERLIQUID_DOCS_URL}#retrieve-outcome-metadata` };
    } else {
      const perp = fields.get("perp"), priceDescription = fields.get("priceDescription")!;
      const secondsRaw = fields.get("seconds")!;
      if (!/^\d{1,8}$/.test(secondsRaw) || Number(secondsRaw) < 1 || Number(secondsRaw) > 86400 || perp !== underlying
        || !priceDescription.trim() || priceDescription.length > 220 || /[\u0000-\u001f]/.test(priceDescription)) { dropped++; continue; }
      seconds = Number(secondsRaw);
      if (typeof row.venue !== "string" || !/^[a-z]{2,4}$/.test(row.venue)) { dropped++; continue; }
      venue = row.venue;
      const matches = deployers.get(venue);
      deployer = matches && matches.size === 1 ? [...matches][0]! : null;
      rule = { kind, comparison: "above", settlement_kind: "twap", settlement_reference: priceDescription,
        averaging_seconds: seconds, period: null, verified_against: `${HYPERLIQUID_DOCS_URL}#retrieve-outcome-templates` };
    }
    const sideIndex = 0, encoding = 10 * (outcome as number) + sideIndex;
    const assetId = 100_000_000 + encoding;
    if (!Number.isSafeInteger(assetId)) { dropped++; continue; }
    const key = `hyperliquid:${outcome}:${sideIndex}`;
    const ruleHash = digestRule({ outcome, ...rule, threshold, expiry: iso(expiry), asset: asset.beat_id, sides: expectedSides });
    const question = kind === "recurring_price_binary"
      ? `Will the ${asset.ticker} Hyperliquid perp mark price be above $${threshold} at expiry?`
      : `Will ${asset.ticker} clear a $${threshold} threshold on a ${seconds}-second TWAP?`;
    const contract: HyperliquidContract = { key, outcome_id: outcome as number, side_index: sideIndex, side_label: "Yes", coin: `#${encoding}`,
      asset_id: assetId, underlying_symbol: asset.ticker, beat_id: asset.beat_id, question, threshold, expiry: iso(expiry),
      side_labels: ["Yes", "No"], rule_hash: ruleHash, rule, venue, deployer, venue_url: null, source_url: HYPERLIQUID_INFO_URL };
    const checked = HyperliquidContractSchema.safeParse(contract);
    if (!checked.success) { dropped++; continue; }
    candidates.push({ ...contract, distance_percent: null });
  }
  return { candidates, dropped, outcomes: outcomes.length };
}

export function parseHyperliquidContexts(raw: unknown, receivedAt: string): { contexts: HyperliquidPerp[]; dropped: number } | null {
  if (!Array.isArray(raw) || raw.length !== 2 || !raw[0] || typeof raw[0] !== "object" || Array.isArray(raw[0]) || !Array.isArray(raw[1])) return null;
  const meta = raw[0] as Record<string, unknown>, contexts = raw[1] as unknown[];
  const universe = meta.universe;
  if (!Array.isArray(universe) || universe.length !== contexts.length) return null;
  const indexes = new Map<string, number | null>();
  for (const asset of contextAssets) indexes.set(asset.ticker, null);
  let dropped = 0;
  for (let i = 0; i < universe.length; i++) {
    const row = universe[i] as Record<string, unknown> | null;
    const name = row && typeof row === "object" && typeof row.name === "string" ? row.name : null;
    if (name && indexes.has(name)) {
      if (indexes.get(name) !== null || (row?.isDelisted !== undefined && row.isDelisted !== false)) {
        indexes.set(name, -1);
        dropped++;
      } else indexes.set(name, i);
    }
  }
  const result: HyperliquidPerp[] = [];
  for (const asset of contextAssets) {
    const index = indexes.get(asset.ticker);
    if (index === undefined || index === null || index < 0) continue;
    const row = contexts[index];
    if (!row || typeof row !== "object" || Array.isArray(row)) { dropped++; continue; }
    const value = row as Record<string, unknown>;
    const mark = canonicalDecimal(value.markPx, true), oracle = canonicalDecimal(value.oraclePx, true);
    const funding = canonicalDecimal(value.funding), openInterest = canonicalDecimal(value.openInterest), dayVolume = canonicalDecimal(value.dayNtlVlm);
    if (!mark || !oracle || funding === null || openInterest === null || dayVolume === null) { dropped++; continue; }
    const parsed = HyperliquidPerpSchema.safeParse({ beat_id: asset.beat_id, symbol: asset.ticker, label: asset.label, observed_at: receivedAt,
      timestamp_basis: "receipt", mark, oracle, funding_rate: funding, funding_interval_hours: 1, open_interest: openInterest,
      day_notional_volume: dayVolume, source_url: HYPERLIQUID_INFO_URL });
    if (!parsed.success) { dropped++; continue; }
    result.push(parsed.data);
  }
  return { contexts: result, dropped };
}

function compareDecimal(a: Decimal, b: Decimal) {
  const [x, y] = aligned(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
}
function bookLevels(raw: unknown): { bids: HyperliquidBook["bids"]; asks: HyperliquidBook["asks"] } | null {
  if (!Array.isArray(raw) || raw.length !== 2 || !Array.isArray(raw[0]) || !Array.isArray(raw[1]) || !raw[0].length || !raw[1].length) return null;
  if (raw[0].length > 20 || raw[1].length > 20) return null;
  const parsed: Decimal[][] = [], kept: HyperliquidBook["bids"][] = [];
  for (let side = 0; side < 2; side++) {
    const levels: Decimal[] = [], retained: HyperliquidBook["bids"] = [];
    for (const item of raw[side] as unknown[]) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const value = item as Record<string, unknown>;
      const price = validDecimal(value.px, true), size = validDecimal(value.sz, true);
      if (!price || !size || compareDecimal(price, decInt(1n)) > 0) return null;
      if (levels.length && (side === 0 ? compareDecimal(price, levels.at(-1)!) >= 0 : compareDecimal(price, levels.at(-1)!) <= 0)) return null;
      levels.push(price);
      if (retained.length < 5) retained.push({ price: decimalText(price), size: decimalText(size),
        orders: Number.isInteger(value.n) && (value.n as number) >= 0 ? value.n as number : null });
    }
    if (levels.length) { parsed.push(levels); kept.push(retained); }
  }
  if (parsed.length !== 2) return null;
  // The first side is bids and the second asks. A crossed or locked two-sided
  // quote is not a usable spread and is rejected as a whole.
  if (compareDecimal(parsed[0]![0]!, parsed[1]![0]!) >= 0) return null;
  return { bids: kept[0]!, asks: kept[1]! };
}

export function parseHyperliquidBook(raw: unknown, expectedCoin: string, receivedAt: string, now: number): HyperliquidBook | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.coin !== expectedCoin || !Number.isSafeInteger(value.time) || (value.time as number) <= 0) return null;
  const observed = value.time as number, received = finiteTime(receivedAt);
  if (!Number.isFinite(observed) || !Number.isFinite(received) || observed > now || received > now || now - observed > HYPERLIQUID_OBSERVATION_MS) return null;
  const levels = bookLevels(value.levels);
  if (!levels) return null;
  const parsed = HyperliquidBookSchema.safeParse({ coin: value.coin, observed_at: iso(observed), received_at: receivedAt, ...levels });
  return parsed.success ? parsed.data : null;
}

/** Keep only observations still inside the bounded window; arrays are capped again on every read. */
export function pruneHyperliquid(input: HyperliquidMemory | undefined, now: number): HyperliquidMemory | undefined {
  if (!input) return undefined;
  const current = (value: string) => { const ms = finiteTime(value); return Number.isFinite(ms) && ms <= now && now - ms < HYPERLIQUID_OBSERVATION_MS; };
  const inSampleWindow = (value: string) => { const ms = finiteTime(value); return Number.isFinite(ms) && ms <= now && now - ms < HYPERLIQUID_SAMPLE_MS; };
  const contracts = Object.fromEntries(Object.entries(input.contracts).filter(([, row]) => finiteTime(row.expiry) > now));
  const hashes = new Set(Object.values(contracts).map(row => row.rule_hash));
  const contexts = Object.fromEntries(Object.entries(input.contexts).filter(([, row]) => current(row.observed_at)));
  const books = Object.fromEntries(Object.entries(input.books).filter(([key, row]) => key in contracts && current(row.observed_at)
    && current(row.received_at) && finiteTime(row.observed_at) <= now));
  const context_series = Object.fromEntries(Object.entries(input.context_series).map(([key, rows]) => [key,
    rows.filter(row => inSampleWindow(row.observed_at)).sort((a, b) => finiteTime(a.observed_at) - finiteTime(b.observed_at)).slice(-8)]).filter(([, rows]) => Array.isArray(rows) && rows.length));
  const observations = Object.fromEntries(Object.entries(input.observations).filter(([hash]) => hashes.has(hash)).map(([hash, rows]) => [hash,
    rows.filter(row => row.rule_hash === hash && finiteTime(row.observed_at) > now - HYPERLIQUID_SAMPLE_MS && finiteTime(row.observed_at) <= now
      && finiteTime(row.received_at) > now - HYPERLIQUID_SAMPLE_MS && finiteTime(row.received_at) <= now)
      .sort((a, b) => finiteTime(a.observed_at) - finiteTime(b.observed_at)).slice(-8)]).filter(([, rows]) => Array.isArray(rows) && rows.length));
  const result = { ...input, contracts, contexts, books, context_series, observations };
  if (input.minute_closes) {
    const saved: Record<string, MinuteCloses> = {};
    for (const [id, series] of Object.entries(input.minute_closes)) {
      const context = contexts[id];
      if (!context || context.beat_id !== id || assetByBeat.get(id)?.ticker !== context.symbol ||
          !MinuteClosesSchema.safeParse(series).success) continue;
      // Anchor the hour to the fresh context so its chart doesn't lose the
      // first close between refreshes. Expired contexts were removed above.
      const end = closeBoundary(finiteTime(context.observed_at));
      if (lastCloseAt(series) > end) continue;
      const skip = Math.max(0, (end - (CLOSE_COUNT - 1) * MINUTE - series.start) / MINUTE);
      if (skip < series.closes.length) saved[id] = { start: series.start + skip * MINUTE, closes: series.closes.slice(skip) };
    }
    if (Object.keys(saved).length) result.minute_closes = saved;
    else delete result.minute_closes;
  }
  return result;
}

/** Worker-only marks from the same receipt-clock series as the public perps. */
export function privatePairMarks(block: HyperliquidMemory | undefined, now: number): Map<string, { at: number; value: number }[]> {
  const marks = new Map<string, { at: number; value: number }[]>();
  if (!block) return marks;
  for (const { beat_id, ticker } of pairAssets) {
    const context = block.contexts[beat_id];
    if (context?.beat_id !== beat_id || context.symbol !== ticker) continue;
    const end = finiteTime(context.observed_at);
    if (!(end <= now && now - end < HYPERLIQUID_OBSERVATION_MS)) continue;
    const points = (block.context_series[beat_id] ?? []).map(row => ({ at: finiteTime(row.observed_at), value: Number(row.mark) }))
      .filter(p => p.at > now - HYPERLIQUID_SAMPLE_MS && p.at <= now).slice(-8);
    const last = points.at(-1);
    if (last?.at !== end || last.value !== Number(context.mark)) continue;
    if (points.some((p, i) => !Number.isFinite(p.value) || p.value <= 0 || (i > 0 && p.at <= points[i - 1]!.at))) continue;
    marks.set(beat_id, points);
  }
  return marks;
}

/**
 * Select at most two contracts: keep a first observation for its second
 * sample, then take the closest priced contract per asset and the two smallest
 * absolute distances overall. Only exact mark-price rules participate in
 * ranking: an estimate of a trade-TWAP reference would invent a price.
 */
export function selectHyperliquidContracts(catalog: HyperliquidCandidate[], contexts: Record<string, HyperliquidPerp>,
  previous: HyperliquidMemory | undefined, now: number): HyperliquidCandidate[] {
  const parsed = new Map(catalog.map(row => [row.key, row]));
  const eligible = (row: HyperliquidCandidate) => finiteTime(row.expiry) > now;
  const selected: HyperliquidCandidate[] = [], used = new Set<string>(), assets = new Set<string>();
  if (previous) for (const old of Object.values(previous.contracts)) {
    const row = parsed.get(old.key);
    if (!row || !eligible(row) || row.rule_hash !== old.rule_hash) continue;
    const samples = previous.observations[row.rule_hash]?.length ?? 0;
    if (samples >= 2 || selected.length >= 2) continue;
    selected.push(row); used.add(row.key); assets.add(row.beat_id);
  }
  const start = now + 60 * 60_000, end = now + 48 * 60 * 60_000;
  const distance = (row: HyperliquidCandidate) => {
    if (row.rule.settlement_kind !== "mark") return null;
    const context = contexts[row.beat_id]; if (!context) return null;
    const value = 100 * (decNum(dec(context.mark)) / decNum(dec(row.threshold)) - 1);
    return Number.isFinite(value) ? value : null;
  };
  const byAsset = new Map<string, { row: HyperliquidCandidate; distance: number }>();
  for (const row of catalog) {
    const expiry = finiteTime(row.expiry);
    if (!eligible(row) || used.has(row.key) || assets.has(row.beat_id) || expiry < start || expiry > end) continue;
    const value = distance(row); if (value === null) continue;
    const prior = byAsset.get(row.beat_id);
    const candidate = { ...row, distance_percent: value };
    if (!prior || Math.abs(value) < Math.abs(prior.distance) || Math.abs(value) === Math.abs(prior.distance)
      && (expiry < finiteTime(prior.row.expiry) || expiry === finiteTime(prior.row.expiry) && row.key.localeCompare(prior.row.key) < 0)) byAsset.set(row.beat_id, { row: candidate, distance: value });
  }
  const ranked = [...byAsset.values()].sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance)
    || finiteTime(a.row.expiry) - finiteTime(b.row.expiry) || a.row.key.localeCompare(b.row.key));
  for (const { row } of ranked) {
    if (selected.length >= 2) break;
    if (!used.has(row.key) && !assets.has(row.beat_id)) { selected.push(row); used.add(row.key); assets.add(row.beat_id); }
  }
  return selected;
}

type FetchState = { requests: number; bytes: number };
function fixedError(code: string) { return new Error(code); }
async function infoPost(fetcher: typeof fetch, payload: unknown, cap: number, state: FetchState, deadline: AbortSignal): Promise<unknown> {
  state.requests++;
  let response: Response;
  try {
    response = await fetcher(HYPERLIQUID_INFO_URL, { method: "POST", redirect: "error", headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload), signal: AbortSignal.any([deadline, AbortSignal.timeout(4000)]) });
  } catch { throw fixedError("provider_unavailable"); }
  if (!response.ok || !response.body) { await response.body?.cancel().catch(() => {}); throw fixedError("provider_unavailable"); }
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > cap) { await response.body.cancel().catch(() => {}); throw fixedError("provider_too_large"); }
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let total = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      total += part.value.byteLength; state.bytes += part.value.byteLength;
      if (total > cap) throw fixedError("provider_too_large");
      chunks.push(part.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error instanceof Error && error.message === "provider_too_large" ? error : fixedError("provider_unavailable");
  }
  try {
    const joined = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(joined));
  } catch { throw fixedError("provider_invalid_json"); }
}

export type HyperliquidCollectDependencies = { fetcher?: typeof fetch; clock?: () => number };
type HyperliquidObservationSchemaType = z.infer<typeof HyperliquidObservationSchema>;

// Only fetch the missing suffix. Reject the whole addition on a gap, repeat,
// partial minute or symbol mismatch. A previous suffix remains useful for the
// next pass but is never displayed against a newer mark.
async function collectMinuteCloses(fresh: HyperliquidPerp[], prior: HyperliquidMemory | undefined,
  now: number, fetcher: typeof fetch, state: FetchState, deadline: AbortSignal) {
  const saved = { ...prior?.minute_closes };
  await Promise.all(fresh.map(async context => {
    const { beat_id: id, symbol: coin } = context;
    const at = finiteTime(context.observed_at);
    if (deadline.aborted || assetByBeat.get(id)?.ticker !== coin || !(at <= now && now - at < HYPERLIQUID_OBSERVATION_MS)) return;
    const end = closeBoundary(at);
    const previous = saved[id];
    const startTime = Math.max(end - CLOSE_COUNT * MINUTE, previous ? lastCloseAt(previous) : 0);
    if (startTime >= end) return;
    const req = { coin, interval: "1m", startTime, endTime: end - 1 };
    const raw = await infoPost(fetcher, { type: "candleSnapshot", req }, 16 * 1024, state, deadline).catch(() => null);
    if (!Array.isArray(raw) || raw.length !== (end - startTime) / MINUTE) return;
    const closes = previous?.closes.slice() ?? [];
    for (const [index, row] of raw.entries()) {
      const t = startTime + index * MINUTE;
      if (!row || row.s !== coin || row.i !== "1m" || row.t !== t || row.T !== t + MINUTE - 1 ||
          !positive.safeParse(row.c).success || (row.n !== undefined && (!Number.isSafeInteger(row.n) || row.n < 1))) return;
      closes.push(Number(row.c));
    }
    const tail = closes.slice(-CLOSE_COUNT);
    saved[id] = { start: end - (tail.length - 1) * MINUTE, closes: tail };
  }));
  return saved;
}

/**
 * One lease-owned collection attempt. Exactly two catalog/context requests,
 * then at most two books and optionally four minute histories under the same
 * deadline. No retries, no writes and no model calls.
 */
export async function collectHyperliquid(options: {
  previous?: HyperliquidMemory; now: number; minuteCandles?: boolean; dependencies?: HyperliquidCollectDependencies;
}): Promise<HyperliquidMemory> {
  const { previous, now, dependencies = {} } = options, fetcher = dependencies.fetcher ?? fetch, clock = dependencies.clock ?? Date.now;
  const started = performance.now(), state: FetchState = { requests: 0, bytes: 0 };
  const overall = AbortSignal.timeout(8000);
  let dropped = 0, catalogOutcomes = 0, eligible = 0;
  const notes: string[] = [];
  const prior = pruneHyperliquid(previous, now);
  const before = structuredClone(prior ?? { contexts: {}, context_series: {}, contracts: {}, books: {}, observations: {} });
  const oldContexts = before.contexts as Record<string, HyperliquidPerp>;
  const oldBooks = before.books as Record<string, HyperliquidBook>;
  const oldSeries = before.context_series as Record<string, z.infer<typeof HyperliquidPerpSampleSchema>[]>;
  const oldObservations = before.observations as Record<string, HyperliquidObservationSchemaType[]>;
  const [catalogResult, contextResult] = await Promise.allSettled([
    infoPost(fetcher, { type: "outcomeMeta" }, 1024 * 1024, state, overall),
    infoPost(fetcher, { type: "metaAndAssetCtxs" }, 512 * 1024, state, overall)
      .then(raw => parseHyperliquidContexts(raw, iso(clock()))),
  ]);
  let catalogGood = false, contextGood = false;
  let parsedCatalog: HyperliquidCandidate[] = [];
  let freshContexts: HyperliquidPerp[] = [];
  if (contextResult.status === "fulfilled") {
    const parsed = contextResult.value;
    if (parsed) { contextGood = true; freshContexts = parsed.contexts; dropped += parsed.dropped; }
    else { dropped++; notes.push("Perpetual contexts did not match the provider universe; Hyperliquid context was withheld."); }
  } else notes.push("Perpetual contexts were unavailable; saved observations keep their original expiry.");
  if (catalogResult.status === "fulfilled") {
    const latest = clock(), parsed = parseHyperliquidCatalog(catalogResult.value, latest);
    if (parsed.outcomes > 0 || parsed.candidates.length) catalogGood = true;
    parsedCatalog = parsed.candidates; catalogOutcomes = parsed.outcomes; eligible = parsed.candidates.length; dropped += parsed.dropped;
    if (!catalogGood) notes.push("Outcome metadata did not contain a verifiable catalog; no new contracts were selected.");
  } else notes.push("Outcome metadata was unavailable; saved observations keep their original expiry.");
  if (!catalogGood && prior) {
    // Carry a previously verified rule only while it remains unexpired. The
    // catalog failure is still disclosed; no new metadata is invented.
    parsedCatalog = Object.values(prior.contracts).filter(row => finiteTime(row.expiry) > clock()).map(row => ({ ...row, distance_percent: null }));
    eligible = parsedCatalog.length;
  }
  const contexts: Record<string, HyperliquidPerp> = { ...oldContexts };
  for (const row of freshContexts) contexts[row.beat_id] = row;
  const context_series = structuredClone(oldSeries);
  for (const row of freshContexts) {
    const list = (context_series[row.beat_id] ?? []).filter(value => value.observed_at < row.observed_at);
    list.push({ observed_at: row.observed_at, mark: row.mark, oracle: row.oracle, funding_rate: row.funding_rate, open_interest: row.open_interest, day_notional_volume: row.day_notional_volume });
    context_series[row.beat_id] = list.slice(-8);
  }
  const selectionNow = clock();
  const selected = selectHyperliquidContracts(parsedCatalog, contexts, prior, selectionNow);
  const contracts: Record<string, HyperliquidContract> = Object.fromEntries(selected.map(({ distance_percent: _distance, ...row }) => [row.key, row]));
  const observations = structuredClone(oldObservations);
  const books: Record<string, HyperliquidBook> = {};
  let booksRequested = 0, booksOk = 0;
  const bookTasks = selected.map(async row => {
    if (overall.aborted) return null;
    booksRequested++;
    try { return { row, raw: await infoPost(fetcher, { type: "l2Book", coin: row.coin }, 64 * 1024, state, overall) }; }
    catch { return { row, raw: null }; }
  });
  const candleTask = options.minuteCandles === true
    ? collectMinuteCloses(freshContexts, prior, selectionNow, fetcher, state, overall) : undefined;
  const bookResults = bookTasks.length ? await Promise.all(bookTasks) : [];
  for (const result of bookResults) {
    if (!result?.raw) { dropped++; continue; }
    const clockNow = clock(), receivedAt = iso(clockNow);
    const book = parseHyperliquidBook(result.raw, result.row.coin, receivedAt, clockNow);
    if (!book) { dropped++; notes.push("An outcome book was unusable or out of order; no replacement values were inferred."); continue; }
    booksOk++;
    const series = observations[result.row.rule_hash] ?? [];
    const last = series.at(-1);
    if (last && finiteTime(book.observed_at) <= finiteTime(last.observed_at)) { dropped++; continue; }
    const bid = dec(book.bids[0]!.price), ask = dec(book.asks[0]!.price);
    const midpoint = decimalText(decMul(decAdd(bid, ask), { value: 5n, scale: 1 }));
    const underlying = contexts[result.row.beat_id];
    const observation: HyperliquidObservationSchemaType = { observed_at: book.observed_at, received_at: receivedAt, rule_hash: result.row.rule_hash,
      bid: decimalText(bid), ask: decimalText(ask), midpoint,
      mark: underlying?.mark ?? null, mark_observed_at: underlying?.observed_at ?? null };
    if (!HyperliquidObservationSchema.safeParse(observation).success) { dropped++; continue; }
    observations[result.row.rule_hash] = [...series, observation].slice(-8);
    books[result.row.key] = book;
  }
  // Keep last observations inside twelve minutes when this cycle's refresh
  // failed. Their original timestamps remain visible and expire on reads.
  for (const row of selected) if (!(row.key in books)) {
    const old = oldBooks[row.key]; if (old && old.coin === row.coin) books[row.key] = old;
  }
  for (const row of selected) if (!observations[row.rule_hash]) {
    const old = oldObservations[row.rule_hash];
    if (old && row.key === contracts[row.key]?.key) observations[row.rule_hash] = old;
  }
  for (const hash of Object.keys(observations)) if (!selected.some(row => row.rule_hash === hash)) delete observations[hash];
  for (const key of Object.keys(context_series)) if (!contexts[key]) delete context_series[key];
  const minute_closes = await candleTask;
  let block: HyperliquidMemory = {
    version: 1, generated_at: iso(clock()), status: catalogGood && contextGood && booksOk === selected.length ? "ready" : "partial",
    notes: [...new Set(notes)].slice(0, 8), stats: { requests: state.requests, bytes: state.bytes, duration_ms: Math.max(0, Math.round(performance.now() - started)),
      dropped_rows: dropped, catalog_outcomes: catalogOutcomes, eligible_contracts: eligible, selected_contracts: selected.length,
      books_requested: booksRequested, books_ok: booksOk },
    contexts, context_series, contracts, books, observations, ...(minute_closes ? { minute_closes } : {}),
  };
  if (selected.length === 0 && (catalogGood || contextGood)) block.status = catalogGood && contextGood ? "ready" : "partial";
  block = HyperliquidMemorySchema.parse(pruneHyperliquid(block, clock()) ?? block);
  // Optional chart data yields to every existing series, including private marks.
  if (block.minute_closes && Buffer.byteLength(JSON.stringify(block)) > HYPERLIQUID_MAX_BYTES) delete block.minute_closes;
  // Keep the existing public books and their histories ahead of private marks.
  for (const { beat_id } of pairAssets) {
    if (Buffer.byteLength(JSON.stringify(block)) <= HYPERLIQUID_MAX_BYTES) return block;
    delete block.contexts[beat_id];
    delete block.context_series[beat_id];
  }
  if (Buffer.byteLength(JSON.stringify(block)) > HYPERLIQUID_MAX_BYTES) {
    const stats = block.stats;
    return { version: 1, generated_at: iso(clock()), status: "partial", stats, contexts: {}, context_series: {}, contracts: {}, books: {}, observations: {},
      notes: ["Normalized Hyperliquid additions exceeded the 32 KiB cap and were omitted."] };
  }
  return block;
}

type PublicLevel = { price_cents: number; shares: number; orders: number | null };
export type HyperliquidPublicPerp = {
  venue: "hyperliquid"; beat_id: string; ticker: string; label: string; observed_at: string; timestamp_basis: "receipt";
  /** Recorded marks already held for the move calculation, in receipt order. */
  mark_history?: { observed_at: string; mark_price: number; open_interest: number }[];
  /** One-minute trade closes only, starting at the first close boundary in epoch ms. */
  minute_closes?: MinuteCloses;
  mark_price: number; oracle_price: number; funding_rate: number; funding_interval_hours: 1;
  open_interest: number; open_interest_unit: "base_asset"; day_notional_volume: number; day_notional_volume_unit: "USD";
  source_url: string; move_percent: number | null; move_window_seconds: number | null;
  positioning_changed: boolean; open_interest_change_percent: number | null; open_interest_window_seconds: number | null;
  open_interest_baseline_at: string | null;
};
export type HyperliquidWorkspaceContract = {
  venue: "hyperliquid"; key: string; id: string; outcome_id: number; side_index: 0; side_label: "Yes"; coin: string; asset_id: number;
  underlying_symbol: string; beat_id: string; ticker: string; asset_label: string; question: string; threshold: string; expiry: string;
  side_labels: ["Yes", "No"]; rule_hash: string; rule: z.infer<typeof HyperliquidRuleSchema>;
  venue_name: string | null; deployer: string | null; venue_url: string | null; source_url: string;
  observed_at: string; book_observed_at: string; valid_until: string;
  underlying: HyperliquidPublicPerp | null;
  book: { bids: PublicLevel[]; asks: PublicLevel[] } | null;
  /** Saved Yes midpoints and the contemporaneous perp marks, oldest first. */
  quote_history?: { observed_at: string; midpoint_cents: number; mark_observed_at: string; mark_price: number }[];
  quote: null | {
    best_bid_cents: number; best_ask_cents: number; midpoint_cents: number; spread_cents: number;
    best_bid_shares: number; best_ask_shares: number; offered_shares: number; offered_unit: "shares";
    thin_book: { active: boolean; spread_above_3_cents: boolean; offered_below_100_shares: boolean };
    fill_estimate: { requested_shares: number; filled_shares: number; complete: boolean; total_cost_usdc: number | null; average_price_cents: number | null };
  };
  signals: {
    near_threshold: { active: boolean; distance_percent: number | null; reference_price: number | null };
    odds_moved: null | { change_pp: number; from_midpoint_cents: number; to_midpoint_cents: number; elapsed_seconds: number;
      from_observed_at: string; to_observed_at: string };
    underlying_move: null | { change_percent: number; elapsed_seconds: number; from_observed_at: string; to_observed_at: string;
      from_mark_observed_at: string; to_mark_observed_at: string; aligned: boolean };
    worth_reviewing: { active: boolean; suppressed_by_thin_book: boolean };
  };
};
export type HyperliquidWorkspaceSnapshot = {
  version: 1; venue: "hyperliquid"; status: "ready" | "partial" | "unavailable"; generated_at: string; valid_until: string;
  source: { name: "Hyperliquid public info API"; url: string; outcomes_url: string; documentation_url: string; read_only: true };
  notes: string[]; coverage: { scope: string; bounded: true; contracts: number; contexts: number };
  perps: HyperliquidPublicPerp[]; contracts: HyperliquidWorkspaceContract[];
  diagnostics: { requests: number; bytes: number; duration_ms: number; dropped_rows: number };
};

const round = (value: number, digits = 8) => { const factor = 10 ** digits; return Math.round(value * factor) / factor; };
function levelView(level: HyperliquidLevelSchemaType): PublicLevel {
  return { price_cents: decNum(decMul(dec(level.price), decInt(100n))), shares: decNum(dec(level.size)), orders: level.orders };
}
type HyperliquidLevelSchemaType = z.infer<typeof HyperliquidLevelSchema>;
function evaluateQuote(book: HyperliquidBook) {
  const bid = dec(book.bids[0]!.price), ask = dec(book.asks[0]!.price);
  const midpoint = decMul(decAdd(bid, ask), { value: 5n, scale: 1 });
  const spreadCents = decNum(decMul(decSub(ask, bid), decInt(100n)));
  const offer: Decimal = book.asks.reduce((sum, level) => decAdd(sum, dec(level.size)), decInt(0n));
  const offered = decNum(offer);
  const spreadAbove = spreadCents > 3, offeredBelow = offered < 100;
  let remaining = decInt(100n), cost = decInt(0n), filled = decInt(0n);
  for (const level of book.asks) {
    const size = dec(level.size), take = decNum(remaining) <= decNum(size) ? remaining : size;
    if (take.value <= 0n) break;
    cost = decAdd(cost, decMul(dec(level.price), take));
    filled = decAdd(filled, take);
    remaining = decSub(remaining, take);
    if (remaining.value <= 0n) break;
  }
  const complete = remaining.value <= 0n;
  const bestAskShares = decNum(dec(book.asks[0]!.size)), bestBidShares = decNum(dec(book.bids[0]!.size));
  return {
    best_bid_cents: decNum(decMul(bid, decInt(100n))), best_ask_cents: decNum(decMul(ask, decInt(100n))),
    midpoint_cents: decNum(decMul(midpoint, decInt(100n))), spread_cents: round(spreadCents, 8),
    best_bid_shares: bestBidShares, best_ask_shares: bestAskShares, offered_shares: round(offered, 8), offered_unit: "shares" as const,
    thin_book: { active: spreadAbove || offeredBelow, spread_above_3_cents: spreadAbove, offered_below_100_shares: offeredBelow },
    fill_estimate: { requested_shares: 100, filled_shares: round(decNum(filled), 8), complete,
      total_cost_usdc: complete ? round(decNum(cost), 8) : null, average_price_cents: complete ? round(decNum(cost), 8) : null },
  };
}

function perpPublic(context: HyperliquidPerp, contextSeries: z.infer<typeof HyperliquidPerpSampleSchema>[] | undefined): HyperliquidPublicPerp {
  const series = (contextSeries ?? []).filter(row => row.observed_at <= context.observed_at);
  let current: z.infer<typeof HyperliquidPerpSampleSchema> | undefined;
  for (let i = series.length - 1; i >= 0; i--) if (series[i]!.observed_at === context.observed_at) { current = series[i]; break; }
  let baseline: z.infer<typeof HyperliquidPerpSampleSchema> | undefined;
  if (current) {
    const end = finiteTime(current.observed_at);
    const candidates = series.filter(row => row.observed_at < current.observed_at).map(row => ({ row, delta: end - finiteTime(row.observed_at) }))
      .filter(item => item.delta >= 8 * 60_000 && item.delta <= 12 * 60_000 && validDecimal(item.row.mark, true) && validDecimal(item.row.open_interest) && dec(item.row.open_interest).value > 0n);
    baseline = candidates.sort((a, b) => Math.abs(a.delta - 10 * 60_000) - Math.abs(b.delta - 10 * 60_000)
      || finiteTime(b.row.observed_at) - finiteTime(a.row.observed_at))[0]?.row;
  }
  const move = baseline ? (decNum(dec(context.mark)) / decNum(dec(baseline.mark)) - 1) * 100 : null;
  const oi = baseline ? (decNum(dec(context.open_interest)) / decNum(dec(baseline.open_interest)) - 1) * 100 : null;
  return {
    venue: "hyperliquid", beat_id: context.beat_id, ticker: context.symbol, label: context.label, observed_at: context.observed_at, timestamp_basis: "receipt",
    mark_history: series.slice(-8).map(row => ({ observed_at: row.observed_at, mark_price: decNum(dec(row.mark)), open_interest: decNum(dec(row.open_interest)) })),
    mark_price: decNum(dec(context.mark)), oracle_price: decNum(dec(context.oracle)), funding_rate: decNum(dec(context.funding_rate)),
    funding_interval_hours: 1, open_interest: decNum(dec(context.open_interest)), open_interest_unit: "base_asset",
    day_notional_volume: decNum(dec(context.day_notional_volume)), day_notional_volume_unit: "USD", source_url: context.source_url,
    move_percent: move === null ? null : round(move, 8), move_window_seconds: baseline ? (finiteTime(context.observed_at) - finiteTime(baseline.observed_at)) / 1000 : null,
    positioning_changed: oi !== null && Math.abs(oi) >= 3, open_interest_change_percent: oi === null ? null : round(oi, 8),
    open_interest_window_seconds: baseline ? (finiteTime(context.observed_at) - finiteTime(baseline.observed_at)) / 1000 : null,
    open_interest_baseline_at: baseline?.observed_at ?? null,
  };
}

// pruneHyperliquid isolates a sorted series by rule hash (includes the outcome,
// asset, side, expiry and strike). Only show a series ending at the visible book.
function quoteHistory(series: HyperliquidObservationSchemaType[], book: HyperliquidBook, context: HyperliquidPerp) {
  const end = finiteTime(book.observed_at), markEnd = finiteTime(context.observed_at);
  const pairs: NonNullable<HyperliquidWorkspaceContract["quote_history"]> = [];
  let nextTime = Infinity, nextMark = Infinity;
  for (let i = series.length - 1; i >= 0 && pairs.length < 8; i--) {
    const point = series[i]!;
    if (!point.mark_observed_at || !point.mark) continue;
    const time = finiteTime(point.observed_at), markTime = finiteTime(point.mark_observed_at);
    if (!Number.isFinite(markTime) || time >= nextTime || markTime >= nextMark || markTime > markEnd ||
        end - time > 61 * 60_000 || markEnd - markTime > 61 * 60_000 || Math.abs(markTime - time) > 60_000) continue;
    const mark = validDecimal(point.mark, true), bid = validDecimal(point.bid, true), ask = validDecimal(point.ask, true);
    const mid = validDecimal(point.midpoint, true);
    if (!mark || !bid || !ask || !mid || compareDecimal(bid, ask) >= 0 || compareDecimal(ask, decInt(1n)) > 0 ||
        compareDecimal(decMul(mid, decInt(2n)), decAdd(bid, ask)) !== 0) continue;
    if (!pairs.length && (time !== end || markTime !== markEnd || point.mark !== context.mark ||
        point.bid !== book.bids[0]!.price || point.ask !== book.asks[0]!.price)) return [];
    pairs.push({ observed_at: point.observed_at, midpoint_cents: decNum(decMul(mid, decInt(100n))),
      mark_observed_at: point.mark_observed_at, mark_price: decNum(mark) });
    nextTime = time;
    nextMark = markTime;
  }
  return pairs.reverse();
}

/**
 * Pure, read-time freshness gate and deterministic signal calculation. No
 * provider calls happen here. Missing/stale data is null, never a number.
 */
export function hyperliquidWorkspaceSnapshot(block: HyperliquidMemory | undefined, now: number): HyperliquidWorkspaceSnapshot | null {
  if (!block) return null;
  const current = pruneHyperliquid(block, now);
  if (!current) return null;
  const contexts = current.contexts, contextSeries = current.context_series;
  const marks = Object.values(contexts).filter(row => assetByBeat.has(row.beat_id)).map(row => perpPublic(row, contextSeries[row.beat_id]));
  const perpByBeat = new Map(marks.map(row => [row.beat_id, row]));
  // Keep trade candles out of contract underlyings and all mark calculations.
  const perps = marks.map(row => {
    const series = current.minute_closes?.[row.beat_id];
    return series && lastCloseAt(series) === closeBoundary(finiteTime(row.observed_at))
      ? { ...row, minute_closes: series } : row;
  });
  const contextsByBeat = new Map(Object.values(contexts).map(row => [row.beat_id, row]));
  const deadlines: number[] = perps.map(row => finiteTime(row.observed_at) + HYPERLIQUID_OBSERVATION_MS);
  const contracts: HyperliquidWorkspaceContract[] = [];
  for (const row of Object.values(current.contracts)) {
    const expiry = finiteTime(row.expiry); if (!(expiry > now)) continue;
    const book = current.books[row.key] && current.books[row.key]!.coin === row.coin ? current.books[row.key]! : undefined;
    const context = contextsByBeat.get(row.beat_id);
    const bookValid = book ? Math.min(finiteTime(book.observed_at), finiteTime(book.received_at)) + HYPERLIQUID_OBSERVATION_MS : Infinity;
    const contextValid = context ? finiteTime(context.observed_at) + HYPERLIQUID_OBSERVATION_MS : Infinity;
    const validUntil = Math.min(expiry, bookValid, contextValid);
    if (!(validUntil > now)) continue;
    // A rule remains valid until expiry, but a snapshot without either a
    // current book or a current underlying context is not an observation.
    if (!book && !context) continue;
    const quote = book ? evaluateQuote(book) : null;
    const series = current.observations[row.rule_hash] ?? [];
    // The current point must be this exact normalized book observation. Never
    // compare a fresh quote with an older mark under the same label/time.
    const last = series.at(-1), previous = series.length >= 2 ? series.at(-2) : undefined;
    const pointMatches = !!book && !!last && last.observed_at === book.observed_at && last.rule_hash === row.rule_hash;
    const currentAligned = !!context && !!book && Math.abs(finiteTime(book.observed_at) - finiteTime(context.observed_at)) <= 60_000;
    const previousAligned = !!previous?.mark && !!previous.mark_observed_at && !!previous && Math.abs(finiteTime(previous.observed_at) - finiteTime(previous.mark_observed_at)) <= 60_000;
    const aligned = currentAligned && previousAligned;
    const odds = pointMatches && previous ? { change_pp: round((decNum(dec(last!.midpoint)) - decNum(dec(previous.midpoint))) * 100, 8),
      from_midpoint_cents: round(decNum(dec(previous.midpoint)) * 100, 8), to_midpoint_cents: round(decNum(dec(last!.midpoint)) * 100, 8),
      elapsed_seconds: (finiteTime(last!.observed_at) - finiteTime(previous.observed_at)) / 1000,
      from_observed_at: previous.observed_at, to_observed_at: last!.observed_at } : null;
    const underlyingMove = aligned && context && previous?.mark && previous.mark_observed_at
      ? { change_percent: round((decNum(dec(context.mark)) / decNum(dec(previous.mark)) - 1) * 100, 8),
        elapsed_seconds: (finiteTime(book!.observed_at) - finiteTime(previous.observed_at)) / 1000,
        from_observed_at: previous.observed_at, to_observed_at: book!.observed_at,
        from_mark_observed_at: previous.mark_observed_at, to_mark_observed_at: context.observed_at, aligned: true }
      : null;
    const distance = row.rule.settlement_kind === "mark" && context
      ? (decNum(dec(context.mark)) / decNum(dec(row.threshold)) - 1) * 100 : null;
    const near = { active: distance !== null && Math.abs(distance) <= 1, distance_percent: distance === null ? null : round(distance, 8),
      reference_price: context ? decNum(dec(context.mark)) : null };
    const baseReview = !!near.active && !!underlyingMove?.aligned && Math.abs(underlyingMove.change_percent) >= .5
      && !!odds && Math.abs(odds.change_pp) < 2;
    const thin = quote?.thin_book.active ?? false;
    contracts.push({ venue: "hyperliquid", key: row.key, id: row.key, outcome_id: row.outcome_id, side_index: row.side_index,
      side_label: row.side_label, coin: row.coin, asset_id: row.asset_id, underlying_symbol: row.underlying_symbol, beat_id: row.beat_id,
      ticker: assetByBeat.get(row.beat_id)?.ticker ?? row.underlying_symbol, asset_label: assetByBeat.get(row.beat_id)?.label ?? row.underlying_symbol,
      question: row.question, threshold: row.threshold, expiry: row.expiry, side_labels: row.side_labels, rule_hash: row.rule_hash, rule: row.rule,
      venue_name: row.venue, deployer: row.deployer, venue_url: row.venue_url, source_url: row.source_url,
      observed_at: context?.observed_at ?? book?.received_at ?? current.generated_at, book_observed_at: book?.observed_at ?? current.generated_at,
      valid_until: iso(validUntil), underlying: perpByBeat.get(row.beat_id) ?? null,
      book: book ? { bids: book.bids.map(levelView), asks: book.asks.map(levelView) } : null, quote,
      quote_history: pointMatches && book && context && context.symbol === row.underlying_symbol
        ? quoteHistory(series, book, context) : [],
      signals: { near_threshold: near, odds_moved: odds, underlying_move: underlyingMove,
        worth_reviewing: { active: baseReview && !thin, suppressed_by_thin_book: baseReview && thin } } });
    deadlines.push(validUntil);
  }
  if (!contracts.length && !perps.length) return null;
  const validUntil = Math.min(...deadlines.filter(Number.isFinite));
  const status: HyperliquidWorkspaceSnapshot["status"] = block.status === "ready" && (contracts.length || perps.length)
    && contracts.every(row => row.quote && row.underlying) ? "ready" : "partial";
  return { version: 1, venue: "hyperliquid", status, generated_at: block.generated_at, valid_until: iso(validUntil),
    source: { name: "Hyperliquid public info API", url: HYPERLIQUID_INFO_URL, outcomes_url: HYPERLIQUID_OUTCOMES_URL,
      documentation_url: HYPERLIQUID_DOCS_URL, read_only: true }, notes: block.notes,
    coverage: { scope: "BTC, ETH, SOL and HYPE perp contexts; at most two standalone HIP-4 outcome contracts", bounded: true,
      contracts: contracts.length, contexts: perps.length }, perps, contracts,
    diagnostics: { requests: block.stats.requests, bytes: block.stats.bytes, duration_ms: block.stats.duration_ms, dropped_rows: block.stats.dropped_rows } };
}
