# Changelog

## 2026-11-30

- Refocused repository documentation and the build roadmap on feed collection, source quality and incremental access for AI agents.

- Removed Kumo model integration, Python prediction workers, training exports and their workflows.
- Removed all BTC/ETH forecasts, forecast panels and scheduled forecast generation.
- Preserved stock screening, prices, news, research and observed setup outcomes. Historical database records are left intact; retired prediction reads return HTTP 410.

## 2026-11-27

- Added the versioned 503-security S&P 500 stock universe versus SPY.
- Implemented setup lifecycle records, explicit expiry, signed webhook delivery and frozen forward outcomes.
- Added the separate NVIDIA Kumo Engine stock worker, authenticated liveness, training eligibility checks and paired prospective evaluation. This historical integration was removed on 30 November 2026 and is not part of the current roadmap.
- Added Vercel daemon and Docker Compose deployment instructions, and a read-only activation checker.
- Unified app and landing-page visual styles.
- Reorganized repository documentation around stock screening, agent integration, model evaluation and the retained data-feed catalog; removed superseded launch and marketing material.

Earlier implementation history remains in [Git commits](https://github.com/thepeternemec/rarebird/commits/main/) and [merged pull requests](https://github.com/thepeternemec/rarebird/pulls?q=is%3Apr+is%3Amerged).
