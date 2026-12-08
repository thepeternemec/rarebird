import { pageMetadata } from "@/lib/seo";
import { PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";
export const metadata = pageMetadata('/legal/privacy', 'Privacy Notice | Rarebird', 'How Rarebird uses account information, essential sign-in cookies and service providers, including retention and your privacy rights.');
export default function Privacy() {
  return <PublicPage active="/legal/privacy" className="rb-legal-page">
    <PageHero eyebrow="Legal" title="Privacy notice" description="How account information is used when you sign in to Rarebird." note={<>Last updated <time dateTime="2026-12-06">6 December 2026</time></>} />
    <PageSection aria-label="Privacy notice text"><article className="rb-prose">
      <h2>Who operates Rarebird</h2><p>Rarebird is operated by Tephra d.o.o., Slovenia. For privacy questions or requests concerning your account, contact <a href="mailto:contact@rarebird.network">contact@rarebird.network</a>.</p>
      <h2>Signing in</h2><p>When available, Google, Apple and X sign-in is handled by Supabase Auth. Your chosen provider shares an identity and the profile information you authorize with Supabase. Rarebird’s application stores your Supabase user ID, a separate Rarebird account ID and your email if shared. Your password stays with your provider. Provider privacy policies also apply to their sign-in pages.</p>
      <h2>Why account information is stored</h2><p>We use this information to authenticate you, keep your account consistent between visits, and associate API keys, trial credit and usage with your account. Only a hash of each API key is stored; the key itself is shown once when created. Payments are not enabled in this integration.</p>
      <h2>Essential cookies and browser preferences</h2><p>Signing in uses essential session cookies to keep you signed in and to complete secure authentication redirects. These cookies are not advertising identifiers. Signing out ends the session in this browser. Public market browsing does not require sign-in. Appearance and saved asset preferences use browser storage. See the <a href="/legal/cookies">cookie notice</a>.</p>
      <h2>Service providers and retention</h2><p>Vercel hosts the application; Supabase hosts authentication and the database. Market evidence and ordinary request history expire after seven days. Account identities, API key hashes, balances and the first trial-use marker remain as account state, separately from market history. Contact us to request access, correction or deletion of your account information. Some records may need to be retained to resolve account or billing issues.</p>
      <h2>Analytics</h2><p>The site uses Vercel’s cookieless analytics. Authentication pages use a no-referrer policy, and Rarebird does not intentionally send passwords, OAuth codes, session tokens or API keys to analytics.</p>
      <nav className="rb-page-actions" aria-label="Related legal pages"><PageButton href="/legal/cookies" variant="text">Cookie notice</PageButton><PageButton href="/legal/terms" variant="text">Terms</PageButton></nav>
    </article></PageSection>
  </PublicPage>;
}
