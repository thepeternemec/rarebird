export type ShareAsset = { beat_id: string; ticker: string; label: string; asset: "equity" | "crypto" };
export const assetSharePath = (asset: ShareAsset) => `${asset.asset === "crypto" ? "/app/crypto" : "/app/stocks"}?beat=${encodeURIComponent(asset.beat_id)}#asset-window`;
export const safeEvidenceUrl = (value: string) => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? value : undefined; } catch { return undefined; } };
const trim = (s: string, max: number) => Array.from(s).length <= max ? s : Array.from(s).slice(0, max - 1).join("").trimEnd() + "…";
export function findingShareText(ticker: string, changed: string, assessed: string, note = "", compact = false) {
  const clock = new Date(assessed).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  // Compact text leaves room for an X URL and handles Unicode without breaking surrogate pairs.
  return compact ? `${ticker} · Rarebird\n${trim(changed, 100)}\nAssessed ${clock} · not a forecast${note.trim() ? `\nMy take: ${trim(note.trim(), 40)}` : ""}`
    : `${ticker} · Rarebird discovery\n${changed}\nAssessed ${clock}. Saved assessment, not a forecast.${note.trim() ? `\n\nMy take: ${note.trim()}` : ""}`;
}
export function shareIntents(url: string, text: string, compactText = text) {
  return { x: `https://twitter.com/intent/tweet?${new URLSearchParams({ text: compactText, url })}`, telegram: `https://t.me/share/url?${new URLSearchParams({ url, text })}` };
}
