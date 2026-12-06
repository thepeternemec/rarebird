import type { Sql } from "./client.js";
import { openBalance } from "./balance.js";

/** Only pass an identity returned by Supabase auth.getUser() on the server. */
export async function findOrCreateSupabaseAccount(sql: Sql, user: { id: string; email?: string }) {
  const [account] = await sql<Array<{ account_id: string; email: string | null }>>`
    insert into public.accounts(supabase_user_id,email)
    values(${user.id}::uuid,${user.email ?? null})
    on conflict(supabase_user_id) do update set email=excluded.email
    returning account_id,email`;
  if (!account) throw new Error("account_unavailable");
  // Idempotent: sign-in never refills credits or restarts the trial.
  await openBalance(sql, account.account_id);
  return { accountId: account.account_id, email: account.email };
}
