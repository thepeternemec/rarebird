/**
 * Self-serve API keys, gated on GitHub.
 *
 *   GET /api/keys/authorize  -> GitHub, asking for read:user and nothing else
 *   GET /api/keys/callback   -> exchange, upsert the account, issue a key
 *
 * The key is rendered into the callback's HTML rather than passed in a redirect
 * query string. A secret in a URL ends up in browser history, in referrer headers
 * and in any proxy log on the way — and this is the one value that must not leak.
 */
import { Hono } from "hono";
import { db, describeKeyForAccount, findOrCreateAccount, hasDatabaseEnv, issueKeyForAccount, openBalance, resolveKey, trialFor, TRIAL_DAYS } from "@rarebird/db";
import { authorizeUrl, exchangeCodeForUser, oauthConfig, oauthOrigin, signState, verifyState } from "./github.js";

export const keyRoutes = new Hono();

/** A private, zero-cost check an agent can use to explain its trial deadline. */
keyRoutes.get("/trial", async (c) => {
  c.header("Cache-Control", "no-store");
  const bearer = c.req.header("authorization") ?? "";
  const secret = bearer.toLowerCase().startsWith("bearer ") ? bearer.slice(7).trim() : "";
  if (!secret) return c.json({ error: "A bearer key is required." }, 401);
  if (!hasDatabaseEnv()) return c.json({ error: "Trial status is unavailable." }, 503);
  try {
    const sql = db();
    const key = await resolveKey(sql, secret);
    if (!key?.accountId) return c.json({ error: "An account key is required." }, 401);
    const [balance, trial] = await Promise.all([openBalance(sql, key.accountId), trialFor(sql, key.accountId)]);
    const spendable = (trial.expired ? 0 : balance.creditsMicro) + balance.toppedUpMicro;
    return c.json({
      status: balance.toppedUpMicro > 0 ? "paid" : trial.expired ? "expired" : spendable <= 0 ? "credit_exhausted" : trial.startedAt ? "active" : "ready",
      trial_days: TRIAL_DAYS,
      started_at: trial.startedAt?.toISOString() ?? null,
      expires_at: trial.expiresAt?.toISOString() ?? null,
      trial_credit_micro: trial.expired ? 0 : balance.creditsMicro,
      paid_balance_micro: balance.toppedUpMicro,
      public_access: { requires_key: false, requests_per_minute: 120 },
    });
  } catch (error) {
    console.error("trial status failed:", error);
    return c.json({ error: "Trial status is temporarily unavailable." }, 503);
  }
});

function originOf(requestUrl: string): string {
  return new URL(requestUrl).origin;
}

keyRoutes.get("/authorize", (c) => {
  c.header("Cache-Control", "no-store");
  const origin = originOf(c.req.url);
  const canonical = oauthOrigin(origin);
  // Start on the callback's deployment so credentials and signed state agree,
  // even when a preview uses a different GitHub app or state-signing secret.
  if (canonical !== origin) return c.redirect(`${canonical}/api/keys/authorize`, 302);
  const config = oauthConfig();
  if (!config) {
    return c.html(unconfigured(), 503);
  }
  return c.redirect(authorizeUrl(origin, signState()), 302);
});

keyRoutes.get("/callback", async (c) => {
  const config = oauthConfig();
  if (!config) return c.html(unconfigured(), 503);

  const code = c.req.query("code");
  // GitHub reports a declined authorisation here rather than at the token exchange.
  const denied = c.req.query("error");
  if (denied) return c.html(page("Not authorised", `<p>GitHub said: <code>${escapeHtml(denied)}</code>.</p>`), 400);

  if (!code) return c.html(page("Missing code", "<p>GitHub did not send an authorisation code.</p>"), 400);
  if (!verifyState(c.req.query("state"))) {
    // The signed state exists to stop a flow the user never started from being
    // completed against their browser.
    return c.html(page("Expired", "<p>That sign-in link is older than ten minutes or was not issued here. Start again.</p>"), 400);
  }
  if (!hasDatabaseEnv()) {
    return c.html(page("Unavailable", "<p>Storage is not configured, so a key cannot be issued.</p>"), 503);
  }

  try {
    const user = await exchangeCodeForUser(originOf(c.req.url), code);
    const sql = db();
    const account = await findOrCreateAccount(sql, user);
    const secret = await issueKeyForAccount(sql, account.accountId, `github:${user.login}`);
    return c.html(issued(user.login, secret));
  } catch (error) {
    console.error("key issuance failed:", error);
    return c.html(page("Could not issue a key", `<p>${escapeHtml((error as Error).message)}</p><p>Try again, or open an issue.</p>`), 500);
  }
});

