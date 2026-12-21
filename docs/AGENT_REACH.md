# Social leads with Agent Reach

Rarebird can screen public posts for stock and crypto developments alongside publisher reporting. The feature starts off. It needs an operator-run collector outside Vercel. The app, MCP and REST only read the saved results.

## What appears in Market attention

The **Social** filter appears when a visible finding leads with an accepted X or Reddit post. **Unverified post** links to the original. Jev scores the claim's relevance and novelty. It cannot confirm that a post is true or that traders have missed it.

**Early signal** needs comparable, quiet price and contract odds samples around publication. A sampled price swing of at least 0.5% or an odds swing of at least 2 percentage points removes a fresh match from consideration, including a swing that reversed. A new post can qualify later if observations arrive. Missing or stale measurements cannot establish a pair. This works only for assets with usable market data. Samples can miss moves between observations.

## Prepare a collector

1. Use a dedicated machine or isolated OS account with Node 24, the Rarebird checkout and [Agent Reach v1.6.2](https://github.com/Panniantong/Agent-Reach/tree/v1.6.2). Follow the project's [installation guide](https://github.com/Panniantong/Agent-Reach/blob/v1.6.2/docs/README_en.md). Keep this process outside web requests and Vercel functions.
2. Use an isolated public-only profile with no protected-account follows or private subreddit access. Agent Reach can reuse a Chrome session on first use. Some upstream results omit visibility flags. Never use a personal profile or send browser credentials to Rarebird. Only use sources you have permission to access and redistribute.
3. Enable the channels you need. Use `agent-reach add twitter` and/or `agent-reach add reddit`, then `agent-reach doctor --text`. If needed, log in personally with `agent-reach login twitter` or `agent-reach login reddit` on that host.
4. From the repository root, run a dry check. It reads the requested services and prints counts without uploading anything. Omit either flag for a single platform.

```sh
node scripts/agent-reach.mjs --x --reddit
```

The [shared source list](../apps/api/src/lib/agent-reach-sources.json) allows one bounded X search of selected regulator, issuer and protocol accounts and one read each of r/stocks and r/CryptoCurrency. [X search](https://github.com/Panniantong/Agent-Reach/blob/v1.6.2/agent_reach/channels/twitter.py) is experimental and [Reddit results](https://github.com/Panniantong/Agent-Reach/blob/v1.6.2/agent_reach/channels/reddit.py) can favor popular posts. These ranked samples can miss new posts. No engagement counts go into the signal.

## Enable production

- Deploy matching collector and app code. Use a new random `RAREBIRD_AGENT_REACH_TOKEN` of at least 32 characters, for example 32 random bytes encoded as hex. Store it privately in the collector's environment and Vercel Production. Keep all other Vercel credentials off the collector. No browser cookies or TypeSafe key are needed for upload.
- Set `RAREBIRD_AGENT_REACH_ENABLED=true` in Vercel Production only. The existing private Blob store, pipeline, low-usage mode and TypeSafe scoring must be enabled. Preview, disabled scoring, missing secrets and non-low-usage mode close the inlet. Redeploy after setting environment variables.
- Run the following once on the collector. It sends a single HTTPS POST to `https://www.rarebird.network/api/internal/agent-reach`. It never triggers a refresh.

```sh
node scripts/agent-reach.mjs --x --reddit --send
```

- Check the next scheduled refresh log for `agent_reach`. It shows inbox status, candidate posts, selected asset matches and accepted matches. A healthy batch may contain zero matches. Verify the source and publication time on any surfaced card. The inbox accepts at most one upload per UTC ten-minute interval. Allow the next interval after a 429.
- For ongoing sampling, use one timer on the collector host, for example at minutes 7, 17, 27, 37, 47 and 57 UTC, with the working directory set to this checkout and secrets injected privately. Do not run overlapping jobs. A failed channel stops further requests to that platform for this run. Healthy results can still arrive with partial coverage. If all channels fail, the collector exits without uploading. Investigate login, setup and rate-limit failures before resuming.
- To stop, disable the operator timer and set `RAREBIRD_AGENT_REACH_ENABLED=false` in Production, then redeploy. Remove or rotate the dedicated secret. Existing accepted posts age out through the normal 12-hour window.

## Bounds and trust

The collector strips inline links and sends only post text or headline, permalink, platform, timestamps and incomplete channel names. The receiving route checks authentication, body size (24 KiB), schema, source allowlist and freshness. A batch contains at most 16 posts. Individual posts must be under one hour old. The private Blob inbox holds only the latest batch with a one-day storage TTL. The worker ignores it after 20 minutes. Neither the uploader nor the worker follows embedded links.

Treat the uploader as a trusted operator. X IDs encode publication time, but the server does not independently verify account ownership, text or Reddit timestamps. Revoke a suspected leaked token immediately. Recaps, promotional text, weak asset matches and repeated headlines are screened locally. The existing ten-minute worker selects at most two social matches within its eight mapping slots. The same two-call limit, question budget, daily caps and reservation ledger apply. Unselected items consume no model questions. The optional collector, uploads and Blob operations still use resources.

Jev must score identity at least 0.95, relevance 0.80, novelty 0.70 and materiality 0.55 on the same asset. Failed or rejected matches stay out of public snapshots. Mixed mapping requests are omitted from public raw traces. Accepted evidence retains the source URL, original time, model, scores and request hash.
