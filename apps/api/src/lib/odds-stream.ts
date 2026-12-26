import { constants, createPrivateKey, sign } from "node:crypto";
import { waitUntil } from "@vercel/functions";
import WebSocket from "ws";
import { z } from "zod";
import { VercelObjectStore, type ObjectStore } from "./blob-memory.js";
import { readStreamWindow } from "./minute-odds.js";
import { parseKalshiTick, parsePolyTick, type WireQuote } from "./odds-wire.js";

const leasePath = "rarebird/v1/crypto-stream.json";
const leaseSchema = z.object({ minute: z.number().int(), starts: z.number().int().min(1).max(2), until: z.number().int() });
const path = "/trade-api/ws/v2";
const duration = 240_000;
type Venue = "poly" | "kalshi";
type Quote = Omit<WireQuote, "symbol">;
export type StreamFrame = { start: number; at: number; kalshi: boolean;
  quotes: Array<{ symbol: string; poly: Quote | null; kalshi: Quote | null }> };
type Listener = (frame: StreamFrame | "disconnect" | "rotate") => void;
type Window = NonNullable<Awaited<ReturnType<typeof readStreamWindow>>>;

export function kalshiHeaders(now: number, env: NodeJS.ProcessEnv = process.env) {
  const id = env.KALSHI_API_KEY_ID?.trim(), pem = env.KALSHI_PRIVATE_KEY;
  if (!id || !pem || !/^[\w-]{1,128}$/.test(id)) return null;
  try {
    const key = createPrivateKey(pem.replaceAll("\\n", "\n"));
    const bytes = Buffer.from(now + "GET" + path);
    if (key.asymmetricKeyType !== "ed25519" && key.asymmetricKeyType !== "rsa") return null;
    const signature = key.asymmetricKeyType === "ed25519" ? sign(null, bytes, key)
      : sign("sha256", bytes, { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_DIGEST });
    return { "KALSHI-ACCESS-KEY": id, "KALSHI-ACCESS-TIMESTAMP": String(now),
      "KALSHI-ACCESS-SIGNATURE": signature.toString("base64") };
  } catch { return null; }
}

// Fluid instances can fan out in memory. A conditional lease bounds cost across
// instances/deployments, including failed handshakes and rapidly toggled tabs.
async function reserve(store: ObjectStore, close: number) {
  const row = await store.read(leasePath);
  const old = row && leaseSchema.parse(JSON.parse(row.text));
  const now = Date.now(), minute = Math.floor(now / 60000);
  const starts = old?.minute === minute ? old.starts + 1 : 1;
  if (starts > 2 || (old && (old.until > now || old.minute > minute)) || close <= now + 1000) return;
  if (row && (!row.etag || row.etag.startsWith("W/"))) return;
  const until = Math.min(now + duration, close);
  const etag = await store.write(leasePath, JSON.stringify({ minute, starts, until }), row?.etag ?? null, 1);
  if (!etag || etag.startsWith("W/") || Date.now() >= until) return;
  return { until, release() {
    if (Date.now() < until) {
      const cleanup = store.write(leasePath, JSON.stringify({ minute, starts, until: 0 }), etag, 1).catch(() => {});
      waitUntil(cleanup);
    }
  } };
}

type Lease = NonNullable<Awaited<ReturnType<typeof reserve>>>;
type Connect = (url: string, options: WebSocket.ClientOptions) => WebSocket;
export class OddsRelay {
  private listeners = new Set<Listener>();
  private opening?: Promise<boolean>;
  private session?: { window: Window; lease: Lease; timer: NodeJS.Timeout; rotate: NodeJS.Timeout };
  private sockets: Partial<Record<Venue, WebSocket>> = {};
  private quotes = { poly: new Map<string, Quote>(), kalshi: new Map<string, Quote>() };
  private lastTraffic = { poly: 0, kalshi: 0 };
  private lastHeartbeat = 0;

  constructor(private store: ObjectStore = new VercelObjectStore(),
    private getWindow = readStreamWindow,
    private connect: Connect = (url, options) => new WebSocket(url, options),
    private auth = kalshiHeaders) {}

  async join(signal: AbortSignal, emit: Listener): Promise<boolean> {
    if (signal.aborted || this.listeners.size >= 100) return false;
    const send: Listener = frame => {
      if (frame === "rotate" || frame === "disconnect") signal.removeEventListener("abort", leave);
      emit(frame);
    };
    const leave = () => {
      this.listeners.delete(send);
      if (!this.listeners.size) this.stop("disconnect");
    };
    this.listeners.add(send);
    signal.addEventListener("abort", leave, { once: true });
    if (this.session) return true;
    const ready = await (this.opening ??= this.open().catch(() => {
      this.stop("disconnect");
      return false;
    }).finally(() => { this.opening = undefined; }));
    if (!ready) {
      this.listeners.delete(send);
      signal.removeEventListener("abort", leave);
    }
    return ready && !signal.aborted;
  }

