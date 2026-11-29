import { SEED_BEATS } from "@rarebird/contracts";
import { STOCKS_HREF, CRYPTO_HREF } from "./navigation";
const cryptoBeatIds = new Set(SEED_BEATS.filter(asset => asset.asset === "crypto").map(asset => asset.beat_id));

export type WorkspaceMarket = "equity" | "crypto";

export const coinIdPattern = /^[a-z0-9][a-z0-9-]{0,99}$/;

export function forecastTickerFor(beatId: string) {
  if (beatId === "b_06c91290de1c") return "BTC";
  if (beatId === "b_edbc5b5af755") return "ETH";
}

export function workspaceMarketHref(market: WorkspaceMarket) {
  return market === "crypto" ? CRYPTO_HREF : STOCKS_HREF;
}

export function workspaceAssetHref(beatId: string) {
  return workspaceMarketHref(cryptoBeatIds.has(beatId) ? "crypto" : "equity") + "?beat=" + encodeURIComponent(beatId);
}

export function workspaceCoinHref(coinId: string) {
  return CRYPTO_HREF + "?coin=" + encodeURIComponent(coinId);
}

export function workspaceSearchHref(query: string, market: WorkspaceMarket = "equity") {
  const params = new URLSearchParams({ q: query });
  if (market === "crypto") params.set("market", "crypto");
  return workspaceMarketHref(market) + "?" + params;
}

/** Keep saved asset identities and filters when migrating old workspace URLs. */
export function legacyResearchHref(query: Record<string, string | string[] | undefined>) {
  if (!["beat", "market", "coin", "q"].some(key => {
    const value = query[key];
    return Array.isArray(value) ? value.some(Boolean) : Boolean(value);
  })) return null;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) value.forEach(item => params.append(key, item));
    else if (typeof value === "string") params.append(key, value);
  }
  const beat = typeof query.beat === "string" ? query.beat : "";
  const market = cryptoBeatIds.has(beat) || query.coin || query.market === "crypto" ? "crypto" : "equity";
  return workspaceMarketHref(market) + "?" + params;
}

/** Some older coverage snapshots omit catalog IDs; resolve a stock without matching a coin ticker. */
export function workspaceStockHref(symbol: string, beatId?: string) {
  if (beatId) return workspaceAssetHref(beatId);
  const key = symbol.toUpperCase().replace(/-([A-Z])$/, ".$1");
  const asset = SEED_BEATS.find(item => item.asset !== "crypto" && item.ticker.toUpperCase().replace(/-([A-Z])$/, ".$1") === key);
  return asset ? workspaceAssetHref(asset.beat_id) : workspaceSearchHref(symbol, "equity");
}
