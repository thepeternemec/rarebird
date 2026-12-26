import deploymentMode from "../../../../../../../deployment-mode.json";
import { OddsRelay, streamEnabled } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const relay = new OddsRelay();
const encoder = new TextEncoder();
const headers = { "Cache-Control": "private, no-store, no-transform" };

export async function GET(request: Request) {
  if (!streamEnabled(deploymentMode)) return new Response(null, { status: 204, headers });
  const site = request.headers.get("sec-fetch-site");
  const sameOrigin = site ? site === "same-origin" : request.headers.get("origin") === new URL(request.url).origin;
  if (request.method !== "GET" || !sameOrigin || !request.headers.get("accept")?.includes("text/event-stream")) {
    return new Response(null, { status: 403, headers });
  }

  const client = new AbortController();
  const close = () => client.abort();
  if (request.signal.aborted) close();
  else request.signal.addEventListener("abort", close, { once: true });
  client.signal.addEventListener("abort", () => request.signal.removeEventListener("abort", close), { once: true });
  let output: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { output = controller; },
    cancel: close,
  });
  const admitted = await relay.join(client.signal, frame => {
    if (client.signal.aborted) return;
    try {
      if (typeof frame === "string") {
        if (frame === "rotate") output.enqueue(encoder.encode("event: rotate\ndata: {}\n\n"));
        output.close();
        close();
      } else if ((output.desiredSize ?? 0) > 0) {
        // A slow reader skips intermediate frames instead of queuing stale gaps.
        output.enqueue(encoder.encode("data: " + JSON.stringify(frame) + "\n\n"));
      }
    } catch { close(); }
  });
  if (!admitted) {
    close();
    return new Response(null, { status: 503, headers: { ...headers, "Retry-After": "30" } });
  }
  return new Response(stream, { headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8",
    "X-Accel-Buffering": "no", "X-Content-Type-Options": "nosniff" } });
}
