import type { HyperliquidWorkspaceContract, HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import type { PredictionEvidence, PredictionMarket } from "./prediction-evidence";
import { predictionCandidates } from "./prediction-evidence";

export type MarketVenueFilter = "all" | "polymarket" | "hyperliquid";
export type PolymarketVenueMarket = PredictionMarket & { venue: "polymarket"; selection_key: string };
export type VenueMarket = PolymarketVenueMarket | HyperliquidWorkspaceContract;

export type MarketUrlState = { venue: MarketVenueFilter; contract: string | null; side: number | null; q: string };

export function marketSelectionKey(market: VenueMarket): string {
  return market.venue === "hyperliquid" ? market.id : market.selection_key;
}
export function polymarketSelectionKey(id: string): string { return "polymarket:" + id; }
export function asPolymarketMarket(market: PredictionMarket): PolymarketVenueMarket {
  return { ...market, venue: "polymarket", selection_key: polymarketSelectionKey(market.id) };
}
export function isHyperliquidMarket(market: VenueMarket): market is HyperliquidWorkspaceContract {
  return market.venue === "hyperliquid";
}

/** Exact, bounded URL codec. Repeated or invalid parameters are not reinterpreted. */
export function parseMarketUrl(search: string): MarketUrlState {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const one = (key: string) => { const values = params.getAll(key); return values.length === 1 ? values[0]! : null; };
  const venueParam = one("venue");
  const venue: MarketVenueFilter = venueParam === "polymarket" || venueParam === "hyperliquid" ? venueParam : "all";
  const contractParam = one("contract")?.trim();
  const contract = contractParam && contractParam.length <= 160 && !/[\u0000-\u001f]/.test(contractParam) ? contractParam : null;
  const sideParam = one("side");
  const side = sideParam !== null && /^(?:[0-9]|[12][0-9]|3[01])$/.test(sideParam) ? Number(sideParam) : null;
  const q = (one("q") ?? "").trim().slice(0, 80);
  return { venue, contract, side, q };
}
export function marketUrlSearch(state: MarketUrlState): string {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q.slice(0, 80));
  if (state.venue !== "all") params.set("venue", state.venue);
  if (state.contract) params.set("contract", state.contract.slice(0, 160));
  if (state.side !== null) params.set("side", String(state.side));
  return params.toString();
}
export function hyperliquidWorkspaceHref(contract: Pick<HyperliquidWorkspaceContract, "id">, venue: MarketVenueFilter = "hyperliquid"): string {
  return "/app/markets?" + marketUrlSearch({ venue, contract: contract.id, side: 0, q: "" }) + "#hyperliquid-contract";
}

/**
 * Accept only the shared, versioned Hyperliquid block. Expiry is enforced by
 * an explicit clock supplied by the caller, never by an unvalidated timestamp.
 */
export function parseHyperliquidSnapshot(body: unknown): HyperliquidWorkspaceSnapshot | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const value = (body as { hyperliquid?: unknown }).hyperliquid;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const snapshot = value as Partial<HyperliquidWorkspaceSnapshot>;
  if (snapshot.version !== 1 || snapshot.venue !== "hyperliquid") return null;
  if (!["ready", "partial", "unavailable"].includes(snapshot.status ?? "")) return null;
  if (typeof snapshot.generated_at !== "string" || typeof snapshot.valid_until !== "string"
    || !Number.isFinite(Date.parse(snapshot.generated_at)) || !Number.isFinite(Date.parse(snapshot.valid_until))) return null;
  if (!Array.isArray(snapshot.contracts) || !Array.isArray(snapshot.perps)) return null;
  const validContract = (row: HyperliquidWorkspaceContract) => row && row.venue === "hyperliquid" && typeof row.id === "string"
    && typeof row.question === "string" && typeof row.beat_id === "string" && typeof row.expiry === "string" && typeof row.valid_until === "string"
    && Number.isFinite(Date.parse(row.expiry)) && Number.isFinite(Date.parse(row.valid_until));
  if (!snapshot.contracts.every(validContract) || snapshot.contracts.length > 2 || snapshot.perps.length > 4) return null;
  return snapshot as HyperliquidWorkspaceSnapshot;
}
export function hyperliquidAt(snapshot: HyperliquidWorkspaceSnapshot | null, now: number): HyperliquidWorkspaceSnapshot | null {
  if (!snapshot || !Number.isFinite(now) || snapshot.status === "unavailable") return null;
  if (Date.parse(snapshot.generated_at) > now || !(Date.parse(snapshot.valid_until) > now)) return null;
  const contracts = snapshot.contracts.filter(row => Date.parse(row.expiry) > now && Date.parse(row.valid_until) > now);
  if (!contracts.length && !snapshot.perps.length) return null;
  return { ...snapshot, contracts };
}
export function contractIsCurrent(contract: HyperliquidWorkspaceContract, now: number): boolean {
  return Number.isFinite(now) && Date.parse(contract.expiry) > now && Date.parse(contract.valid_until) > now;
}

