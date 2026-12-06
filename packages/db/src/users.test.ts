import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { findOrCreateSupabaseAccount } from "./users.js";
import { findOrCreateAccount, hashKey, issueKeyForAccount } from "./keys.js";
import { balanceFor, trialFor } from "./balance.js";

const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
test("Supabase accounts remain isolated and stable; parallel key rotations cannot create two live keys", { skip: !connection }, async () => {
  const url = new URL(connection!);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/rarebird_intelligence_test", "Dedicated disposable database only");
  const sql = postgres(connection!, { max: 4, prepare: false, onnotice: () => {} });
  const accountIds: string[] = [];
  try {
    for (const file of ["schema.sql", "user-auth.sql", "private-access.sql"])
      await sql.unsafe(readFileSync(new URL(`../../../db/${file}`, import.meta.url), "utf8"));
    const identity = { id: crypto.randomUUID(), email: "same-address@example.invalid" };
    const first = await findOrCreateSupabaseAccount(sql, identity); accountIds.push(first.accountId);
    await sql`update public.account_balance set credits_micro=123 where account_id=${first.accountId}`;
    await sql`insert into public.usage_ledger(account_id,route,cost_micro,credits_after,created_at)
      values(${first.accountId},'__trial_start__',0,123,now()-interval '8 days')`;
    const again = await findOrCreateSupabaseAccount(sql, { ...identity, email: "changed@example.invalid" });
    assert.equal(again.accountId, first.accountId); assert.equal(again.email, "changed@example.invalid");
    assert.equal((await balanceFor(sql,first.accountId)).creditsMicro,123);
    assert.equal((await trialFor(sql,first.accountId)).expired,true);
    const second = await findOrCreateSupabaseAccount(sql, { ...identity, id: crypto.randomUUID() }); accountIds.push(second.accountId);
    const github = await findOrCreateAccount(sql, { id: Date.now(), login: "auth-test", name: null, email: identity.email }); accountIds.push(github.accountId);
    assert.equal(new Set(accountIds).size,3,"email is never an application account-linking key");
    const [left,right] = await Promise.all([issueKeyForAccount(sql,first.accountId),issueKeyForAccount(sql,first.accountId)]);
    const keys = await sql<Array<{key_hash:string}>>`select key_hash from public.api_keys where account_id=${first.accountId} and revoked_at is null`;
    assert.equal(keys.length,1);
    assert.ok([await hashKey(left),await hashKey(right)].includes(keys[0]!.key_hash));
    assert.equal((await balanceFor(sql,first.accountId)).creditsMicro,123);
    assert.equal((await trialFor(sql,first.accountId)).expired,true);
    const [mapping] = await sql`select stripe_customer_id from public.accounts where account_id=${first.accountId}`;
    assert.equal(mapping!.stripe_customer_id,null,"no Stripe customer or paid access is created");
    const [privileges] = await sql`select
      case when exists(select 1 from pg_roles where rolname='authenticated') then has_table_privilege('authenticated','public.accounts','SELECT') else false end as readable`;
    assert.equal(privileges!.readable,false,"browser JWTs cannot read account/billing rows directly");
  } finally {
    if(accountIds.length) {
      await sql`delete from public.usage_ledger where account_id=any(${accountIds}::uuid[])`;
      await sql`delete from public.api_keys where account_id=any(${accountIds}::uuid[])`;
      await sql`delete from public.accounts where account_id=any(${accountIds}::uuid[])`;
    }
    await sql.end({timeout:2});
  }
});