/** What the account already holds, without revealing the secret. */
keyRoutes.get("/status", async (c) => {
  const login = c.req.query("login");
  if (!login || !hasDatabaseEnv()) return c.json({ key: null });
  const sql = db();
  const rows = await sql<Array<{ account_id: string }>>`
    select account_id from public.accounts where github_login = ${login} limit 1`;
  if (!rows[0]) return c.json({ key: null });
  return c.json({ key: await describeKeyForAccount(sql, rows[0].account_id) });
});

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

// This small standalone shell also covers OAuth errors, before Next can render.
// Keep its public theme values in step with the web design-system contract test.
const SHELL = (title: string, body: string) => `<!doctype html>
<html lang="en" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)} · Rarebird</title>
<script>try{document.documentElement.dataset.theme=localStorage.getItem("rarebird-theme")==="light"?"light":"dark"}catch(e){}</script>
<style>
  @font-face{font-family:Geist;src:url('/fonts/geist-latin.woff2') format('woff2');font-weight:100 900;font-display:swap}
  @font-face{font-family:'Geist Mono';src:url('/fonts/geist-mono-latin.woff2') format('woff2');font-weight:100 900;font-display:swap}
  :root{color-scheme:dark;--rb-canvas:#212121;--rb-surface:#292929;--rb-wash:#303030;--rb-line:#474747;--rb-ink:#fafafa;--rb-muted:#b3b3b3;--rb-brand:#e6e6e6;--rb-action:#ffbcca;--rb-action-ink:#161616;--rb-dot:#474747;--rb-inset-shadow:inset 3px 3px 7px rgb(0 0 0 / .2),inset -1px -1px 4px rgb(255 255 255 / .04)}
  html[data-theme="light"]{color-scheme:light;--rb-canvas:#fafafa;--rb-surface:#ffffff;--rb-wash:#f0f0f0;--rb-line:#d9d9d9;--rb-ink:#161616;--rb-muted:#616161;--rb-brand:#3d3d3d;--rb-dot:#cfcfcf;--rb-inset-shadow:inset 3px 3px 7px rgb(22 22 22 / .07),inset -1px -1px 4px rgb(255 255 255 / .8)}
  *{box-sizing:border-box}html{min-width:320px;background:var(--rb-canvas)}body{margin:0;background:var(--rb-canvas);color:var(--rb-ink);font:400 16px/1.5 Geist,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased}
  a{color:inherit;text-underline-offset:4px}a:focus-visible{outline:2px solid var(--rb-brand);outline-offset:5px}
  .nav{position:absolute;inset:12px 48px auto;display:flex;align-items:center;gap:24px;min-height:50px;padding:4px 6px 4px 24px;border-radius:999px;background:var(--rb-wash)}.brand{margin-right:auto;font-size:22px;letter-spacing:-.06em;text-decoration:none}.nav>a:not(.brand){display:inline-flex;align-items:center;justify-content:center;min-height:42px;font:400 14px/18px 'Geist Mono',monospace;text-transform:uppercase;text-decoration:none}.nav .action{gap:10px;padding:12px 18px;border-radius:999px;background:var(--rb-action);color:var(--rb-action-ink)}
  main{padding-bottom:112px}.hero{position:relative;padding:144px 24px 80px;text-align:center}.hero::before{position:absolute;z-index:0;top:96px;left:50%;width:min(calc(100% - 96px),1080px);height:420px;background-image:linear-gradient(to right,var(--rb-dot) 1px,transparent 1px),linear-gradient(to bottom,var(--rb-dot) 1px,transparent 1px);background-size:18px 18px;-webkit-mask-image:radial-gradient(ellipse at 50% 42%,#000 0%,#000 46%,transparent 78%);mask-image:radial-gradient(ellipse at 50% 42%,#000 0%,#000 46%,transparent 78%);transform:translateX(-50%);content:'';pointer-events:none}.hero>*{position:relative}.eyebrow{display:inline-flex;align-items:center;min-height:26px;padding:4px 12px;border-radius:999px;background:var(--rb-line);font:400 12px/18px 'Geist Mono',monospace;text-transform:uppercase}
  h1{max-width:1100px;min-height:112px;margin:22px auto 0;font-size:56px;font-weight:500;line-height:1;letter-spacing:-.01em;text-wrap:balance;overflow-wrap:anywhere}.hero>p{margin:28px auto 0;color:var(--rb-muted);font-size:16px;line-height:20px}.panel{width:min(calc(100% - 96px),860px);margin-inline:auto;padding:40px;border:1px solid var(--rb-line);border-radius:32px;background:var(--rb-wash);box-shadow:var(--rb-inset-shadow);overflow-wrap:anywhere}.panel p{margin:0 0 24px;color:var(--rb-muted)}.panel>p:last-child,.note>p:last-child{margin-bottom:0}.panel strong{color:var(--rb-ink);font-weight:500}.panel a{color:var(--rb-brand)}
  code,pre{font-family:'Geist Mono',monospace}code{font-size:.85em}pre{max-width:100%;margin:0 0 24px;padding:24px;border:1px solid var(--rb-line);border-radius:24px;background:var(--rb-surface);color:var(--rb-ink);font-size:14px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere;overflow-x:auto}.note{margin-top:32px;padding:24px;border-radius:24px;background:var(--rb-canvas)}footer{display:flex;justify-content:center;flex-wrap:wrap;gap:24px;padding:40px 24px 0;color:var(--rb-muted);font-size:14px}footer>a{display:inline-flex;align-items:center;min-height:44px}
  @media(max-width:700px){.nav{inset:12px 12px auto;gap:14px;padding-left:16px}.nav>a:not(.brand){font-size:14px}.hero{padding:88px 16px 48px}.hero::before{top:104px;width:calc(100% - 32px);height:144px}h1{min-height:80px;font-size:40px}.hero>p{max-width:34ch;margin-top:24px;line-height:24px}.panel{width:calc(100% - 32px);padding:24px;border-radius:24px}pre,.note{padding:20px;border-radius:16px}main{padding-bottom:64px}}
</style></head><body><nav class="nav" aria-label="Rarebird"><a class="brand" href="/">rarebird</a><a href="/docs">Docs</a><a class="action" href="/app/stocks">Open app <span aria-hidden="true">↗</span></a></nav><main id="main-content">${body}<footer><a href="/keys">Back to API keys</a><a href="/docs/quickstart">Use the free MCP connection</a></footer></main></body></html>`;

