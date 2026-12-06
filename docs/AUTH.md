# Supabase social sign-in

Rarebird implements Google, Apple and X (OAuth 2.0) sign-in with Supabase Auth.
The app flow is implemented; production providers still need their own developer
apps and credentials. Disabled providers are shown as “Soon” and cannot be used.
The sign-in page reads Supabase's public `/auth/v1/settings`, so each button
becomes available when that provider is enabled. No app redeploy is required.

## Production setup

Production Supabase project: `bvrjqqgdinkanizclcmf` (`supabase-violet-globe`).

Two distinct callback URLs are needed:

| Setting | Exact value |
| --- | --- |
| Supabase Auth Site URL | `https://www.rarebird.network` |
| Supabase Auth allowed Redirect URL | `https://www.rarebird.network/auth/callback` |
| Callback registered in Google, Apple and X | `https://bvrjqqgdinkanizclcmf.supabase.co/auth/v1/callback` |
| Website/home URL | `https://www.rarebird.network` |
| Privacy URL | `https://www.rarebird.network/legal/privacy` |
| Terms URL | `https://www.rarebird.network/legal/terms` |

Do not put Rarebird's `/auth/callback` in the provider console. The provider
returns to Supabase first; Supabase returns a one-time PKCE code to Rarebird.
The callback has no query until Supabase supplies its code; the return path is
kept in a short-lived HttpOnly cookie and strictly allowlisted. Do not add broad production
wildcards or arbitrary preview domains. Leave nonce checks enabled and anonymous
sign-in/manual identity linking disabled.

### Google

1. In Google Cloud, create/select a project and configure Google Auth Platform
   branding and audience. Set the app name to Rarebird and your support email.
2. Add the website, privacy and terms links above; verify the authorized domain
   as required by Google. Choose External for public users.
3. Create an OAuth client of type **Web application**. Add the Supabase callback
   above as an authorized redirect URI. Use the standard `openid`, `email` and
   `profile` scopes; Rarebird does not request Gmail or Drive access.
4. Copy the client ID and secret directly into Supabase → Authentication →
   Sign In / Providers → Google, then enable and save.
5. While the consent app is in Testing, add explicit test users. Complete Google's
   publication/verification requirements before treating it as public login.

[Official Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

### Apple

1. Use your Apple Developer account to enable Sign in with Apple on an App ID.
2. Create and configure a **Services ID** for the web app, associated with that
   App ID. Use the Supabase project domain
   `bvrjqqgdinkanizclcmf.supabase.co` and the Supabase callback above.
3. Create a Sign in with Apple signing key. Keep its `.p8` file private. Use your
   Team ID, Key ID and Services ID to generate the Apple client-secret JWT.
4. Put the **Services ID first** in Supabase Apple's Client IDs, then enter the
   generated secret, enable and save. No Apple signing key belongs in this repo.
5. Apple's web OAuth secret must be replaced before its expiry (at most six
   months). Keep the signing key available for future rotations.

[Official Apple setup and secret generator](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple).
Provider membership, verification or charges are controlled by Apple; this app
change does not enroll or purchase anything.

### X

1. In the X Developer Portal create/select a project and app, then configure
   **User authentication settings**, **OAuth 2.0**, **Web App**.
2. Add the Supabase callback, website, privacy and terms URLs above. Enable the
   provider's email request as required by Supabase. Request sign-in scopes only;
   Rarebird does not post, follow accounts or read private messages.
3. Enter the OAuth 2.0 **Client ID / Client Secret** directly in Supabase's
   **X / Twitter (OAuth 2.0)** provider; enable and save. These are different from
   the legacy OAuth 1.0 API key/secret. The app uses provider `x`, not `twitter`.
4. Complete any access or app-review requirements imposed by X.

[Official X setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-twitter).

Never send provider secrets through chat, commit them, or place them in
`NEXT_PUBLIC_` variables. Enter credentials yourself in the provider/Supabase
consoles. No custom SMTP is needed for these social OAuth flows.

## Runtime and local development

The server uses `SUPABASE_URL` (fallback `NEXT_PUBLIC_SUPABASE_URL`) and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (legacy anon-key fallback supported).
It never uses service-role/secret credentials for user sign-in. Existing Vercel
Marketplace variables are sufficient. `RAREBIRD_AUTH_ORIGIN` defaults to the
production site. For local OAuth, set it to `http://localhost:3000` and allow only
that exact `/auth/callback` in your development Supabase project. Use localhost
consistently: 127.0.0.1 and localhost do not share cookies. Preview OAuth is not
automatically authorized; a redirect origin and provider allowlist must both
match the exact preview host before testing real OAuth there.

`npm run db:setup` and production pre-promotion migrations add nullable unique
`accounts.supabase_user_id` and `accounts.stripe_customer_id`. Plain PostgreSQL
remains supported; no dependency on Supabase's `auth` schema in portable DDL.
Browser roles cannot access account, key or billing tables directly.

## Security and account behavior

- Fresh `@supabase/ssr` clients per request; server-only HttpOnly session cookies,
  Secure in production and SameSite=Lax. No browser auth client or localStorage
  session tokens. Supabase handles the provider's state/nonce and OAuth callback;
  Rarebird exchanges its PKCE code only on the configured origin.
- Middleware refreshes JWTs on auth/account routes only. All such responses are
  private/no-store, including redirects and errors. Public market routes are not
  made dynamic by auth. Snapshot fetches retain `credentials: omit`.
- Account reads and every key mutation verify `auth.getUser()` with Supabase.
  A cached cookie/session payload, a supplied account ID or user metadata never
  authorizes access. Failed verification cannot issue a key or load account data.
- Supabase user UUID maps to one stable Rarebird account. The application never
  merges legacy GitHub accounts by matching email. Supabase may link verified
  provider identities according to its own policy; Apple's private relay email
  or different provider emails can yield separate accounts. Explicit account
  linking/recovery is not part of this release.
- API keys are created only after an explicit account action. Replacing a key
  revokes the previous key in the same serialized transaction. Only its hash is
  stored, and the secret is shown once in a private response. Sign-in itself does
  not rotate keys, refill credits or reset the trial.
- Signing out terminates the current browser session. Existing API keys are
  independent bearer credentials and remain active until explicitly replaced.
- No Stripe checkout, subscription, webhook, paid access or payment is enabled.
  A future server-verified Stripe customer maps to `accounts.account_id`; never
  derive paid status from browser input or Supabase user_metadata. Trial-start
  markers, balances and payment/account state are excluded from history cleanup.

## Verification

Run `npm run build`, `npm test` and the local Playwright auth suite. The dedicated
PostgreSQL CI job runs identity/idempotency/key-rotation and retention fixtures.
Automated mocks verify success, rejection, CSRF/origin boundaries, no-store
headers and safe redirects without sending user credentials to a provider.

Before enabling public login, use each configured provider in a real browser:
complete consent → `/account`, reload, sign out, verify `/account` redirects,
then sign in again and check the same account/key/trial remain. Test cancellation,
expired/replayed callback codes, and two independent browser sessions. Verify no
session/profile/code appears in shared feed responses or analytics. This real
provider validation cannot pass before OAuth apps are created and enabled.
