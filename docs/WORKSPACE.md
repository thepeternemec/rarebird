> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# One workspace, two markets

The app is organized by market, not by separate screening and research tools:

- `/app/stocks`: US-equity screening coverage, setups, quotes, reporting, evidence and forward records.
- `/app/crypto`: the current crypto price snapshot, reporting, evidence and current market observations.

Choose an asset in the market list or use the scoped catalog search. Its price, reporting and evidence open in the middle pane. The agent pane shows the selected stock's screening checks, applicable setup state, expiry and delivery configuration. Its JSON inspector contains selected public fields; full API responses and event cursors remain available through MCP/REST.

Stars save a watchlist in the current browser. They do not subscribe to notifications or create server-side watches. Stocks and crypto have separate saved lists.

Stock setups are derived from the existing detector. Closed sessions, failed or stale reads and aged measurements cannot create an actionable preview. A held stock may retain measurements without qualifying as a setup. Crypto does not inherit the stock detector.

The stock workspace shares one visibility-aware screener read between the market list, agent pane and record. Opening the history drawer does not start another polling loop. No read starts a worker.

Existing `/app`, `/app/screener` and `/app/research` bookmarks redirect into the unified workspace while keeping recognized asset selections and queries. Crypto asset IDs resolve into the crypto view even when reached from an older stock URL. Navigation, footer destinations and sitemap use the new market routes.
