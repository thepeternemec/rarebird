# Prediction engine and investor guidance

The prediction engine is a presentation and reasoning layer over the saved
snapshots. It does not start another collector, send the whole workspace to a
model, or turn a semantic score into an invented probability.

## What the reader sees first

Every stock, crypto, Hyperliquid and Polymarket contract view starts with one
plain-language read:

- a verdict such as **Constructive**, **Watch the threshold**, **Wait for
  liquidity**, or **No clear setup**;
- the one thing that matters now;
- the next check an investor should make;
- the main risk to that read; and
- an evidence-quality label and source count.

Evidence quality describes the inputs (for example, one measured move plus
two independent reports) — not the chance of a correct prediction. The
disclosure “How this read is built” explains the deterministic rule behind
the message. It never turns an attention score into a win probability.

The guidance is wired to the same expiry-aware readers as the rest of the
workspace. Expired, future-dated and unavailable inputs are not used.

## Hyperliquid reads

The Hyperliquid card translates the normalized checks in
`apps/web/lib/investor-guidance.ts`:

1. A missing two-sided book is **No read yet**.
2. A first sample with no earlier midpoint is **Still forming**.
3. A spread above 3¢ or fewer than 100 shares offered is **Wait for
   liquidity**, and suppresses the review screen.
4. A qualifying aligned book/mark move is **Worth investigating**.
5. A mark near its threshold is **Watch the threshold**.
6. A ≥2 percentage-point midpoint move without confirmation is **Crowd is
   repricing**.
7. Quiet conditions become **No clear setup**.

Detailed book levels, funding, open interest, exact timestamps, rule
provenance and hashes stay available in collapsed disclosures. The
question, current midpoint, UTC expiry, spread and latest accepted headline
remain visible.

## Polymarket reads

The cents price is always labeled as the market's implied probability, not a
Rarebird forecast. A topic-linked report is **Evidence to verify**, not a
verified resolution match. Only the explicit **Check market fit** action runs
the existing paid judge; after it returns, its summary and linked count feed
the same guidance card.

## Faster, broader news collection

The ten-minute collection lease and its existing safety boundaries are
unchanged. Inside each cycle:

- five crypto-native publisher feeds (The Block, Bitcoin Magazine,
  CryptoSlate, CryptoPotato, Cryptopolitan) join the original four;
- CNBC Markets and MarketWatch Top Stories add broad stock context;
- four grouped asset queries cover 24 catalog assets per cycle instead of
  eight single-asset queries;
- the two existing thematic queries cover more earnings, guidance, legal,
  stablecoin, listing and protocol terms; and
- Google queries run at concurrency four while publisher feeds can use eight
  slots, and both groups run in parallel with market-price requests.

The collector still uses the existing bounded fetch, no immediate retries,
the same 100-second collection deadline and the same 10-minute schedule.
Coverage is not identity proof: headlines must pass the existing name map
before they reach an asset feed. `news_collection` in the refresh result
records duration, request count, successes and the Google/feed split.

The repository's `npm run check` remains the full gate; the focused guidance
tests run with `node --test apps/web/tests/investor-guidance.test.mjs`.
