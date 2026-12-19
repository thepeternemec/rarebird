/** Small inline symbols for the supported perp contexts. No remote images. */
export default function CryptoMark({ ticker }: { ticker: string }) {
  return <svg className="crypto-mark" viewBox="0 0 32 32" width={32} height={32} aria-hidden="true">
    {ticker === "BTC" ? <>
      <circle cx="16" cy="16" r="16" fill="#f6971d"/>
      <g transform="rotate(14 16 16)" stroke="#fff" fill="none">
        <path d="M10 9.5h8a3.3 3.3 0 0 1 0 6.6h-5.5 6a3.4 3.4 0 0 1 0 6.8H10m3-13.4v13.4" strokeWidth="2.7"/>
        <path d="M14.4 5.7V9m3.3-3.3V9m-3.3 14v3.3m3.3-3.3v3.3" strokeWidth="1.85"/>
      </g>
    </> : ticker === "USDT" ? <>
      <circle cx="16" cy="16" r="16" fill="#229c80"/>
      <path d="M7.8 7.3h16.4v4H18v3.2c5.8.2 10 1.3 10 2.5s-4.2 2.4-10 2.6v6.2h-4v-6.2C8.2 19.4 4 18.3 4 17s4.2-2.3 10-2.5v-3.2H7.8zM14 15.1c-5.3.2-8.6 1-8.6 1.8s4.5 1.7 10.6 1.7 10.6-.9 10.6-1.7-3.3-1.6-8.6-1.8v2.3h-4z" fill="#fff" fillRule="evenodd"/>
    </> : ticker === "ETH" ? <>
      <circle cx="16" cy="16" r="16" fill="#677cef"/>
      <path d="m16 4 7 12-7 4-7-4zm0 24-7-10 7 4 7-4z" fill="#fff"/>
      <path d="M16 4v16l7-4zM16 22v6l7-10z" fill="#bec9ff"/>
    </> : ticker === "SOL" ? <>
      <circle cx="16" cy="16" r="16" fill="#15141c"/>
      {["#5df6b3","#72bde6","#ae81ff"].map((fill, i) => <path key={fill} fill={fill} d="M10 8h16l-4 4H6z" transform={`translate(${i === 1 ? 32 : 0} ${i * 6}) scale(${i === 1 ? -1 : 1} 1)`}/>)}
    </> : ticker === "HYPE" ? <>
      <circle cx="16" cy="16" r="16" fill="#113b3a"/>
      <path d="M5 16C5 6 11 5 15 13S21 7 24 10C29 14 26 25 22 24S16 15 13 21 5 24 5 16Z" fill="#8df9df"/>
    </> : <>
      <circle cx="16" cy="16" r="16" fill="#313b5b"/>
      <text x="16" y="21" fill="#f3f5ff" textAnchor="middle" fontSize="14" fontWeight="650">{ticker.slice(0,2)}</text>
    </>}
  </svg>;
}