const page = (title: string, body: string) => SHELL(title, `<header class="hero"><span class="eyebrow">API keys</span><h1>${escapeHtml(title)}</h1><p>Your integration. The same source evidence.</p></header><section class="panel" aria-label="API key details">${body}</section>`);

function unconfigured(): string {
  return page(
    "GitHub sign-in is not configured",
    `<p>This deployment has no GitHub OAuth app, so self-serve keys are switched off.</p>
     <div class="note"><p>For the operator: create one at
     <a href="https://github.com/settings/developers">github.com/settings/developers</a>,
     set the callback URL to <code>/api/keys/callback</code> on this origin, and set
     <code>GITHUB_CLIENT_ID</code> and <code>GITHUB_CLIENT_SECRET</code>.</p>
     <p>Keys can still be issued by hand: <code>npm run key:issue -- "label"</code>.</p></div>`,
  );
}

function issued(login: string, secret: string): string {
  return page(
    `Signed in as ${login}`,
    `<p>This is your API key. <strong>It is shown once</strong> — only a hash is stored, so it cannot be recovered. Signing in again rotates it and revokes this one.</p>
     <pre>${escapeHtml(secret)}</pre>
     <p>Send it as a header:</p>
     <pre>Authorization: Bearer ${escapeHtml(secret)}</pre>
     <p>Try Rarebird in your agent for seven days, starting with its first metered request. You have up to $6 in trial credit to check the companies and crypto you follow; the key also allows up to 1200 requests a minute. See your deadline and remaining credit at <code>GET /api/keys/trial</code> using this key. When the seven days or credit ends, keyed reads return <code>402</code>. Public news remains free without a key at 120 requests a minute. Signing in again does not restart the trial.</p>
     <div class="note"><p>Next: <a href="/docs/quickstart">the quickstart</a> ·
     <a href="/docs/connect">connecting</a> · <a href="/connect">MCP and tool calling</a></p></div>`,
  );
}
