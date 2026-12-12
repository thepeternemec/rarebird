import { pageMetadata } from "@/lib/seo";
import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";

export const metadata = pageMetadata('/legal/terms', 'Terms of Service | Rarebird', 'Read the terms for Rarebird’s market workspace, financial news evidence, MCP and REST API, including access rules and service limitations.');

export default function Terms() {
  return (
    <PublicPage active="/legal/terms" className="rb-legal-page">
      <PageHero
        eyebrow="Legal"
        title="Terms of service"
        description="What you agree to by using Rarebird, and what we agree to. Short, because the service is small and most of it is public."
        note={<>Last updated <time dateTime="2026-12-12">12 December 2026</time></>}
      />
      <PageSection aria-label="Terms of service text">
        <article className="rb-prose">
            <h2>1. Who operates this</h2>
            <p>
              Rarebird is operated by founder Peter Nemec through <strong>Tephra d.o.o.</strong>,
              a company registered in the court register of the Republic of Slovenia
              (&ldquo;Rarebird&rdquo;, &ldquo;we&rdquo;). You can reach us at{" "}
              <a href="mailto:hello@rarebird.network">hello@rarebird.network</a>.
            </p>

            <h2>2. What the service is</h2>
            <p>
              A market workspace and read-only agent interface joining identified stock and crypto measurements with relevant reporting, structured judgments and source links. Five capabilities are available over HTTP and MCP.
            </p>
            <p>
              Reporting comes from Google News RSS and selected publishers; prices come from market-data providers. Collection runs on a ten-minute schedule with a twelve-hour evidence serving window. Coverage
              varies by asset and is not guaranteed for any particular one.
            </p>

            <h2>3. What the service is not</h2>
            <ul>
              <li>
                <strong>It is not a source of article text.</strong> An item carries a headline, the
                publisher&rsquo;s name, a publication time and a link. There is no article body at
                any price, and no licence to one is granted here.
              </li>
              <li>
                <strong>Coverage is bounded.</strong> The service prioritizes selected market and news evidence; it does not observe every report or market.
              </li>
              <li>
                <strong>It is not advice.</strong> Nothing here is investment, legal or trading
                advice, and headlines are not a recommendation about any asset.
              </li>
            </ul>

            <h2>4. Public early access</h2>
            <p>The app and five public MCP/API capabilities are available without an account or API key during early access. Use reasonable request rates and check each response’s freshness and coverage.</p>
            <h2>5. Planned paid access</h2>
            <p>Billing, API-key issuance and metered trial credits are not enabled. Rates shown on the <a href="/pricing">pricing page</a> are proposed rates, not active charges. No payment is started by a public lookup.</p>

            <h2>6. Publisher rights</h2>
            <p>
              Headlines and the articles they lead to belong to their publishers. We link to them; we
              do not license them and cannot grant you rights in them. If you display a headline,
              name the publisher and link to the article as returned. Whether your own use — including
              processing by an AI system — is permitted is a question for you and, where the law is
              unsettled, for a lawyer.
            </p>

            <h2>7. Acceptable use</h2>
            <p>You may build products on this service. You may not:</p>
            <ul>
              <li>redistribute the API responses as a dataset, feed or bulk export;</li>
              <li>
                offer a service that substantially reproduces this one — a competing news API or
                media-monitoring platform built on reselling our output;
              </li>
              <li>republish article text or images, which we do not supply and cannot license;</li>
              <li>
                evade the rate limits, or mint keys to do so — including automated self-serve
                sign-ups;
              </li>
              <li>use the service to break the law, or to build something that does.</li>
            </ul>

            <h2>8. Availability</h2>
            <p>
              The service is provided as it is. It is refreshed on a ten-minute schedule and we
              aim to keep it available, but no uptime commitment is made and none should be assumed.
              Each topic reports its own <code>freshness</code>; a check can fail, and the field says
              so rather than pretending otherwise.
            </p>

            <h2>9. Changes, suspension and ending</h2>
            <p>
              We may change, suspend or withdraw any part of the service. Material changes to these
              terms will be reflected in the date at the top of this page. You may stop using the
              service at any time; we may suspend access that breaches section 7.
            </p>
            <p>
              Sections 6, 10 and 11 survive the end of your use.
            </p>

            <h2>10. Liability</h2>
            <p>
              To the extent the law allows, we are not liable for indirect or consequential loss, or
              for lost profit, revenue, data or opportunity, arising from your use of the service.
              Our total liability is limited to the greater of the amount you paid us in the twelve
              months before the claim, or $100. Nothing here excludes liability that cannot lawfully
              be excluded.
            </p>

            <h2>11. Governing law</h2>
            <p>
              These terms are governed by the laws of the <strong>Republic of Slovenia</strong>, and
              the courts of <strong>Ljubljana, Slovenia</strong> have exclusive jurisdiction, without
              affecting any right you have under mandatory consumer law where you live.
            </p>

            <h2>12. Contact</h2>
            <p>
              Questions about these terms, or a deal that needs a different one:{" "}
              <a href="mailto:hello@rarebird.network">hello@rarebird.network</a>.
            </p>

          <nav className="rb-page-actions" aria-label="Related legal pages">
            <PageButton href="/legal/cookies" variant="text">Cookie notice</PageButton>
            <PageButton href="/pricing" variant="text">Pricing</PageButton>
          </nav>
        </article>
      </PageSection>
    </PublicPage>
  );
}
