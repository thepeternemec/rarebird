import { pageMetadata } from "@/lib/seo";
import { ArrowRight, BookOpenCheck, Clock3, Newspaper, Star } from "lucide-react";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import { PageButton } from "@/components/site/public-page";

export const metadata = pageMetadata("/docs", "How to Use Rarebird | Prediction Market Signals",
  "Read your first Rarebird signal. Check the original story, compare the market reaction and review what counts toward the outcome.");

export default function DocsOverview() {
  return <DocsArticle overview
    eyebrow="Quick guide"
    title="How Rarebird works"
    description="Follow a breaking story from the first report to the market that could react."
    actions={<PageButton href="/app">Explore signals</PageButton>}
  >
    <DocsSection id="choose-your-path" title="Read your first signal">
      <ol className="docs-steps">
        <li>
          <Newspaper aria-hidden="true" />
          <div>
            <h3>Open the story</h3>
            <p>Tap a headline in <a href="/app">Discover</a>. Check the publisher and time, then open the source to see what changed.</p>
          </div>
        </li>
        <li id="market-attention">
          <Clock3 aria-hidden="true" />
          <div>
            <h3>Compare the timing</h3>
            <p>Did the odds move before or after the report? Check the time on each reading. Missing odds leave the reaction unknown.</p>
          </div>
        </li>
        <li id="what-to-expect">
          <BookOpenCheck aria-hidden="true" />
          <div>
            <h3>Read the market rules</h3>
            <p>Will a token trade by Friday? An exchange could announce the listing today and open trading on Saturday. Check which event counts.</p>
          </div>
        </li>
      </ol>
      <a className="docs-next" href="/docs/intelligence">What do the signal labels mean? <ArrowRight size={16} aria-hidden="true" /></a>
    </DocsSection>
    <aside className="docs-watch-tip">
      <Star aria-hidden="true" />
      <p><strong>Follow a story.</strong> Tap the star on a signal to save it to your watchlist in this browser.</p>
    </aside>
    <div className="docs-builder-links" id="connection">
      <h3>For developers</h3>
      <a href="/docs/quickstart">Connect an agent</a>
      <a href="/docs/try" id="questions-to-ask">Example questions</a>
      <a href="/docs/connect#first-rest-requests">API reference</a>
    </div>
  </DocsArticle>;
}
