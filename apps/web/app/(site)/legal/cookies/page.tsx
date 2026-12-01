import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";

export const metadata = {
  title: "Cookie notice",
  description: "Rarebird sets no cookies. This page explains that, and what analytics run.",
};

/**
 * A cookie notice for a site that sets no cookies.
 *
 * Worth stating plainly rather than copying a template: a consent banner on a site
 * with no cookies trains people to dismiss banners, and asks consent for something
 * that is not happening. The true statement is shorter and more useful.
 */
export default function Cookies() {
  return (
    <PublicPage active="/legal/cookies" className="rb-legal-page">
      <PageHero
        eyebrow="Legal"
        title="Cookie notice"
        description="Rarebird sets no cookies. Not for sessions, not for preferences, not for advertising. There is nothing to consent to, so there is no banner."
        note={<>Last updated <time dateTime="2026-12-01">1 December 2026</time></>}
      />
      <PageSection aria-label="Cookie notice text">
        <article className="rb-prose">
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
              Write to <a href="mailto:contact@rarebird.network">contact@rarebird.network</a>. If this ever
              changes — if a cookie is added — this page changes first, and a notice appears before
              the cookie is set.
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
