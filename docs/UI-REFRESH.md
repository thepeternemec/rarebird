# Interface refresh

Rarebird’s public website and market workspace now share an enterprise-style visual system, informed by the [n8n Enterprise page](https://n8n.io/enterprise/) inspected on 1 December 2026. This is a Rarebird implementation, not an n8n affiliation or a redistribution of its site assets.

## Visual language

- Floating charcoal capsule navigation, compact uppercase mono controls, pink primary actions.
- A centered 56px desktop / 40px mobile landing headline, a localized 18px dot field, and generous section spacing.
- A three-part sticky evidence narrative, a two-column workflow composition, and recessed feature trays with 8px insets.
- One palette across landing, pricing, documentation, status and application. The native reference is dark; Rarebird also provides an accessible light theme.
- A small lowercase Rarebird wordmark. The old promotional branding card and large tiled-R footer artwork remain removed.
- Original, inspectable diagrams and consistent Lucide line icons. Charts plot supplied observations only.

### Core tokens

| Role | Dark | Light |
| --- | --- | --- |
| Canvas | `#212121` | `#fafafa` |
| Surface | `#292929` | `#ffffff` |
| Recessed tray | `#303030` | `#f0f0f0` |
| Main text | `#fafafa` | `#161616` |
| Secondary text | `#e6e6e6` | `#303030` |
| Muted text / metadata | `#b3b3b3` | `#616161` |
| Brand text | `#ffbcca` | `#b31455` |
| Primary action | `#ffbcca` / `#161616` ink | Same |

Positive, negative, warning and information colours remain semantic rather than becoming decorative pink. Directional figures also carry signs/arrows. Important metadata is at least 12px; app row numerals use tabular figures. Tests cover text contrast on real composed surfaces, not only token pairs.

## Fonts and assets

[Geist Sans and Geist Mono](https://github.com/vercel/geist-font) are self-hosted variable WOFF2 fonts under the SIL Open Font License. The [bundled license](../apps/web/public/fonts/OFL.txt) accompanies all four subsets. There are no Google Fonts requests. The reference site’s custom Baumer fonts, company logos, illustrations and Lottie files are **not** copied.

The small GitHub mark comes from MIT-licensed Octicons; its notice is in [third-party notices](../apps/web/THIRD-PARTY-NOTICES.md). Other interface glyphs use [Lucide](https://lucide.dev/license).

## Ownership and structure

- [Design tokens](../apps/web/app/%28site%29/design-system.css): raw reference scale, semantic dark/light roles, compatibility aliases. No per-page palette forks.
- [Global foundation](../apps/web/app/%28site%29/globals.css): fonts, resets, focus treatment, controls and generic page structure.
- [Public chrome](../apps/web/app/%28site%29/site-chrome.css): one public navigation system for all website pages.
- [Interior structure](../apps/web/app/%28site%29/interior.css): public hero, code/connection layouts and readable documentation article structure.
- [Landing stylesheet](../apps/web/app/%28site%29/rarebird-home.css): landing compositions and illustrative workflow only; no body/theme/navigation overrides.
- App layouts and data components own their scoped styles alongside their source.

The old global theme/refinement/motion override stack, unreachable landing/feed implementations, unused UI kit and WebGL particles have been removed. Smooth scrolling is native CSS. [Motion enhancement](../apps/web/components/site/ui-motion.tsx) is progressive: server-rendered content is never hidden while awaiting JavaScript, and reduced-motion preferences stop optional reveals. Workflow steps and disclosures remain native, keyboard-operable controls.

## Data and interaction guardrails

The refresh does not configure providers, start collection, subscribe notifications or request model inference automatically. Search, filters, exports, source links, exact asset identities, holds, expiry, provenance and quote timestamps remain part of the interface.

- Stocks show available Alpaca observations, including quote kind/date and IEX/SIP coverage. An inactive detector does not hide an independently available price.
- Crypto percentage fractions are formatted as percentages; stock percentage-point values are not multiplied again.
- Seven-day curves use the provider’s supplied series. Tracked-basket or missing-history responses do not acquire synthetic lines, ranks or prices.
- Successful empty news, unavailable collection and failed requests are distinct states. A local provider outage is not disguised as a CSS visibility fix.
- Marketing workflow examples are explicitly illustrative and unevaluated. Jev probabilities remain experimental and separately configured.
- Theme and saved assets are local browser preferences, disclosed in the cookie/storage notice.

## Dependency hygiene and release limits

The web framework is patched to Next 15.5.29 and direct CSS tooling to PostCSS 8.5.34. Eighteen unused UI/3D/motion dependency declarations were removed. Six compatible transitive packages were also updated without changing API/worker manifests or the pinned MCP protocol dependency.

The production audit on 1 December 2026 reports **six remaining advisories: three moderate, three high, zero critical**. These cover `@hono/node-server`, `hono`, `@modelcontextprotocol/sdk`, `zod`, and Next’s older transitive PostCSS (reported both directly and through Next). The direct PostCSS upgrade does **not** replace Next’s pinned internal dependency. These need a separately reviewed dependency/security upgrade; no forced SDK/Zod/framework-major migration is hidden inside this visual refresh. Publishing the UI branch is not a production security sign-off.

## Validation

From the repository root:

```sh
npm ci
npm run build
npm test
npm exec -w rarebird-web -- playwright install chromium
```

Start the local production preview in a separate terminal:

```sh
npm run start -w rarebird-web -- --hostname 127.0.0.1 --port 3012
```

Then run the rendered regression matrix:

```sh
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3012 npm run test:ui -w rarebird-web
```

The [browser suite](../apps/web/e2e/README.md) covers dark/light at 1440px, 390px and 320px. Its deterministic data lives **only in tests**. It intercepts safe API reads, blocks unknown reads and all mutations, and refuses non-local targets. No provider credentials, paid calls, worker or database are needed for those tests. A browser test is not a claim that a production provider is configured.

Before publication, also review `git diff --check`, current dependency advisories and actual rendered desktop/mobile screenshots. Existing dependency security findings are a separate release concern; a visual refresh is not a security certification.

### Validation record — 1 December 2026

- Production build completed, including contracts, database library, API, worker and all 43 prerendered web pages. The final UI changes also passed a fresh web build and strict no-emit TypeScript check.
- `npm test`: **341 passed** (270 core/API/worker/contract checks and 71 web checks), **20 database-dependent checks skipped** without a test database.
- Final rendered matrix: **90 passed, six intentionally inapplicable navigation cases skipped**, across desktop 1440px, mobile 390px and narrow 320px, both themes. Numeric, provenance, unavailable-state, first-complete-row, keyboard, contrast and provider-series assertions were not relaxed.
- **48 additional page/theme/viewport checks** passed; actual desktop/mobile screenshots were inspected. Live local crypto quotes/history rendered; the unconfigured local stock source remained explicitly unavailable. Public-page outage smoke checks used explicit 503 responses, not invented content.
- An earlier parallel run exposed one intermittent quote-readiness failure; five isolated serial repetitions and the full final serialized matrix passed. Its cause was not established. Browser tests now begin in an explicitly visible page, use predictable single-worker execution, and retain failure-state diagnostics; production hidden-tab resource behavior is unchanged.
- A live no-preference browser check confirmed reveal animations and scroll-driven narrative changes; switching to reduced motion cancelled active reveals and left content fully visible.
- CI configuration syntax, final whitespace checks and the source/test reachability audit passed. No unreachable source modules remain in the audited web graph; retained test-only fixtures are not shipped.
