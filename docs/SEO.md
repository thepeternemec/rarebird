# Search visibility

Rarebird's preferred site URL is `https://www.rarebird.network`. Public pages use
individual titles, descriptions, canonical URLs and matching Open Graph/Twitter
metadata. Copy describes stock and crypto intelligence, TypeSafe AI evidence,
MCP and REST without claiming investment returns or complete market coverage.

`apps/web/lib/seo.ts` owns the public sitemap route list and the metadata helper.
The sitemap contains 21 actual public pages, including the intelligence guide
and privacy notice. Redirects, account flows and API endpoints are excluded.
Do not add generated ticker pages or query variants without useful independent
content. Do not generate modification dates from deployment time.

The site layout publishes Organization and WebSite JSON-LD from public brand
facts. The connection screen's metadata lives in a server layout so its client
component can stay interactive. Google can read the metadata without JavaScript.
The shared image describes both stocks and crypto and the evidence product.
A stable `/share-card` image is generated once at build time and explicitly
included on every page, including nested routes.
Streaming metadata is disabled through Next.js `htmlLimitedBots: /.*/`, so every
client receives canonical and social tags in the initial head. Metadata is static
and performs no database reads; this avoids depending on JavaScript relocation.

`robots.txt` allows public content and required rendering assets and excludes
API/auth handler crawling. Sign-in/account pages retain their noindex directives;
they are crawlable so those directives can be read. Robots rules do not provide
access control; account and API authorization remain server responsibilities.

## Checks

- Build: `npm run build`.
- Contracts: `node --test apps/web/tests/*.test.mjs`.
- Against a running local production build: `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3024 npm run test:ui -w rarebird-web -- e2e/seo.spec.ts --project=desktop-dark`.

The crawler checks disable JavaScript and inspect the actual HTML from every
sitemap route, including canonical/social consistency, unique titles, structured
data, crawl rules and sign-in noindex. They also verify that sitemap entries do
not redirect. Metadata helpers perform no database or provider reads.

## Google Search Console

Property: `sc-domain:rarebird.network`.

Submit `https://www.rarebird.network/sitemap.xml`, inspect the homepage and run a
live URL test after material search changes. Google's stored inspection on
December 8, 2026 showed the homepage indexed and a successful smartphone crawl on
December 6, while the property had no manually submitted sitemap yet. Stored
inspection data can predate a deployment; live tests and indexing requests do not
guarantee when Google will update a result.

Weekly monitoring is scheduled for Mondays at 09:00 Europe/Ljubljana in the
original Codex chat. Compare completed reporting periods using property totals,
not summed page impressions. The initial December 8 report had 0 clicks and 2
property impressions, with chart data only for December 5–6; this is insufficient
for a meaningful growth or ranking trend. Record data freshness and missing
query data rather than interpreting either as zero demand.
