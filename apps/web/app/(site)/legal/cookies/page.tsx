import { pageMetadata } from "@/lib/seo";
import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";

export const metadata = pageMetadata('/legal/cookies', 'Cookie Notice | Rarebird', 'How Rarebird uses local preferences and cookieless analytics.');

export default function Cookies() {
  return (
    <PublicPage active="/legal/cookies" className="rb-legal-page">
      <PageHero
        eyebrow="Legal"
        title="Cookie notice"
        description="You can browse Rarebird without signing in. Your preferences stay in your browser."
        note={<>Last updated <time dateTime="2026-12-19">19 December 2026</time></>}
      />
      <PageSection aria-label="Cookie notice text">
        <article className="rb-prose">
            <h2>Sign-in cookies</h2>
            <p>Rarebird no longer sets or refreshes sign-in cookies. You can clear any remaining cookies from earlier visits in your browser settings. <a href="/legal/privacy">Read about previous sign-ins</a>.</p>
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

            <h2>Public API and MCP</h2>
            <p>Public market reads require no sign-in cookie or account key.</p>

            <h2>Questions</h2>
            <p>
              Write to <a href="mailto:hello@rarebird.network">hello@rarebird.network</a>. Contact us with questions about authentication cookies or browser storage.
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
