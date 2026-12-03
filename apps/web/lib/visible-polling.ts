type Visibility = { readonly hidden: boolean; addEventListener(type: "visibilitychange", listener: () => void): void; removeEventListener(type: "visibilitychange", listener: () => void): void };
export type PollEnvironment = { now(): number; setTimer(callback: () => void, delay: number): number; clearTimer(timer: number): void; visibility: Visibility };

/** One request and one next-read timer. Expiry and visibility cannot create a second poll loop. */
export function startVisiblePolling(read: (signal: AbortSignal, initial: boolean) => Promise<number | void>, options: { intervalMs: number; timeoutMs?: number; intervalFromCompletion?: boolean; environment?: PollEnvironment }) {
  const environment: PollEnvironment = options.environment ?? { now: Date.now, setTimer: (callback, delay) => window.setTimeout(callback, delay), clearTimer: timer => window.clearTimeout(timer), visibility: document };
  const { intervalMs, timeoutMs = 22000 } = options;
  let stopped = false, initial = true, dueAt = 0, timer: number | undefined, active: AbortController | null = null;
  function clear() { if (timer !== undefined) { environment.clearTimer(timer); timer = undefined; } }
  function schedule() {
    clear();
    if (!stopped && !environment.visibility.hidden && !active) timer = environment.setTimer(() => { timer = undefined; void run(); }, Math.max(100, dueAt - environment.now()));
  }
  async function run() {
    if (stopped || environment.visibility.hidden || active) return;
    if (environment.now() < dueAt) { schedule(); return; }
    clear(); const request = new AbortController(); active = request;
    const startedAt = environment.now(), first = initial; initial = false;
    let deadline: number | void = undefined;
    try { deadline = await read(AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]), first); }
    catch { /* The reader owns its error state. Retry only at the normal cadence. */ }
    finally {
      active = null;
      if (!stopped) {
        const now = environment.now();
        // Never hammer an expired/error response. An upcoming deadline replaces, not adds to, the interval.
        dueAt = Math.max(now + 1000, Math.min((options.intervalFromCompletion ? now : startedAt) + intervalMs, typeof deadline === "number" && Number.isFinite(deadline) && deadline > now ? deadline + 50 : Infinity));
        schedule();
      }
    }
  }
  function visibility() { if (environment.visibility.hidden) clear(); else if (environment.now() >= dueAt) void run(); else schedule(); }
  environment.visibility.addEventListener("visibilitychange", visibility);
  void run();
  return () => { stopped = true; clear(); active?.abort(); environment.visibility.removeEventListener("visibilitychange", visibility); };
}
