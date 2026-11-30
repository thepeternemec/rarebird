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
