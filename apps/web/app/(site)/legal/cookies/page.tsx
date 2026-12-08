import { pageMetadata } from "@/lib/seo";
import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";

export const metadata = pageMetadata('/legal/cookies', 'Cookie Notice | Rarebird', 'How Rarebird uses essential sign-in cookies, local preferences and cookieless analytics.');

export default function Cookies() {
  return (
    <PublicPage active="/legal/cookies" className="rb-legal-page">
      <PageHero
        eyebrow="Legal"
        title="Cookie notice"
        description="Rarebird uses essential cookies when you sign in. Public market browsing stays available without an account."
        note={<>Last updated <time dateTime="2026-12-06">6 December 2026</time></>}
      />
      <PageSection aria-label="Cookie notice text">
        <article className="rb-prose">
            <h2>Sign-in cookies</h2>
            <p>Supabase Auth uses essential session cookies to keep you signed in, refresh your session and verify authentication redirects. These cookies are HttpOnly, use Secure on the production HTTPS site, and are not used for advertising. Signing out ends the session in this browser. <a href="/legal/privacy">Read about account information</a>.</p>
            <h2>What we store in your browser</h2>
            <p>
              The interface uses <code>localStorage</code> to remember your dark or light
              appearance, saved assets and the last discovery snapshot you viewed. These
              preferences stay in your browser; they are not sent as advertising identifiers.
              You can remove them by clearing this site’s browser storage. Public evidence
              reads do not require an account.
            </p>

            <h2>Analytics</h2>
            <p>
              We use Vercel Analytics, which is cookieless. It records that a page was viewed and
              from which site a visitor arrived, using a value derived from the request and
              discarded — it does not build a profile, does not follow you to other sites, and sets
              no identifier that could be read back on a later visit. No personal data is stored.
            </p>
            <p>
              Because no cookie or comparable identifier is placed on your device, no consent is
              required for it under the ePrivacy Directive.
            </p>

            <h2>The API</h2>
            <p>
              The API authenticates with a bearer token in an <code>Authorization</code> header, not
              a cookie. Tokens are not written to the browser by this site — a self-served key is
              shown once at <a href="/keys">/keys</a> and is yours to store.
            </p>
            <p>
              Rate limiting identifies anonymous callers by calling address, hashed with a secret
              and never stored in the clear. That is a counter, not a tracker: it is not linked to a
              person and not shared.
            </p>

            <h2>Questions</h2>
            <p>
              Write to <a href="mailto:contact@rarebird.network">contact@rarebird.network</a>. Contact us with questions about authentication cookies or browser storage.
            </p>

          <nav className="rb-page-actions" aria-label="Related legal pages">
            <PageButton href="/legal/terms" variant="text">Terms of service</PageButton>
            <PageButton href="/docs" variant="text">Documentation</PageButton>
          </nav>
        </article>
      </PageSection>
    </PublicPage>
  );
}
