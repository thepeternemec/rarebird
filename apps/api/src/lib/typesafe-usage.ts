export type TypeSafeUsageScope = "manual" | "events";
export type TypeSafeUsageCompletion =
  | { status: "succeeded"; model: string; input_tokens: number; output_tokens: number; output?: object; request_id?: string | null }
  | { status: "failed"; failure_code: string };
export interface TypeSafeUsageLedger {
  start(attempt: { attempt_id: string; scope: TypeSafeUsageScope; request?: { input: object; request_hash: string; asset_ids: string[]; group_id?: string } }): Promise<void>;
  complete(attempt_id: string, completion: TypeSafeUsageCompletion): Promise<void>;
}

/** Bounds reservation writes before any paid HTTP request. A timed-out reservation stays conservative. */
export async function withTypeSafeUsageDeadline<T>(operation: () => PromiseLike<T>): Promise<T> {
 let timer: ReturnType<typeof setTimeout> | undefined;
 try { return await Promise.race([operation(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("usage_deadline")), 10000); })]); }
 finally { if (timer) clearTimeout(timer); }
}
