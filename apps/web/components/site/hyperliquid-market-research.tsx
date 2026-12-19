"use client";

import { ArrowUpRight, Clock3, ShieldCheck } from "lucide-react";
import type { HyperliquidWorkspaceContract } from "@rarebird/api";
import type { PredictionEvidence } from "@/lib/prediction-evidence";
import { safeHttpUrl } from "@/lib/market-workspace";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { hyperliquidGuidance } from "@/lib/investor-guidance";
import ContractDepth, { ContractLink } from "./contract-depth";
import CryptoMark from "./crypto-mark";
import PredictionEngineCard from "./prediction-engine";

const finite = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);
const fixed = (value: number | null | undefined, digits = 2) => finite(value) ? value.toFixed(digits) : "—";
const signed = (value: number | null | undefined, digits = 2) => !finite(value) ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
const usd = (value: number | null | undefined) => finite(value)
  ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 }).format(value) : "—";
const amount = (value: number | null | undefined) => finite(value)
  ? new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(value) : "—";
const cents = (value: number | null | undefined) => finite(value) ? `${Number(value.toFixed(6))}¢` : "—";
const utcTime = (value: string | null | undefined) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }) + " UTC"
  : "Not recorded";
const short = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;
const duration = (seconds: number | null | undefined) => {
  if (!finite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const minutes = seconds / 60;
  return `${minutes === Math.round(minutes) ? minutes : minutes.toFixed(1)} min`;
};

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="tw-stat"><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>;
}
function Meta({ label, value, code = false }: { label: string; value: string; code?: boolean }) {
  return <div><dt>{label}</dt><dd className={code ? "tw-code" : undefined}>{value}</dd></div>;
}