const normalText = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
// Aliases are for finding related questions only. Evidence joins still require an exact beat ID.
const coinNames = [["btc", "bitcoin"], ["eth", "ethereum"], ["sol", "solana"], ["hype", "hyperliquid"]];
export function matchesMarketQuery(market: VenueMarket, query: string, stories: PredictionEvidence[] = []): boolean {
  const needle = normalText(query);
  if (!needle) return true;
  const names = coinNames.find(pair => pair.includes(needle.replace(/^\$/, "")));
  if (names && needle !== "hyperliquid") {
    if (market.venue === "hyperliquid") return names.includes(normalText(market.ticker));
    const words = normalText([market.question, market.slug, ...market.outcomes.map(row => row.name)].join(" ")).split(/[^a-z0-9]+/);
    return names.some(alias => words.includes(alias));
  }
  const fields = market.venue === "hyperliquid"
    ? [market.question, market.ticker, market.asset_label, market.underlying_symbol, market.threshold, String(market.outcome_id), market.coin, market.venue_name ?? "", market.side_label]
    : [market.question, market.id, market.slug, market.category ?? "", market.description ?? "", ...market.outcomes.map(row => row.name)];
  return [...fields, ...stories.flatMap(row => [row.title, row.ticker, row.label])].filter((value): value is string => typeof value === "string").some(value => normalText(value).includes(needle))
    || (market.venue === "hyperliquid" && needle.includes(":") && normalText(market.key).includes(needle));
}
export function filterVenueRows<T extends { market: VenueMarket }>(rows: T[], venue: MarketVenueFilter): T[] {
  return venue === "all" ? rows : rows.filter(row => row.market.venue === venue);
}
export function chooseVisibleRow<T extends { market: VenueMarket }>(rows: T[], requested: string | null, side: number | null): T | undefined {
  const exact = requested ? rows.find(row => marketSelectionKey(row.market) === requested) : undefined;
  if (exact) {
    if (exact.market.venue === "polymarket" && side !== null && side >= exact.market.outcomes.length) return rows.find(row => row !== exact);
    return exact;
  }
  if (!requested && side !== null) return rows.find(row => row.market.venue === "polymarket" && side < row.market.outcomes.length) ?? rows[0];
  return rows[0];
}
export function polymarketSide(outcomes: { name: string; price: number }[], index: number | null | undefined) {
  return index !== null && index !== undefined && Number.isInteger(index) && index >= 0 && index < outcomes.length ? index : 0;
}
export function hyperliquidSide(contract: HyperliquidWorkspaceContract, side: number | null | undefined) {
  return side === null || side === undefined || side === contract.side_index ? contract.side_index : null;
}

const storyTitle = (title: string) => normalText(title);
/** A report or a known duplicate headline is one story even when several assets retrieved it. */
export function dedupeEvidence(rows: PredictionEvidence[]): PredictionEvidence[] {
  const ids = new Set<string>(), titles = new Set<string>();
  return rows.filter(row => {
    const title = storyTitle(row.title);
    if (ids.has(row.report_id) || (title && titles.has(title))) return false;
    ids.add(row.report_id); if (title) titles.add(title);
    return true;
  });
}
export function venueEvidence(market: VenueMarket, evidence: PredictionEvidence[]): PredictionEvidence[] {
  if (market.venue === "hyperliquid") return dedupeEvidence(evidence.filter(row => row.beat_id === market.beat_id)).slice(0, 6);
  return dedupeEvidence(predictionCandidates(market, evidence)).slice(0, 6);
}
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value || value.length > 1000 || /[\u0000-\u001f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}
