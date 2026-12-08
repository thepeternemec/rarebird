import { pageMetadata } from "@/lib/seo";
import { FAQ, ROADMAP } from "@/components/site/content";
import {
  CardTray,
  FeatureCard,
  PageButton,
  PageFAQ,
  PageHero,
  PageSection,
  PublicPage,
  SectionHeading,
} from "@/components/site/public-page";

export const metadata = pageMetadata('/faq', 'Stock, Crypto & AI Agent FAQ | Rarebird', 'Answers about Rarebird’s stock and crypto news, market coverage, MCP connection, source evidence, access and limitations.');

export default function Page() {
  return <PublicPage active="/faq" className="rb-faq-page">
    <PageHero
      eyebrow="FAQ & status"
      title={<>Ask naturally.<br /><span>Get the news.</span></>}
      description="Ask your AI assistant what is happening with a company. Rarebird brings the latest available headlines and sources into the answer."
      actions={<>
        <PageButton href="/docs/quickstart">Set up your assistant</PageButton>
        <PageButton href="/app/research#news" variant="secondary">Explore news first</PageButton>
      </>}
    />

    <PageSection id="faq" className="rb-faq-layout" aria-labelledby="faq-title">
      <SectionHeading
        eyebrow="FAQ"
        id="faq-title"
        title={<>Your questions,<br />answered.</>}
        description={<>
          From your first question to your next integration.<br /><br />
          Can’t find the answer?<br />
          <PageButton variant="text" href="mailto:contact@rarebird.network">contact@rarebird.network</PageButton><br />
          <PageButton variant="text" href="#status">See what’s available</PageButton>
        </>}
      />
      <PageFAQ items={FAQ.map(item => ({ question: item.q, answer: <p>{item.a}</p> }))} />
    </PageSection>

    <PageSection id="status" aria-labelledby="faq-status-title">
      <SectionHeading
        eyebrow="Status"
        id="faq-status-title"
        title={<>Built today.<br />Coming next.</>}
        description="Company and crypto news for connected assistants today. More coverage and easier integrations are on the way."
        align="center"
      />
      <CardTray columns={4}>
        {ROADMAP.map((item, index) => <FeatureCard key={item.when} eyebrow={String(index + 1).padStart(2, "0")} title={item.when} description={item.what} />)}
      </CardTray>
    </PageSection>
  </PublicPage>;
}
