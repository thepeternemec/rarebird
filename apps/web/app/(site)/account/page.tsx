import { redirect } from "next/navigation";
import { db, balanceFor, describeKeyForAccount, findOrCreateSupabaseAccount, trialFor } from "@rarebird/db";
import { PublicPage, PageEyebrow } from "@/components/site/public-page";
import { AccountKeyForm, SignOutForm } from "@/components/auth/auth-forms";
import { verifiedUser } from "@/lib/auth/server";
import "@/components/auth/auth.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your Rarebird account", robots: { index: false, follow: false } };
export default async function Account() {
  const { user, status } = await verifiedUser();
  if (!user && status === "signed_out") redirect("/sign-in?next=%2Faccount");
  let details = null;
  if (user) {
    try {
      const account = await findOrCreateSupabaseAccount(db(), { id: user.id, email: user.email });
      const [balance, trial, key] = await Promise.all([balanceFor(db(), account.accountId), trialFor(db(), account.accountId), describeKeyForAccount(db(), account.accountId)]);
      details = { account, balance, trial, key };
    } catch { /* Do not expose SQL, credentials or profile data through errors. */ }
  }
  return <PublicPage active="/account" className="rb-auth-page"><div className="rb-account-layout">
    <div className="rb-auth-intro"><PageEyebrow>Your account</PageEyebrow><h1>Welcome back.</h1><p>Your Rarebird account and agent access.</p><a href="/app">Open the market workspace →</a></div>
    {!details ? <section className="rb-auth-card"><h2>Account temporarily unavailable</h2><p>We couldn’t load your account. Please try again in a moment.</p><a href="/account">Try again</a>{user && <SignOutForm />}</section> : <>
      <section className="rb-auth-card" aria-labelledby="account-title"><h2 id="account-title">Account details</h2><dl className="rb-account-meta">
        <div><dt>Email</dt><dd>{details.account.email ?? "Not shared by your sign-in provider"}</dd></div>
        <div><dt>Account ID</dt><dd>{details.account.accountId}</dd></div>
        <div><dt>Membership</dt><dd>Free access · Billing is not enabled</dd></div>
      </dl><SignOutForm /></section>
      <section className="rb-auth-card" aria-labelledby="agent-access-title"><h2 id="agent-access-title">Agent access</h2><p>Public MCP and market browsing work without a key. An API key connects metered REST requests to this account.</p>
        <dl className="rb-account-meta"><div><dt>API trial</dt><dd>{details.trial.expired ? "Expired" : details.trial.expiresAt ? `Ends ${details.trial.expiresAt.toISOString().slice(0, 10)} (UTC)` : "Seven days from your first metered request"}</dd></div>
          <div><dt>Available API credit</dt><dd>${((details.trial.expired ? 0 : details.balance.creditsMicro) / 1e6 + details.balance.toppedUpMicro / 1e6).toFixed(2)}</dd></div>
          <div><dt>API key</dt><dd>{details.key ? `Active · Created ${details.key.createdAt.slice(0, 10)}` : "No key created"}</dd></div></dl>
        <AccountKeyForm hasKey={!!details.key} /><p className="rb-auth-note"><a href="/docs/quickstart">Connect an agent</a> · Existing GitHub API-key accounts remain separate.</p>
      </section>
    </>}
  </div></PublicPage>;
}
