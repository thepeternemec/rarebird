import CryptoMark from "./crypto-mark";

const coinMarks: Record<string, string> = { bitcoin: "BTC", ethereum: "ETH", solana: "SOL", hyperliquid: "HYPE" };
const equityColors: Record<string, string> = { NVDA: "#65991a", MSFT: "#187ec1", AAPL: "#596273", TSLA: "#c93741", META: "#186be3", GOOGL: "#4285ea", AMZN: "#c96b12" };
const colors = ["#5d669d", "#9d556a", "#097b78", "#62768e", "#446dc1", "#985d31", "#8465ab"];
export default function AssetMark({ ticker, coinId }: { ticker: string; coinId?: string }) {
  const logo = coinId && coinMarks[coinId];
  if (logo && logo === ticker) return <CryptoMark ticker={ticker} />;
  if (coinId === "tether" && ticker === "USDT") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#24ab88" />
    <path d="M7.5 7h17v4h-6v15h-5V11h-6z" fill="#fff" />
    <ellipse cx="16" cy="16" rx="11" ry="2.4" fill="none" stroke="#fff" strokeWidth="1.25" />
  </svg>;
  if (coinId === "usd-coin" && ticker === "USDC") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#2775ca" />
    <path d="M11 6Q-1 16 11 26M21 6Q33 16 21 26M16 7v3m0 12v3m4-12c-1-5-9-4-8 0s9 2 8 6-7 4-8 0" fill="none" stroke="#fff" strokeWidth="2" />
  </svg>;
  if (coinId === "binancecoin" && ticker === "BNB") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#e8aa05" />
    <path d="M16 5 9 12l3 3 4-4 4 4 3-3zm0 22-7-7 3-3 4 4 4-4 3 3zM4 16l3-3 3 3-3 3zm9 0 3-3 3 3-3 3zm9 0 3-3 3 3-3 3z" fill="#fff" />
  </svg>;
  if (coinId === "ripple" && ticker === "XRP") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#07090e" />
    <path d="M6 8l7 6q3 2 6 0l7-6M6 24l7-6q3-2 6 0l7 6" fill="none" stroke="#fff" strokeWidth="2.5" />
  </svg>;
  if (!coinId && ticker === "MSFT") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#f3f5f7" />
    <path fill="#f35325" d="M6 6h9.5v9.5H6z" /><path fill="#81bc06" d="M16.5 6H26v9.5h-9.5z" />
    <path fill="#05a6f0" d="M6 16.5h9.5V26H6z" /><path fill="#ffba08" d="M16.5 16.5H26V26h-9.5z" />
  </svg>;
  if (!coinId && ticker === "AAPL") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#f3f5f7" />
    <path d="M16 10c-.4-2.6 1.7-5.3 4.5-5.8.2 2.8-1.6 5-4.5 5.8M24 12c-3.7 2.3-3.4 6.7.7 8.5-1.8 4.3-3.5 6.2-5.1 6.2-1 0-2.4-.9-3.8-.9-1.6 0-2.4.9-3.7.9-2.9 0-6.3-6.4-6.3-10.2 0-3.9 2.3-6.4 5.4-6.4 1.9 0 3.3 1.1 4.6 1.1 1.7 0 5.2-3 8.2.8" fill="#10141c" />
  </svg>;
  const color = colors[(ticker.charCodeAt(0) + ticker.charCodeAt(ticker.length - 1)) % colors.length];
  return <i className="asset-mark" aria-hidden="true" style={{ backgroundColor: (!coinId && equityColors[ticker]) || color }}>{ticker.slice(0, 1)}</i>;
}

const coins: Record<string,string> = { BTC:"bitcoin",ETH:"ethereum",SOL:"solana",HYPE:"hyperliquid",USDT:"tether",USDC:"usd-coin",BNB:"binancecoin", XRP:"ripple" };

export function SignalMark({ ticker, crypto }: { ticker: string; crypto: boolean }) {
  return <AssetMark ticker={ticker} coinId={crypto ? coins[ticker] || "other" : undefined}/>;
}
