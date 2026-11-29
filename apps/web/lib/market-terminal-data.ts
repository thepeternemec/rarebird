import type { StockAlert, StockScreenerFeed } from "@rarebird/contracts";

/** A retained setup never becomes actionable just because it is displayed in a new view. */
export function terminalAlert(alert: StockAlert, feed: StockScreenerFeed, now: number, readHold: boolean): StockAlert {
  if (alert.closed_at || alert.state === "invalidated" || alert.state === "expired") return alert;
  if (now >= Date.parse(alert.expires_at)) return { ...alert, state: "expired" };
  if (readHold || feed.status !== "monitoring" || now >= Date.parse(alert.valid_until)) {
    return { ...alert, state: "data_hold", reason: "Waiting for a fresh, eligible stock measurement." };
  }
  return alert;
}
export function terminalPrediction(alert: StockAlert | undefined, now: number) {
  return alert?.state === "active" && alert.prediction && now < Date.parse(alert.prediction.valid_until) ? alert.prediction : null;
}
export function terminalWorker(feed: StockScreenerFeed | null, now: number) {
  const worker = feed?.model?.worker;
  if (!worker?.last_seen_at || !now || now - Date.parse(worker.last_seen_at) > 180000) return "Not scoring";
  return ({ scoring: "Scoring", training: "Training", warming_up: "Collecting observations", blocked: "Waiting for data", degraded: "Recovering", stopped: "Stopped", stale: "Not scoring", unavailable: "Unavailable", not_connected: "Not connected" })[worker.state];
}
