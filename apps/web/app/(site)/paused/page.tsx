import type { Metadata } from "next";
import { PublicPage, PageButton } from "@/components/site/public-page";
import "./paused.css";

export const metadata: Metadata = {
  title: "App paused | Rarebird",
  description: "Rarebird is temporarily paused while we build the next version.",
  robots: { index: false, follow: true },
};

export default function PausedPage() {
  return <PublicPage active="/app" skipTo="paused-title" className="rb-paused">
    <section className="rb-paused-content" aria-labelledby="paused-title">
      <span className="rb-paused-label"><span aria-hidden="true">Ⅱ</span> A moment to rebuild</span>
      <h1 id="paused-title" tabIndex={-1}>Rarebird is paused.</h1>
      <p>We’re building the next version.<br />The app will be back when it’s ready.</p>
      <div className="rb-paused-actions"><PageButton href="/" arrow={false}>Back to Rarebird</PageButton><PageButton href="https://x.com/rarebird___" variant="secondary">Follow updates</PageButton></div>
    </section>
  </PublicPage>;
}
