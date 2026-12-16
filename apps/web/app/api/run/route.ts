import { startDemoRun, demoRunStatus } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const active = await demoRunStatus();
  return Response.json({ active: active !== null, active_until: active ? new Date(active.active_until).toISOString() : null });
}

export async function POST() {
  const result = await startDemoRun();
  return Response.json({
    started: result.started,
    active_until: result.active_until ? new Date(result.active_until).toISOString() : null,
    refresh: result.refresh,
  });
}
