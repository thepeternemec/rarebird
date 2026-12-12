> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Activate the US-equity screener service

The web deployment contains the detector, lifecycle journal, notification outbox and stock data API. Deploying it does not connect a price feed. Use this guide to activate those services and verify their actual state.

## 1. Connect stock data on Vercel

In the Rarebird project's **production** environment, configure `ALPACA_API_KEY` and `ALPACA_SECRET_KEY` from the intended Alpaca account. Set `RAREBIRD_STOCK_FEED=iex`, or `sip` when that account is entitled. Keep the existing `DATABASE_URL` and scheduled-worker `CRON_SECRET`. Redeploy after changing environment variables.

The existing one-minute Vercel cron then collects closed minute bars, verifies constituent identities, records setups and follows their outcomes. `not_configured` means missing credentials, not an empty market. `warming_up` means the detector needs 66 aligned regular-session minutes. Missing or stale measurements hold screening. IEX is one exchange, not consolidated US-market coverage.

## 2. Choose the notification receiver

Configure the operator's intended public HTTPS endpoint as `RAREBIRD_STOCK_SCREENER_WEBHOOK_URL`, with a separate random `RAREBIRD_STOCK_SCREENER_WEBHOOK_SECRET` of at least 32 characters. Configure that same signing secret in the receiver, and verify raw-body HMAC signatures as described in [the notification guide](STOCK-SCREENER.md#receive-signed-lifecycle-notifications).

There is one operator destination in this version. MCP reads do not register a subscriber. A configured endpoint has not been proven to work until a real event receives a successful acknowledgement. Deduplicate event IDs and recover gaps using the journal cursor.

## 3. Verify without sending test signals

```bash
npm run stocks:doctor
npm run stocks:doctor -- --json
```

This performs public reads only. It checks the universe snapshot, feed configuration, detector freshness and notification configuration. Missing checks exit with code 1 and name the component. It does not generate a setup or deliver a test notification.

Follow a real eligible setup through its lifecycle record to verify delivery acknowledgement, updates, holds, expiry and observed 15/60-minute outcomes. Screening measurements and outcomes are not price forecasts.
