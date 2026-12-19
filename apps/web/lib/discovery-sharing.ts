import type { OpeningCandidate } from "./prediction-openings";

export type ShareAsset = { beat_id: string; ticker: string; label: string; asset: "equity" | "crypto" };
export const assetSharePath = (asset: ShareAsset) => `${asset.asset === "crypto" ? "/app/crypto" : "/app/stocks"}?beat=${encodeURIComponent(asset.beat_id)}#asset-window`;
export const safeEvidenceUrl = (value: string) => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? value : undefined; } catch { return undefined; } };
const trim = (s: string, max: number) => Array.from(s).length <= max ? s : Array.from(s).slice(0, max - 1).join("").trimEnd() + "…";
export type ShareView = {
  subject: string;
  kind: "chart" | "contract" | "asset view";
  path: `/app${string}`;
  description: string;
};
export function viewShareText(subject: string, description: string, note: string, compact = false) {
  const title = compact ? trim(subject, 32) : subject;
  const detail = compact ? trim(description, note.trim() ? 46 : 84) : description;
  const take = compact ? trim(note.trim(), 28) : note.trim();
  return `${title} · Rarebird\n${detail}${take ? `\n\nMy take: ${take}` : ""}`;
}

export function findingShareText(ticker: string, changed: string, assessed: string, note = "", compact = false) {
  const clock = new Date(assessed).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  // Compact text leaves room for an X URL and handles Unicode without breaking surrogate pairs.
  return compact ? `${ticker} · Rarebird\n${trim(changed, 100)}\nAssessed ${clock} · not a forecast${note.trim() ? `\nMy take: ${trim(note.trim(), 40)}` : ""}`
    : `${ticker} · Rarebird discovery\n${changed}\nAssessed ${clock}. Saved assessment, not a forecast.${note.trim() ? `\n\nMy take: ${note.trim()}` : ""}`;
}
export function shareIntents(url: string, text: string, compactText = text) {
  return { x: `https://twitter.com/intent/tweet?${new URLSearchParams({ text: compactText, url })}`, telegram: `https://t.me/share/url?${new URLSearchParams({ url, text })}` };
}

// Select the public snapshot by identity. No free text, note, private watch state or model requests in the URL.
export function signalSharePath(signal: OpeningCandidate) {
  const params = new URLSearchParams({ signal: signal.id });
  if (signal.evidence[0]) params.set("report", signal.evidence[0].report_id);
  return `/app?${params}#openings`;
}

export function signalCaption(signal: OpeningCandidate) {
  const report = signal.evidence[0];
  const asset = signal.kind === "stock" || signal.kind === "crypto";
  const at = Date.parse((asset && report ? report.published_at : signal.observedAt) ?? "");
  const stamp = Number.isFinite(at) ? new Date(at).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "Time unavailable";
  const context = asset && report ? report.source : `${signal.marketValue} · ${signal.marketCaption}`;
  return `${context} · ${stamp}`;
}

export function signalShareText(signal: OpeningCandidate, note = "", compact = false) {
  const subject = `${signal.categoryLabel} · ${signal.subject}`;
  if (compact) {
    // Budget for double-weighted characters, a shortened link, and an optional personal comment.
    const take = note.trim() ? `\nMy take: ${trim(note.trim(), 26)}` : "";
    return `${trim(subject, 24)} · Rarebird\n${trim(signal.title, take ? 54 : 86)}${take}`;
  }
  const check = signal.development ? `\nWatch next — ${signal.development.next_check}` : "";
  return `${subject} · Rarebird\n${signal.title}\n${signalCaption(signal)}${check}${note.trim() ? `\n\nMy take: ${note.trim()}` : ""}`;
}