  private async open() {
    const window = await this.getWindow(this.store);
    if (!window?.targets.length || !this.listeners.size) return false;
    const lease = await reserve(this.store, window.start + 900_000);
    if (!lease) return false;
    if (!this.listeners.size) { lease.release(); return false; }
    this.session = { window, lease, timer: setInterval(() => this.tick(), 1000),
      rotate: setTimeout(() => this.stop("rotate"), lease.until - Date.now()) };
    this.lastHeartbeat = Date.now();
    this.socket("poly", "wss://ws-subscriptions-clob.polymarket.com/ws/market",
      { type: "market", assets_ids: window.targets.map(t => t.token), custom_feature_enabled: true });
    const headers = this.auth(Date.now());
    if (headers) this.socket("kalshi", "wss://external-api-ws.kalshi.com" + path,
      { id: 1, cmd: "subscribe", params: { channels: ["ticker"], market_tickers: window.targets.map(t => t.ticker) } }, headers);
    return true;
  }

  private socket(venue: Venue, url: string, subscription: object, headers?: Record<string, string>) {
    const ws = this.connect(url, { headers, followRedirects: false, handshakeTimeout: 7000,
      maxPayload: 512_000, perMessageDeflate: false });
    this.sockets[venue] = ws;
    this.lastTraffic[venue] = Date.now();
    const current = () => ws === this.sockets[venue];
    const fail = () => {
      if (!current()) return;
      delete this.sockets[venue];
      this.quotes[venue].clear();
      ws.terminate();
      if (venue === "poly") this.stop("disconnect");
    };
    ws.on("error", fail);
    ws.on("close", fail);
    ws.on("open", () => { if (current()) ws.send(JSON.stringify(subscription)); });
    ws.on("ping", () => { if (current()) this.lastTraffic[venue] = Date.now(); });
    ws.on("message", data => {
      if (!current() || !this.session) return;
      const now = Date.now();
      this.lastTraffic[venue] = now;
      const text = data.toString();
      if (venue === "kalshi" && /"type"\s*:\s*"error"/.test(text)) return fail();
      const { start, targets } = this.session.window;
      const decode = venue === "poly" ? parsePolyTick : parseKalshiTick;
      for (const { symbol, at, bid, ask } of decode(text, targets)) {
        const rows = this.quotes[venue], prior = rows.get(symbol)?.at ?? 0;
        if (!at || at > now + 1000) rows.set(symbol, { at: prior, bid: 0, ask: 0 });
        else if (at >= start && at >= prior && at < start + 900_000) rows.set(symbol, { at, bid, ask });
      }
    });
  }

  private tick() {
    const session = this.session, now = Date.now();
    if (!session) return;
    if (now >= session.lease.until) return this.stop("rotate");
    if (now - this.lastTraffic.poly > 20_000) return this.stop("disconnect");
    if (this.sockets.kalshi && now - this.lastTraffic.kalshi > 25_000) {
      this.sockets.kalshi.terminate();
      this.quotes.kalshi.clear();
      delete this.sockets.kalshi;
    }
    if (now - this.lastHeartbeat >= 10_000 && this.sockets.poly?.readyState === WebSocket.OPEN) {
      this.sockets.poly.send("PING");
      this.lastHeartbeat = now;
    }
    const latest = (venue: Venue, symbol: string) => {
      const row = this.quotes[venue].get(symbol);
      return row && row.bid > 0 && row.at <= now && now - row.at < 5000 ? row : null;
    };
    const { start, targets } = session.window;
    const frame: StreamFrame = { start, at: now, kalshi: !!this.sockets.kalshi,
      quotes: targets.map(({ symbol }) => ({ symbol, poly: latest("poly", symbol), kalshi: latest("kalshi", symbol) })) };
    for (const send of this.listeners) send(frame);
  }

  private stop(reason: "disconnect" | "rotate") {
    const session = this.session;
    if (!session) return;
    this.session = undefined;
    clearTimeout(session.rotate);
    clearInterval(session.timer);
    const sockets = this.sockets;
    this.sockets = {};
    for (const ws of Object.values(sockets)) ws.terminate();
    this.quotes.poly.clear();
    this.quotes.kalshi.clear();
    session.lease.release();
    const listeners = this.listeners;
    this.listeners = new Set();
    for (const send of listeners) send(reason);
  }
}
