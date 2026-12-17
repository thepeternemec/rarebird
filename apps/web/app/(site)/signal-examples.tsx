import { ArrowDownRight, ArrowUpRight, ChevronDown, Minus } from "lucide-react";

// Fixed teaching examples. Rendering and opening them never touches the market feed.
const examples = [
  {
    asset: "Bitcoin", side: "Leans YES", Icon: ArrowUpRight,
    question: "Will Bitcoin reach $120,000 by Friday?",
    prices: [53,52,54,55,53,53,54,52,53,57,56,54,58,58,56,57,59,61,60,63,61,61,65,63,64],
    news: "A large buyer announces a new round of Bitcoin purchases.",
    rule: "BTC must trade at or above $120,000 on the specified exchange by Friday’s cutoff.",
    read: "Fresh demand supports YES. The price has already climbed 11¢, so part of the news may be priced in.",
  },
  {
    asset: "Ethereum", side: "Leans NO", Icon: ArrowDownRight,
    question: "Will Ethereum upgrade this month?",
    prices: [48,49,47,45,46,49,49,51,48,48,44,47,45,42,44,43,41,38,40,37,35,38,36,37,36],
    news: "Developers schedule another test run for the last week of the month.",
    rule: "The upgrade must activate on mainnet by month end. A test network launch does not count.",
    read: "Another test leaves less time for activation. That favors NO, though the team could still meet the deadline.",
  },
  {
    asset: "Solana", side: "Unclear", Icon: Minus,
    question: "Will SOL close above $200 on Sunday?",
    prices: [50,53,52,56,56,54,52,51,52,49,50,53,55,54,53,52,49,48,51,50,49,52,55,53,52],
    news: "Solana transaction counts rise after a new app goes live.",
    rule: "Only Sunday’s closing price counts. An intraday move above $200 is insufficient.",
    read: "More transactions may reflect short-lived activity. The report gives little evidence about sustained demand for SOL at the close.",
  },
] as const;

function AssetIcon({ asset }: { asset: typeof examples[number]["asset"] }) {
  return <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
    {asset === "Bitcoin" ? <>
      <circle cx="16" cy="16" r="16" fill="#f7941a" />
      <g transform="rotate(14 16 16)" stroke="white" fill="none">
        <path strokeWidth="2.8" d="M9 9.8h8.5c5.4 0 5.4 5.9 0 5.9H13m-4 6.5h8.8c6.3 0 6.3-6.5 0-6.5H13m-.5-6v12.7" />
        <path strokeWidth="1.7" d="M14 6v4m4-4v4m-4 12v4m4-4v4"/>
      </g>
    </> : asset === "Ethereum" ? <>
      <circle cx="16" cy="16" r="16" fill="#627eea" />
      <path d="M16 4 9 16l7 4zm0 17.5L9 17.6 16 28z" fill="#fff" />
      <path d="M16 4l7 12-7 4zm0 17.5 7-3.9L16 28z" fill="#c1ccfc" />
      <path d="m9 16 7-3.3 7 3.3-7 4z" fill="#344aa6" opacity=".36" />
    </> : <>
      <defs><linearGradient id="sol-gradient" x1="0" x2=".35" y1="0" y2="1"><stop stopColor="#3ef8bc"/><stop offset="1" stopColor="#ae63f8"/></linearGradient></defs>
      <circle cx="16" cy="16" r="15.5" fill="#050508" stroke="#333338" />
      <path d="M9.8 8H26l-3.6 3.8H6.2zm-3.6 6h16.2l3.6 3.8H9.8zm3.6 6H26l-3.6 3.8H6.2z" fill="url(#sol-gradient)" />
    </>}
  </svg>;
}

function Odds({ prices }: { prices: readonly number[] }) {
  const close = prices[prices.length - 1]!;
  const change = close - prices[0]!;
  const range = Math.max(...prices) - Math.min(...prices);
  const y = (price: number) => 44 - (price - Math.min(...prices)) * 36 / range;
  const line = prices.map((price, i) => `${i * 6},${y(price).toFixed(1)}`).join(" ");
  return <span className="flight-odds">
    <span><strong>YES {close}¢</strong><small>{change > 0 ? "+" : ""}{change}¢ · 24h</small></span>
    <svg viewBox="-4 0 156 54" aria-hidden="true">
      <polyline points={line} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
      <circle cx="144" cy={y(close)} r="6" fill="currentColor" opacity=".16" />
      <circle cx="144" cy={y(close)} r="3" fill="currentColor" />
    </svg>
  </span>;
}

export default function SignalExamples() {
  return <div className="flight-grid">
    {examples.map(({ asset, side, Icon, question, prices, news, rule, read }) =>
      <details className="flight-signal" key={asset}>
        <summary>
          <span className="flight-asset"><AssetIcon asset={asset} />{asset}<span><Icon size={15} aria-hidden="true" />{side}</span></span>
          <span className="flight-question">{question}</span>
          <Odds prices={prices} />
          <span className="flight-reason"><span>Why this signal?</span><ChevronDown size={17} aria-hidden="true" /></span>
        </summary>
        <dl>
          <dt>Sample headline</dt><dd>{news}</dd>
          <dt>Resolution rule</dt><dd>{rule}</dd>
          <dt>Signal analysis</dt><dd>{read}</dd>
        </dl>
      </details>)}
  </div>;
}
