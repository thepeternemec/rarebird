import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/site/public-page";
import ShareDiscovery from "@/components/site/share-discovery";
import { assetSharePath, safeEvidenceUrl } from "@/lib/discovery-sharing";
import { getSharedDiscovery } from "@/lib/shared-discovery-server";
import { SITE_ORIGIN } from "@/lib/seo";
import "./shared-discovery.css";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const time = (value: string) => new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params, shared = await getSharedDiscovery(id);
  if (!shared) return { title: "Discovery unavailable | Rarebird", robots: { index: false, follow: true } };
  const row = shared.assessment, title = `${row.ticker} discovery | Rarebird`, url = `${SITE_ORIGIN}/discoveries/${id}`;
  const description = `Saved assessment · ${time(row.evaluated_at)}. ${row.what_changed}`.slice(0, 300);
  const images = [{ url: `${url}/image`, width: 1200, height: 630, alt: `${row.ticker} saved Rarebird discovery` }];
  return { title, description, robots: { index: false, follow: true }, alternates: { canonical: url },
    openGraph: { type: "article", title, description, url, images, publishedTime: row.evaluated_at },
    twitter: { card: "summary_large_image", title, description, images: images.map(image => image.url) } };
}
export default async function DiscoveryPage({ params }: Props) {
  const { id } = await params, shared = await getSharedDiscovery(id);
  if (!shared) notFound();
  const row = shared.assessment, expired = Date.parse(row.expires_at) <= Date.now();
  const reports = row.emerging?.context.report ? [row.emerging.context.report, ...row.news.filter(n => n.report_id !== row.emerging!.context.report.report_id)] : row.news;
  return <PublicPage active="" className="rb-discovery-page">
    <article className="rb-discovery">
      <nav aria-label="Discovery"><a href={assetSharePath(row)}>← {row.ticker} price & news</a><span>Shared intelligence</span></nav>
      <header><div className="rb-discovery-identity"><span>{row.ticker}</span><p>{row.label}<small>{row.asset === "crypto" ? "Crypto" : "Stock"} · TypeSafe AI assessment</small></p></div><ShareDiscovery asset={row} assessment={row} sharedUrl={`${SITE_ORIGIN}/discoveries/${id}`} /></header>
      <p className="rb-discovery-status">{expired ? "Assessment expired · saved for discussion" : "Saved assessment · check the current view before acting"}</p>
      <h1>{row.what_changed}</h1>
      <p className="rb-discovery-clock">Assessed <time dateTime={row.evaluated_at}>{time(row.evaluated_at)}</time> · Original expiry <time dateTime={row.expires_at}>{time(row.expires_at)}</time></p>
      <section><h2>Why it matters now</h2><p>{row.why_now}</p>{row.emerging && !row.why_now.includes(row.emerging.significance) && <p>{row.emerging.significance}</p>}</section>
      <section><h2>What could change the assessment</h2><p>{row.invalidation}</p></section>
      <div className="rb-discovery-context"><span>Context, not a forecast</span><p>{row.market ? `${row.market.return_percent === null ? "Return unavailable" : `${row.market.return_percent > 0 ? "+" : ""}${row.market.return_percent.toFixed(2)}% observed return`} · ${time(row.market.window_start)}–${time(row.market.window_end)}. ${row.market.scope}` : "No valid market measurement was included. A lack of observed response does not establish an early opportunity."}</p><p>Reporting coverage: {row.news_coverage}</p>{row.emerging && <p>Market response: {row.emerging.market_response.replaceAll("_", " ")}. {row.emerging.response_scope}</p>}</div>
      <details className="rb-discovery-evidence"><summary>Supporting evidence & assessment details <span>{reports.length} report{reports.length === 1 ? "" : "s"}</span></summary>
        <ol>{reports.map(report => <li key={report.report_id}>{safeEvidenceUrl(report.url) ? <a href={safeEvidenceUrl(report.url)} target="_blank" rel="noopener noreferrer">{report.title} ↗</a> : <strong>{report.title}</strong>}<p>{report.source} · <time dateTime={report.published_at}>{time(report.published_at)}</time></p></li>)}</ol>
        {row.market && <p>Market source: {safeEvidenceUrl(row.market.source_url) ? <a href={safeEvidenceUrl(row.market.source_url)} target="_blank" rel="noopener noreferrer">{row.market.source}</a> : row.market.source}. Observed {time(row.market.observed_at)}.</p>}
        <p>Attention {row.attention_score.toFixed(1)}/100 · heuristic investigation priority, not a probability.</p>
        <p>Model: {row.jev.model} · Assessment: {row.id} · Evidence hash: {row.input_hash} · Request hash: {row.jev.request_hash}</p>
        <p>Original Jev judgments: {Object.entries(row.jev.scores).map(([key, value]) => `${key.replaceAll("_", " ")}: ${value === null ? "unknown" : value}`).join(" · ")}</p>
        {Array.from(new Set([...row.limitations, ...(row.emerging?.limitations ?? [])])).map(text => <p key={text}>{text}</p>)}
      </details>
      <footer><div><h2>Build on the finding.</h2><p>Share your perspective, challenge the evidence, or check what changed.</p></div><a href={assetSharePath(row)}>Open current {row.ticker} view ↗</a></footer>
      <p className="rb-discovery-retention">This saved finding is available until {time(shared.retained_until)}. Shared pages preserve the original assessment and do not update with the live feed.</p>
    </article>
  </PublicPage>;
}
