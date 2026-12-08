import { pageMetadata } from "@/lib/seo";
import fs from "node:fs/promises";
import path from "node:path";
import CopyButton from "@/components/site/copy-button";
import {
  CardTray,
  FeatureCard,
  InsetPanel,
  PageButton,
  PageHero,
  PageSection,
  PublicPage,
  SectionHeading,
  TerminalPanel,
} from "@/components/site/public-page";

export const metadata = pageMetadata('/llms', 'Rarebird Agent Guide & llms.txt', 'Read Rarebird’s machine-readable integration guide: five MCP and REST capabilities for stock and crypto evidence, exact asset identity and coverage.');

/** Render the same build-time file that agents receive at the plain-text URL. */
export default async function Llms() {
  const file = path.join(process.cwd(), "public", "llms.txt");
  const body = await fs.readFile(file, "utf8");

  return <PublicPage active="/llms" className="rb-llms-page">
    <PageHero
      eyebrow="For machines, readable by people"
      title="llms.txt"
      description="One page an agent can fetch to learn what this service is, how the loop works, and what it must not claim. The plain-text URL and the document below contain the same file."
      actions={<>
        <PageButton href="/llms.txt">Open plain text</PageButton>
        <PageButton href="/for-agents" variant="secondary">Connect an agent</PageButton>
      </>}
      note={<>Served as plain text at <a href="/llms.txt">/llms.txt</a>. No separate copy to keep in sync.</>}
    />

    <PageSection aria-labelledby="llms-document-title">
      <SectionHeading eyebrow="The document" id="llms-document-title" title={<>The service.<br />In its own words.</>} description="Fetch it, read it or copy it into your integration context. This is the text actually served to agents." />
      <InsetPanel>
        <TerminalPanel title="llms.txt · the published file" action={<CopyButton text={body} label="llms.txt" />}>
          <pre tabIndex={0} data-lenis-prevent aria-label="Contents of llms.txt" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><code>{body}</code></pre>
        </TerminalPanel>
      </InsetPanel>
    </PageSection>

    <PageSection aria-labelledby="llms-resources-title">
      <SectionHeading eyebrow="Also available" id="llms-resources-title" title="More ways to get oriented." />
      <CardTray columns={3}>
        <FeatureCard eyebrow="Instructions" title="The agent guide." description="Step-by-step agent instructions in skill.md." href="/skill.md" action="Read skill.md" />
        <FeatureCard eyebrow="Public access" title="The registration question." description="There is nothing to register for the public connection. Read auth.md for the access details." href="/auth.md" action="Read auth.md" />
        <FeatureCard eyebrow="JSON Schema" title="Tool definitions." description="The published tool definitions, ready for an integration that needs structured schemas." href="/api/v2/tools" action="Open tool schemas" />
      </CardTray>
    </PageSection>
  </PublicPage>;
}
