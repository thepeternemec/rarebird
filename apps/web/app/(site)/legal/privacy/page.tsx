import { pageMetadata } from "@/lib/seo";
import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";
export const metadata = pageMetadata('/legal/privacy', 'Privacy Notice | Rarebird', 'How Rarebird uses account information, essential sign-in cookies and service providers, including retention and your privacy rights.');
export default function Privacy() {
  return <PublicPage active="/legal/privacy" className="rb-legal-page">
    <PageHero eyebrow="Legal" title="Privacy notice" description="How Rarebird handles public browsing, saved evidence and optional account integrations." note={<>Last updated <time dateTime="2026-12-12">12 December 2026</time></>} />
    <PageSection aria-label="Privacy notice text"><article className="rb-prose">
      <h2>Who operates Rarebird</h2><p>Rarebird is operated by Tephra d.o.o., Slovenia. For privacy questions or requests concerning your account, contact <a href="mailto:hello@rarebird.network">hello@rarebird.network</a>.</p>
      <h2>Signing in</h2><p>Sign-in is currently disabled. Optional Google, Apple and X adapters are retained for future use with Supabase Auth. When enabled, your chosen provider shares an identity and the profile information you authorize with Supabase. Supabase may retain identities authorized in an earlier sign-in. The current market runtime does not provision application profiles or account ledgers. Your password stays with your provider. Provider privacy policies also apply to their sign-in pages.</p>
      <h2>Why account information is stored</h2><p>Public browsing and agent reads do not require an account. New API keys, account-credit ledgers and payments are disabled. Optional authentication is separate from market collection.</p>
      <h2>Essential cookies and browser preferences</h2><p>Signing in uses essential session cookies to keep you signed in and to complete secure authentication redirects. These cookies are not advertising identifiers. Signing out ends the session in this browser. Public market browsing does not require sign-in. Appearance and saved asset preferences use browser storage. See the <a href="/legal/cookies">cookie notice</a>.</p>
      <h2>Service providers and retention</h2><p>Vercel hosts the application and private Blob snapshots. Market evidence is served within a rolling twelve-hour window; reads enforce expiry even if collection stops. Replaced snapshots are removed after publication, with native Blob expiry as a one-day-or-longer physical cleanup fallback. Small spend receipts are retained across two UTC days to prevent duplicate paid requests. Hosting logs and any previously authorized Supabase authentication records are separate from market evidence. Contact us to request access, correction or deletion of your account information. Some records may need to be retained to resolve account or billing issues.</p>
      <h2>Analytics</h2><p>The site uses Vercel’s cookieless analytics. Authentication pages use a no-referrer policy, and Rarebird does not intentionally send passwords, OAuth codes, session tokens or API keys to analytics.</p>
      <nav className="rb-page-actions" aria-label="Related legal pages"><PageButton href="/legal/cookies" variant="text">Cookie notice</PageButton><PageButton href="/legal/terms" variant="text">Terms</PageButton></nav>
    </article></PageSection>
  </PublicPage>;
}
