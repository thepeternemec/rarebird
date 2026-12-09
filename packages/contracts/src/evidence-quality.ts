import { SEED_BEATS } from "./seed.js";

const catalog = new Map(SEED_BEATS.map(a => [a.beat_id, a]));
const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const mentions = (text: string, name: string) => (` ${normalized(text)} `).includes(` ${normalized(name)} `);
const symbols = new Map<string, typeof SEED_BEATS>();
for (const asset of SEED_BEATS) {
  const key = asset.ticker.toUpperCase();
  symbols.set(key, [...(symbols.get(key) ?? []), asset]);
}
const collisions = new Map(SEED_BEATS.map(a => [a.beat_id, (symbols.get(a.ticker.toUpperCase()) ?? []).filter(b =>
  b.beat_id !== a.beat_id && (b.asset === "crypto") !== (a.asset === "crypto"))]));

export const evidenceIdentityAlternatives = (beatId: string) => (collisions.get(beatId) ?? []).slice(0, 8).map(a => ({
  beat_id: a.beat_id, label: a.label, ticker: a.ticker, asset: a.asset ?? "equity",
}));

/** Additional conservative guard for cross-market ticker collisions. Saved model scores stay unchanged. */
export function evidenceIdentitySupported(beatId: string, title: string): boolean {
  const asset = catalog.get(beatId), others = collisions.get(beatId) ?? [];
  if (!asset || !others.length) return true;
  const distinctName = (label: string, ticker: string) => normalized(label) !== normalized(ticker);
  if (others.some(a => distinctName(a.label, a.ticker) && mentions(title, a.label))) return false;
  if (distinctName(asset.label, asset.ticker) && mentions(title, asset.label)) return true;
  if (!mentions(title, asset.ticker)) return false;
  return asset.asset === "crypto"
    ? /\b(crypto(?:currency)?|blockchain|token|coin|mainnet|testnet|devnet|on.chain|defi|staking|validator|wallet|protocol|network|platform|quantum|governance)\b/i.test(title)
    : /\b(stock|shares|earnings|dividend|buyback|revenue|nasdaq|nyse)\b/i.test(title);
}

export function usefulAttentionEvidence(beatId: string, report: { title: string; identity: number; relevance: number; materiality: number }): boolean {
  return report.identity >= .9 && report.relevance >= .65 && report.materiality >= .4 && evidenceIdentitySupported(beatId, report.title);
}

/** Discovery excludes generic price commentary; raw reporting and original judgments remain available. */
export function discoveryHeadline(title: string): boolean {
  return !/\b(price (?:target|prediction|forecast)|analyst forecast|technical analysis|could (?:surge|soar|rally)|next (?:bitcoin|ethereum))\b/i.test(title);
}
