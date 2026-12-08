import { pageMetadata } from "@/lib/seo";
import { KeyRound, RotateCcw, ShieldCheck, Timer } from "lucide-react";
import { GitHubIcon } from "@/components/site/interface-icons";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, WorkflowRibbon } from "@/components/site/public-page";

export const metadata = pageMetadata('/keys', 'Optional REST API Keys & Trial | Rarebird', 'Evaluate Rarebird’s metered REST API with an optional account key and a seven-day trial. Public MCP and evidence reads need no API key.');

export default function Keys() {
  return <PublicPage active="/keys" className="rb-keys-page">
    <PageHero eyebrow="Optional REST evaluation" title={<>Seven days.<br /><span>Your own workflow.</span></>}
      description="Try company and crypto lookups in your own REST workflow. Your seven-day trial starts with the first metered request, with up to $6 in usage credit."
      actions={<><PageButton href="/account">Manage account access</PageButton><PageButton href="/api/keys/authorize" variant="secondary"><GitHubIcon size={16} />Legacy GitHub access</PageButton><PageButton href="/docs/quickstart" variant="secondary">Use the free connection</PageButton></>}
      note={<>Google, Apple and X accounts are being connected. Existing GitHub access remains available. GitHub scope: <code>read:user</code>. No repository access.</>} />

    <PageSection className="rb-keys-process" aria-label="How the REST trial begins">
      <WorkflowRibbon label="Start a Rarebird REST evaluation" steps={[
        { title: "Sign in", detail: "Link the key and trial to your Rarebird account.", icon: <GitHubIcon size={24} /> },
        { title: "Save your key", detail: "Copy it once. Only its SHA-256 hash is stored.", icon: <KeyRound size={24} /> },
        { title: "Make a request", detail: "The first metered REST call starts your seven days.", icon: <Timer size={24} /> },
      ]} />
    </PageSection>

    <PageSection aria-labelledby="key-details-title">
      <SectionHeading id="key-details-title" eyebrow="How it works" title={<>A trial you can<br /><span>see and control.</span></>} />
      <CardTray columns={4}>
        <FeatureCard eyebrow="01 / Your trial" icon={<Timer size={28} />} title="Keep track.">
          <p>Ask your agent about a company, then check for new headlines as part of its workflow. See the exact trial deadline and remaining credit at <code>GET /api/keys/trial</code>.</p>
        </FeatureCard>
        <FeatureCard eyebrow="02 / Shown once" icon={<RotateCcw size={28} />} title="Rotate, not recover.">
          <p>Only a SHA-256 hash is stored, so the key cannot be recovered or shown again. Replace it from your account when needed — the old key is revoked, and your trial date stays the same. Legacy GitHub access rotates its key on sign-in.</p>
        </FeatureCard>
        <FeatureCard eyebrow="03 / Why GitHub" icon={<GitHubIcon size={28} />} title="Your account. Your key.">
          <p>GitHub sign-in links the key and trial to your account. You can rotate a lost key without resetting the seven-day clock. Rarebird asks for <code>read:user</code> and no repository access.</p>
        </FeatureCard>
        <FeatureCard eyebrow="04 / What we store" icon={<ShieldCheck size={28} />} title="Know what’s kept.">
          <p>We store your GitHub ID, login, key hash and any public profile details GitHub returns, such as a name or email. We do not request access to your repositories.</p>
        </FeatureCard>
      </CardTray>
      <p className="rb-page-section-note">Just connecting an assistant over MCP? <a href="/docs/quickstart">Start without a key</a>. The key is optional for metered REST use and allows up to 1,200 requests a minute. When time or credit runs out, public news still works without a key.</p>
    </PageSection>
  </PublicPage>;
}
