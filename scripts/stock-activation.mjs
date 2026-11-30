/** Read-only activation check. No secrets, collection, training or test notifications. */
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

export function stockActivation(screener, now = Date.now()) {
  const source = screener?.source ?? {};
  const lastScan = Date.parse(source.last_scan_at ?? "");
  const checks = {
    universe: { ok: Boolean(screener?.universe_snapshot?.id && screener?.universe?.length > 0), securities: screener?.universe?.length ?? 0,
      feed: source.feed, universe_version: screener?.universe_snapshot?.id },
    feed: { ok: ["monitoring", "warming_up", "market_closed"].includes(screener?.status), status: screener?.status ?? "unavailable" },
    detector: { ok: Number.isFinite(lastScan) && now - lastScan <= 90000 && lastScan <= now + 5000
        && ["monitoring", "warming_up", "market_closed"].includes(screener?.status),
      last_scan_at: source.last_scan_at ?? null, mode: source.mode ?? null },
    delivery: { ok: screener?.delivery?.configured === true, acknowledged: screener?.delivery?.delivered ?? 0,
      pending: screener?.delivery?.pending ?? 0, failed: screener?.delivery?.failed ?? 0 },
  };
  return { ready: Object.values(checks).every(check => check.ok), checks,
    note: "Readiness checks stock coverage, detector freshness and delivery configuration. A delivery acknowledgement and a forward outcome still require a real eligible setup." };
}

async function main() {
  const { values } = parseArgs({ options: { origin: { type: "string", default: "https://www.rarebird.network" }, json: { type: "boolean" } } });
  const origin = new URL(values.origin);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Use an HTTPS origin without credentials, path or query");
  const read = async path => {
    const response = await fetch(new URL(path, origin), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Read failed with HTTP ${response.status}`);
    return response.json();
  };
  const screener = await read("/api/v2/stock-screener");
  const result = stockActivation(screener);
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(result.ready ? "Stock service configuration is ready." : "Stock activation has unfinished checks.");
    for (const [name, check] of Object.entries(result.checks)) console.log(`${check.ok ? "PASS" : "WAIT"} ${name} ${JSON.stringify(check)}`);
    console.log(result.note);
  }
  process.exitCode = result.ready ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Stock activation could not be checked. Verify the origin and public API availability."); process.exitCode = 1; });
}
