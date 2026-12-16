import { VercelObjectStore, blobConflict } from "./blob-memory.js";
import { runRefresh } from "./refresh.js";

const RUN_PATH = "rarebird/v1/demo-run.json";
const RUN_MS = 60 * 60_000;
export type DemoRunState = { active_until: number; last_started_at: number };

/** A single shared live window: any visitor's Start opens one hour; repeat presses do not stack. */
export async function demoRunStatus(): Promise<DemoRunState | null> {
  const store = new VercelObjectStore();
  const row = await store.read(RUN_PATH);
  if (!row) return null;
  try {
    const value = JSON.parse(row.text) as DemoRunState;
    return Number.isFinite(value.active_until) && Date.now() < value.active_until ? value : null;
  } catch {
    return null;
  }
}

export async function startDemoRun(): Promise<{ started: boolean; active_until: number | null; refresh: Awaited<ReturnType<typeof runRefresh>> }> {
  const existing = await demoRunStatus();
  if (existing) return { started: false, active_until: existing.active_until, refresh: { status: "already_active" as const } };
  const store = new VercelObjectStore();
  const state: DemoRunState = { active_until: Date.now() + RUN_MS, last_started_at: Date.now() };
  try {
    // `expected: null` means create-only; a racing Start loses and is reported as already active.
    await store.write(RUN_PATH, JSON.stringify(state), null, 1);
  } catch (error) {
    if (blobConflict(error)) return { started: false, active_until: state.active_until, refresh: { status: "already_active" as const } };
    throw error;
  }
  const refresh = await runRefresh();
  return { started: true, active_until: state.active_until, refresh };
}
