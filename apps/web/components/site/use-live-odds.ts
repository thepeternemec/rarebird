import { useEffect, useRef, useState } from "react";

type Book = { bid: number; ask: number; at: number };
type Frame = {
  start: number; at: number; kalshi: boolean;
  polySampled?: boolean; kalshiSampled?: boolean;
  quotes: { symbol: string; poly: Book | null; kalshi: Book | null }[];
};
const quarter = 900_000;
const lifetime = 5_000;

function fresh(book: Book | null, frame: Frame, now: number) {
  return book && Number.isFinite(book.bid) && Number.isFinite(book.ask)
    && book.bid > 0 && book.bid < book.ask && book.ask < 100
    && Number.isSafeInteger(book.at) && frame.start <= book.at && book.at <= frame.at
    && now - book.at < lifetime ? book : null;
}

function quoteStatus(frame: Frame, poly: boolean, kalshi: boolean) {
  const sampled = frame.polySampled && frame.kalshiSampled ? "Both venues"
    : frame.polySampled ? "Polymarket" : frame.kalshiSampled ? "Kalshi" : null;
  const cadence = sampled ? sampled + " sampled every 5 seconds. " : "";
  if (!poly && !kalshi) return cadence + "Waiting for fresh quotes.";
  if (!poly) return cadence + "Kalshi only. Waiting for fresh Polymarket quotes.";
  if (!kalshi) return cadence + ((frame.kalshi || frame.kalshiSampled) ? "Polymarket only. Waiting for fresh Kalshi quotes."
    : "Polymarket only. See the minute snapshot below for Kalshi comparisons.");
  return cadence + "Polymarket Up minus Kalshi Yes, before fees. Gaps require quotes within 3 seconds. Settlement rules differ.";
}

// Mounted only for the selected tab, after opt-in. The server sends complete frames, never deltas.
export function useLiveOdds(start: number, rows: { symbol: string; open_time: string; deadline: number }[]) {
  const [frame, setFrame] = useState<Frame | null>(null);
  const [status, setStatus] = useState("Connecting…");
  const failures = useRef(0);
  useEffect(() => {
    let source: EventSource | null = null, retry: number | undefined, latest = 0;
    function close() {
      window.clearTimeout(retry);
      retry = undefined;
      source?.close();
      source = null;
    }
    function connect() {
      if (document.hidden || source || retry !== undefined) return;
      if (Date.now() >= start + quarter) { setStatus("Waiting for the next window."); return; }
      if (typeof EventSource === "undefined") { setStatus("Live odds unavailable in this browser."); return; }
      const current = source = new EventSource("/api/markets/crypto/live");
      current.addEventListener("message", event => {
        if (source !== current || document.hidden) return;
        let next: Frame;
        try { next = JSON.parse(event.data); } catch { return; }
        const now = Date.now();
        if (next?.start !== start || !Number.isSafeInteger(next.at) || next.at < start || next.at < latest
          || next.at > now || now - next.at >= lifetime || now >= start + quarter
          || !Array.isArray(next.quotes) || next.quotes.length > 8 || typeof next.kalshi !== "boolean") return;
        latest = next.at;
        setFrame(next);
      });
      current.addEventListener("rotate", () => {
        if (source !== current) return;
        close();
        setFrame(null);
        if (Date.now() + 1000 >= start + quarter) { setStatus("Waiting for the next window."); return; }
        setStatus("Reconnecting…");
        connect();
      });
      current.addEventListener("error", () => {
        if (source !== current) return;
        close(); // Disable EventSource's unbounded automatic retries.
        setFrame(null);
        if (failures.current >= 4) { setStatus("Live odds unavailable. Minute snapshots continue."); return; }
        setStatus("Reconnecting… Minute snapshots continue.");
        retry = window.setTimeout(() => { retry = undefined; connect(); }, 2000 * 2 ** failures.current++);
      });
    }
    function visibility() {
      if (document.hidden) { close(); setFrame(null); setStatus("Connecting…"); }
      else connect();
    }
    document.addEventListener("visibilitychange", visibility);
    connect();
    return () => { close(); document.removeEventListener("visibilitychange", visibility); };
  }, [start]);

  const [, updateClock] = useState(0);
  const now = Date.now();
  const quotes = rows.flatMap(row => {
    if (!frame || frame.start !== Date.parse(row.open_time) || now >= row.deadline) return [];
    const matches = frame.quotes.filter(q => q?.symbol === row.symbol);
    if (matches.length !== 1) return [];
    const quote = matches[0]!;
    const poly = fresh(quote.poly, frame, now);
    const kalshi = frame.kalshi ? fresh(quote.kalshi, frame, now) : null;
    // Preserve the row between samples without retaining an expired price.
    if (!poly && !kalshi && !frame.polySampled && !frame.kalshiSampled) return [];
    const gap = poly && kalshi && Math.abs(poly.at - kalshi.at) <= 3000
      ? Math.round((poly.ask - kalshi.ask) * 10_000) / 10_000 : null;
    return [{ symbol: row.symbol, poly, kalshi, gap }];
  });
  // Empty heartbeats and unverified books are not evidence of a recovered stream.
  const hasPoly = quotes.some(q => !!q.poly), hasKalshi = quotes.some(q => !!q.kalshi);
  useEffect(() => { if (hasPoly || hasKalshi) failures.current = 0; }, [hasPoly, hasKalshi]);
  const expiry = Math.min(...quotes.flatMap(q => [q.poly?.at ?? Infinity, q.kalshi?.at ?? Infinity])) + lifetime;
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const timer = window.setTimeout(() => updateClock(n => n + 1), Math.max(0, expiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [expiry]);
  return { quotes, paired: frame?.kalshi || frame?.kalshiSampled,
    status: frame ? quoteStatus(frame, hasPoly, hasKalshi) : status };
}
