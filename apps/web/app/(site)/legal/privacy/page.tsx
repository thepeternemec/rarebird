import { pageMetadata } from "@/lib/seo";
import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";
export const metadata = pageMetadata('/legal/privacy', 'Privacy Notice | Rarebird', 'How Rarebird uses previous account information, browser preferences and service providers, including retention and your privacy rights.');
export default function Privacy() {
  return <PublicPage active="/legal/privacy" className="rb-legal-page">
    <PageHero eyebrow="Legal" title="Privacy notice" description="How Rarebird handles public browsing, saved evidence and previous account information." note={<>Last updated <time dateTime="2026-12-19">19 December 2026</time></>} />
    <PageSection aria-label="Privacy notice text"><article className="rb-prose">
      <h2>Who operates Rarebird</h2><p>Rarebird is operated by Tephra d.o.o., Slovenia. For privacy questions or requests concerning your account, contact <a href="mailto:hello@rarebird.network">hello@rarebird.network</a>.</p>
      <h2>Previous sign-ins</h2><p>Rarebird no longer connects to Supabase Auth. Disconnecting the service did not erase records from earlier sign-ins. You can contact us about those records at the address above.</p>
      <h2>Public access</h2><p>You can browse markets and use the public API and MCP without an account. New API keys, account-credit ledgers and payments are disabled.</p>
      <h2>Browser preferences</h2><p>Rarebird stores appearance and saved asset preferences in your browser. See the <a href="/legal/cookies">cookie notice</a>.</p>
      <h2>Service providers and retention</h2><p>Vercel hosts the application and private Blob snapshots. Market evidence is served within a rolling twelve-hour window; reads enforce expiry even if collection stops. Replaced snapshots are removed after publication, with native Blob expiry as a one-day-or-longer physical cleanup fallback. Small spend receipts are retained across two UTC days to prevent duplicate paid requests. Hosting logs and any previously authorized Supabase authentication records are separate from market evidence. Contact us to request access, correction or deletion of your account information. Some records may need to be retained to resolve account or billing issues.</p>
      <h2>Analytics</h2><p>The site uses Vercel’s cookieless analytics. Rarebird does not intentionally send passwords, OAuth codes, session tokens or API keys to analytics.</p>
      <nav className="rb-page-actions" aria-label="Related legal pages"><PageButton href="/legal/cookies" variant="text">Cookie notice</PageButton><PageButton href="/legal/terms" variant="text">Terms</PageButton></nav>
    </article></PageSection>
  </PublicPage>;
}