export default function HyperliquidMarketResearch({ contract, evidence, feedState }: {
  contract: HyperliquidWorkspaceContract; evidence: PredictionEvidence[]; feedState: string;
}) {
  const quote = contract.quote, underlying = contract.underlying, signals = contract.signals;
  const odds = signals.odds_moved, move = signals.underlying_move;
  const lead = evidence[0], leadUrl = safeHttpUrl(lead?.url);
  const thin = quote?.thin_book, estimate = quote?.fill_estimate;
  const ruleDoc = safeHttpUrl(contract.rule.verified_against);
  const guidance = hyperliquidGuidance(contract);
  const distance = signals.near_threshold.distance_percent;
  const venueUrl = safeHttpUrl(contract.venue_url);
  const warning = thin?.active && quote ? (thin.spread_above_3_cents && quote.best_ask_shares < 100
    ? `Wide spread · only ${amount(quote.best_ask_shares)} shares at ${cents(quote.best_ask_cents)}`
    : thin.spread_above_3_cents ? `Wide spread · ${cents(quote.spread_cents)}`
    : `Only ${amount(quote.offered_shares)} shares offered in the saved book`) : null;
  const changeSentence = (() => {
    if (!move?.aligned || !odds) return "Waiting for two aligned observations of the perp and the book.";
    const underlyingDirection = move.change_percent === 0 ? "was unchanged" : move.change_percent > 0 ? "rose" : "fell";
    const oddsDirection = odds.change_pp === 0 ? "was unchanged" : odds.change_pp > 0 ? "rose" : "fell";
    const window = duration(odds.elapsed_seconds || move.elapsed_seconds);
    const markChange = move.change_percent ? `${underlyingDirection} ${Math.abs(move.change_percent).toFixed(2)}%` : underlyingDirection;
    const oddsChange = odds.change_pp ? `${oddsDirection} ${Math.abs(odds.change_pp).toFixed(2)} pp` : oddsDirection;
    return `Over ${window} ending ${utcTime(odds.to_observed_at)}, ${contract.ticker} ${markChange} while the ${contract.side_label} midpoint ${oddsChange}.`;
  })();
  const headline = lead ? leadUrl ? <a href={leadUrl} target="_blank" rel="noopener noreferrer">{lead.title}</a> : <span>{lead.title}</span>
    : feedState === "loading" ? "Reading stored reporting…" : feedState === "error" ? "Collected reporting unavailable"
      : "No matched headline";
  return <article id="hyperliquid-contract" tabIndex={-1} className="tw-asset-window hyperliquid-market-research" aria-label="Selected Hyperliquid outcome contract">
    <header className="contract-heading">
      <div className="contract-path">
        <CryptoMark ticker={contract.ticker}/>
        <b>{contract.ticker}</b><span>Hyperliquid · HIP-4</span>
        <ContractLink contract={contract} />
      </div>
      <div className="contract-question">
        <h1>{contract.question}</h1>
        <div>
          <strong>{quote ? cents(quote.midpoint_cents) : "—"}</strong>
          {odds && <b data-side={odds.change_pp < 0 ? "Ask" : odds.change_pp > 0 ? "Bid" : undefined}>{signed(odds.change_pp)} pp</b>}
          <small>{quote ? `${contract.side_label} midpoint${odds ? " · " + duration(odds.elapsed_seconds) : ""}` : "Order book unavailable"}</small>
        </div>
      </div>
      <div className="contract-rule">
        <strong>{contract.side_label}</strong>
        <span>Threshold ${contract.threshold}</span>
        <span>{contract.rule.settlement_reference}{contract.rule.settlement_kind === "twap" && ` · ${contract.rule.averaging_seconds}s TWAP`}</span>
        {venueUrl && new URL(venueUrl).origin === "https://app.hyperliquid.xyz" &&
          <a href={venueUrl} target="_blank" rel="noopener noreferrer">Open contract <ArrowUpRight size={13} /></a>}
      </div>
    </header>

    <section className="hl-brief" aria-label="Contract essentials">
      <div><span>Expires <time dateTime={contract.expiry}>{utcTime(contract.expiry)}</time></span>
        <small>{contract.venue_name ?? "Hyperliquid protocol"}{contract.deployer && ` · ${short(contract.deployer)}`}</small></div>
      <div><span>Spread</span><strong>{quote ? cents(quote.spread_cents) : "Unavailable"}</strong>
        <small>{quote ? `${cents(quote.best_bid_cents)} bid · ${cents(quote.best_ask_cents)} ask` : "No two-sided book"}</small></div>
      <div className="hl-brief-headline"><span>Latest {contract.ticker} news</span><strong>{headline}</strong>
        {lead && <small>{lead.source} · {utcTime(lead.published_at)}</small>}</div>
    </section>

    <ContractDepth contract={contract} />
    <div className="contract-note">
      {warning && <strong>{warning}</strong>}
      {quote && <span>Book · <time dateTime={contract.book_observed_at}>{utcTime(contract.book_observed_at)}</time></span>}
    </div>

    <dl className="contract-tape">
      <Stat label={`${contract.ticker} perp`} value={usd(underlying?.mark_price)}
        note={underlying?.move_percent == null ? "No prior mark" : `${signed(underlying.move_percent)}% · ${duration(underlying.move_window_seconds)}`} />
      <Stat label="vs. threshold" value={distance == null ? "—" : `${signed(distance)}%`}
        note={signals.near_threshold.active ? "Near threshold" : distance == null ? "No reference" : "Outside 1% band"} />
      <Stat label="Funding" value={underlying ? `${signed(underlying.funding_rate * 100, 4)}%` : "—"} note="Hourly" />
      <Stat label="Open interest" value={underlying ? `${amount(underlying.open_interest)} ${contract.ticker}` : "—"}
        note={underlying?.open_interest_change_percent == null ? "No prior sample" : `${signed(underlying.open_interest_change_percent)}% · ${duration(underlying.open_interest_window_seconds)}`} />
    </dl>
    <div className="contract-move">
      {thin?.active && <b>Thin book</b>}
      {signals.worth_reviewing.active && <b>Worth reviewing</b>}
      <span>{changeSentence}</span>
    </div>
    <details className="hl-disclosure">
      <summary>Signal analysis<small>{signals.worth_reviewing.suppressed_by_thin_book ? "Review suppressed by liquidity" : guidance.verdict}</small></summary>
      <PredictionEngineCard guidance={guidance} />
    </details>
    <details className="hl-disclosure">
      <summary>Underlying, funding &amp; measured changes<small>exact observations and timestamps</small></summary>
    <dl className="tw-market-stats">
      <Stat label={`${contract.ticker} perp mark`} value={usd(underlying?.mark_price)} note={underlying ? `${underlying.timestamp_basis === "receipt" ? "Receipt time" : "Observed"} ${utcTime(underlying.observed_at)}` : "Underlying context unavailable"} />
      <Stat label="Measured underlying move" value={move ? `${signed(move.change_percent)}%` : underlying?.move_percent == null ? "—" : `${signed(underlying.move_percent)}%`} note={move ? `${duration(move.elapsed_seconds)} aligned mark window` : underlying?.move_percent == null ? "Needs two timely mark samples" : `${duration(underlying.move_window_seconds)} mark window · separate from book timing`} />
      <Stat label="Open interest · base units" value={underlying ? `${amount(underlying.open_interest)} ${underlying.ticker}` : "—"} note={underlying?.open_interest_change_percent == null ? "Needs two samples 8–12 min apart" : `${signed(underlying.open_interest_change_percent)}% over ${duration(underlying.open_interest_window_seconds)} · ${underlying.positioning_changed ? "positioning changed" : "below 3% screen"}`} />
      <Stat label="Funding · hourly" value={underlying ? `${signed(underlying.funding_rate * 100, 4)}% / hour` : "—"} note="Hyperliquid funding interval: 60 minutes" />
      <Stat label="Expiry" value={utcTime(contract.expiry).replace(" UTC", "")} note="UTC · snapshots expire with the contract" />
    </dl>

    <div className="tw-measurement-note hl-changed">
      <span>{move ? <>Underlying mark <time dateTime={move.to_mark_observed_at ?? contract.observed_at}>{utcTime(move.to_mark_observed_at)}</time> · contract book <time dateTime={contract.book_observed_at}>{utcTime(contract.book_observed_at)}</time></> : "Contract observations keep their own timestamps"}</span>
    </div>
    </details>

    <div className="tw-evidence-grid hl-detail-grid">
      <div className="tw-news hl-market-main">
        <details className="hl-disclosure">
          <summary>Order book &amp; 100-share estimate<small>spread, depth, before fees</small></summary>
        <section className="hl-book-section" aria-labelledby="hl-book-title">
          <header className="tw-section-title"><h2 id="hl-book-title">Book &amp; 100-share estimate</h2><span>Read-only · before fees</span></header>
          {quote ? <>
            <dl className="hl-quote-grid">
              <div><dt>Best bid</dt><dd>{cents(quote.best_bid_cents)}</dd><small>{amount(quote.best_bid_shares)} shares displayed</small></div>
              <div><dt>Best ask</dt><dd>{cents(quote.best_ask_cents)}</dd><small>{amount(quote.best_ask_shares)} shares displayed</small></div>
              <div><dt>Spread</dt><dd>{cents(quote.spread_cents)}</dd><small>Best ask − best bid</small></div>
              <div><dt>Offered · retained levels</dt><dd>{amount(quote.offered_shares)} shares</dd><small>At most five levels shown</small></div>
            </dl>
            <p className="hl-fill-estimate">
              {estimate?.complete
                ? <><strong>100 shares · {finite(estimate.total_cost_usdc) ? `$${estimate.total_cost_usdc.toFixed(3)} USDC` : "—"} total</strong><span>{fixed(estimate.average_price_cents, 3)}¢ average fill · before fees</span></>
                : <><strong>Only {amount(estimate?.filled_shares ?? quote.offered_shares)} shares available · full 100-share estimate withheld</strong><span>Insufficient retained ask depth. No full-size fill is assumed.</span></>}
            </p>
            <p className="hl-odds-line">Odds {odds ? <>{signed(odds.change_pp)} pp over {duration(odds.elapsed_seconds)} <small>({cents(odds.from_midpoint_cents)} → {cents(odds.to_midpoint_cents)})</small></> : <span>no earlier valid midpoint for this contract, side and rule hash.</span>}</p>
            <div className="hl-book-grid">
              <div><h3>Bids <small>best first</small></h3><table><thead><tr><th scope="col">Price</th><th scope="col">Shares</th><th scope="col">Orders</th></tr></thead><tbody>
                {contract.book?.bids.map((level, index) => <tr key={`bid-${index}`}><td>{cents(level.price_cents)}</td><td>{amount(level.shares)}</td><td>{level.orders ?? "—"}</td></tr>)}
              </tbody></table></div>
              <div><h3>Asks <small>best first</small></h3><table><thead><tr><th scope="col">Price</th><th scope="col">Shares</th><th scope="col">Orders</th></tr></thead><tbody>
                {contract.book?.asks.map((level, index) => <tr key={`ask-${index}`}><td>{cents(level.price_cents)}</td><td>{amount(level.shares)}</td><td>{level.orders ?? "—"}</td></tr>)}
              </tbody></table></div>
            </div>
            <p className="hl-small-note">Displayed shares are resting quantities in the retained five-level view, not committed fills. Estimated cost walks sell-side levels in price order and excludes fees. Inputs: <time dateTime={contract.book_observed_at}>{utcTime(contract.book_observed_at)}</time>.</p>
          </> : <div className="tw-empty"><strong>No current two-sided book is available.</strong><p>Missing prices stay unavailable. No midpoint, spread or fill estimate is inferred from another venue.</p></div>}
        </section>
        </details>

        <details className="hl-disclosure">
          <summary>Underlying context<small>mark, oracle, funding, open interest</small></summary>
        <section className="hl-underlying-section" aria-labelledby="hl-underlying-title">
          <header className="tw-section-title"><h2 id="hl-underlying-title">Underlying · {contract.ticker}</h2><a href={workspaceAssetHref(contract.beat_id)}>Open {contract.ticker} workspace <ArrowUpRight size={12} aria-hidden="true" /></a></header>
          {underlying ? <>
            <dl className="tw-market-stats hl-underlying-stats">
              <Stat label="Perp mark" value={usd(underlying.mark_price)} note="Settlement reference for priceBinary rules" />
              <Stat label="Perp oracle" value={usd(underlying.oracle_price)} note="Oracle is distinct from mark and last trade" />
              <Stat label="24h notional volume" value={usd(underlying.day_notional_volume)} note="Provider-reported perp turnover" />
              <Stat label="Open interest" value={`${amount(underlying.open_interest)} ${underlying.ticker}`} note={`${underlying.open_interest_unit} · not a long/short direction`} />
            </dl>
            <p className="hl-small-note">Mark, oracle and trades are separate observations. Open interest in base units is not notional. {underlying.positioning_changed ? `Positioning changed ${signed(underlying.open_interest_change_percent)}% between samples ${duration(underlying.open_interest_window_seconds)} apart.` : "No qualifying 8–12 minute open-interest change is shown."} Receipt time: <time dateTime={underlying.observed_at}>{utcTime(underlying.observed_at)}</time>.</p>
          </> : <div className="tw-empty"><strong>Perp context is unavailable.</strong><p>The outcome book may remain usable, but no mark, funding or open-interest claim is filled in.</p></div>}
        </section>
        </details>

        <details className="hl-disclosure">
          <summary>Resolution rule &amp; provenance<small>threshold, expiry, deployer, rule hash</small></summary>
        <section className="prediction-rules hl-rules" aria-labelledby="hl-rules-title">
          <h2 id="hl-rules-title">Resolution &amp; rule provenance</h2>
          <p>{contract.rule.settlement_kind === "mark"
            ? `Resolves ${contract.rule.comparison} the ${contract.ticker} Hyperliquid perp mark price at ${utcTime(contract.expiry)} with threshold $${contract.threshold}. The mark reference is distinct from an oracle or last trade.`
            : `${contract.rule.settlement_kind === "twap" ? `Uses the ${contract.rule.averaging_seconds}-second TWAP of ` : "Uses "}${contract.rule.settlement_reference} ending at ${utcTime(contract.expiry)}. Resolves ${contract.rule.comparison} the $${contract.threshold} threshold under the verified binaryPrice template.`}</p>
          <dl className="tw-metadata">
            <Meta label="Venue" value={contract.venue_name ? `Hyperliquid · ${contract.venue_name}` : "Hyperliquid protocol"} />
            <Meta label="Deployer" value={contract.deployer ? short(contract.deployer) : "Protocol / not supplied"} code />
            <Meta label="Selected side" value={`${contract.side_label} · side index ${contract.side_index} · earns if ${contract.rule.comparison}`} />
            <Meta label="Threshold" value={`$${contract.threshold} ${contract.ticker}`} />
            <Meta label="Settlement reference" value={contract.rule.settlement_reference} />
            <Meta label="Averaging window" value={contract.rule.settlement_kind === "twap" ? `${contract.rule.averaging_seconds} seconds, ending at expiry` : "None · point-in-time expiry mark"} />
            <Meta label="Expiry" value={utcTime(contract.expiry)} />
            <Meta label="Rule hash" value={contract.rule_hash} code />
          </dl>
          <p className="hl-small-note">Only standalone binary threshold markets whose metadata matches a documented rule are included. Grouped, touch, scalar, bucket, fallback and unknown templates are excluded. {contract.venue_url ? null : "A verified direct venue destination is unavailable, so no “Open contract” link is shown."}</p>
          {ruleDoc && <a className="tw-source-link" href={ruleDoc} target="_blank" rel="noopener noreferrer">Read Hyperliquid rule documentation <ArrowUpRight size={13} aria-hidden="true" /></a>}
        </section>
        </details>
      </div>

      <aside className="tw-inspector hl-evidence" aria-label="Available asset evidence">
        <div className="tw-section-title"><h2>Available evidence</h2><span>{lead ? "Accepted asset reporting" : "No match"}</span></div>
        {lead ? <>
          <div className="hl-primary-report">
            <p>{lead.source} · <time dateTime={lead.published_at}>{utcTime(lead.published_at)}</time></p>
            {leadUrl ? <a href={leadUrl} target="_blank" rel="noopener noreferrer">{lead.title} <ArrowUpRight size={13} aria-hidden="true" /></a> : <strong>{lead.title}</strong>}
            <small>Related to {contract.ticker} as an asset — not verified as a match to this contract’s resolution rule.</small>
          </div>
          <details className="hl-evidence-details">
            <summary>Sources, matching status &amp; expiry</summary>
            <dl className="tw-metadata">
              <Meta label="Publisher" value={lead.source} />
              <Meta label="Published" value={utcTime(lead.published_at)} />
              <Meta label="Evidence expires" value={utcTime(lead.expires_at)} />
              <Meta label="Asset identity · accepted ≥90%" value={`${(lead.scores.identity * 100).toFixed(1)}%`} />
              <Meta label="Asset relevance · accepted ≥65%" value={`${(lead.scores.relevance * 100).toFixed(1)}%`} />
              <Meta label="Materiality · accepted ≥40%" value={`${(lead.scores.materiality * 100).toFixed(1)}%`} />
              <Meta label="Matching status" value="Exact saved asset ID match only. Contract resolution fit was not judged." />
              <Meta label="Report ID" value={lead.report_id} code />
            </dl>
            {lead.attention && <p className="tw-explanation">{lead.attention.what_changed}</p>}
            {leadUrl && <a className="tw-source-link" href={leadUrl} target="_blank" rel="noopener noreferrer">Read original report <ArrowUpRight size={11} aria-hidden="true" /></a>}
            {evidence.length > 1 && <details className="hl-other-evidence"><summary>{evidence.length - 1} other accepted asset headline{evidence.length > 2 ? "s" : ""}</summary><ul>{evidence.slice(1).map(row => <li key={row.report_id}><a href={safeHttpUrl(row.url) ?? undefined} target="_blank" rel="noopener noreferrer">{row.title}</a><small>{row.source} · {utcTime(row.published_at)}</small></li>)}</ul></details>}
          </details>
          <p className="hl-small-note"><ShieldCheck size={12} aria-hidden="true" /> Stored asset evidence only. Hyperliquid contracts are not sent to the manual market-fit judge.</p>
        </> : <div className="tw-empty">
          <strong>{feedState === "loading" ? "Reading stored reporting…" : feedState === "error" ? "Collected reporting is unavailable" : "No matched headline"}</strong>
          <p>{feedState === "error" ? "News is independent of the valid price observations. No unrelated headline is substituted." : feedState === "loading" ? "Valid book observations remain visible while reporting loads." : "There is no current accepted report retrieved for this exact asset ID. Valid price observations are still shown; this is not proof that nothing happened."}</p>
        </div>}
        <div className="hl-evidence-foot"><Clock3 size={12} aria-hidden="true" /> <span>Evidence is filtered again at read time. Expired asset evidence is withheld.</span></div>
      </aside>
    </div>
  </article>;
}
