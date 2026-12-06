# Rendered UI regression tests

These are **fixture-backed browser tests**, not a live-provider smoke test. Numeric observations/headlines are explicitly synthetic and exist only in the test harness. They must never be copied into production fallback data.

## Run against an existing local app

The configuration deliberately has **no `webServer`**, does not build/start a server, and rejects non-local base URLs. First prepare/refresh the app using the project's normal process; then, from the repository root:

```sh
# Discover/validate tests without launching a browser or making API calls:
node node_modules/@playwright/test/cli.js test --config apps/web/playwright.config.ts --list

# Run against the existing preview (3012 is the configured default):
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3012 \
  npm --workspace apps/web run test:ui

# Short integration pass; then run all six projects:
PLAYWRIGHT_BASE_URL=http://127.0.0.1:3012 \
  npm --workspace apps/web run test:ui -- --project=desktop-dark
```

When using preinstalled Chromium, set `PLAYWRIGHT_BROWSERS_PATH` to that browser cache. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can explicitly select an existing executable without downloading another browser. `E2E_BASE_URL` is also supported. The suite uses Chromium's `chromium` channel.

Failure screenshots/traces go to the system temporary directory `rarebird-playwright-results`, not committed reference images or source folders. Override with `PLAYWRIGHT_OUTPUT_DIR`. There are no brittle pixel-golden comparisons.

## Coverage

Six projects: **1440×1000**, **390×844**, **320×800**, each in **dark and light**. Thirty-nine scenarios produce **234 declarations**, with ten desktop/mobile-only navigation and persistent-docs-sidebar cases intentionally skipped where inapplicable.

- Landing messaging connects real-world feeds, TypeSafe AI, experimental probabilities and source links. The hero distinguishes research today from planned app/agent prediction interfaces, keeps an app CTA in the viewport, and explains the current REST-only prediction path and separate provider credits. No model call or fabricated probability is used.

- All **17 public routes**, including all six documentation pages, must render the actual shared landing hero/page structure. Check the painted 56px/40px headline, Geist weight, 48px/36px section type, 14px/44px controls, real inset surfaces, absence of legacy layout/tile fragments, no page errors and no document overflow.
- Documentation assistant tabs support wrapping arrows/Home; copying sends the exact selected Codex command to the clipboard. Mobile documentation navigation closes with Escape and returns focus. Technical deep links remain visible inside disclosures.
- Connection tabs preserve their code/clipboard payloads and keyboard associations without contacting a backend. The agent explorer makes no implicit request, sends one explicit read-only GET and displays the full HTTP503 body instead of disguising an unavailable result.

- Real-shaped Alpaca IEX payloads: NVDA **$184.32/+2.75%**, AAPL **$237.81/−1.25%**, observation times, provenance and independent detector status.
- CoinGecko-shaped BTC **$63,456.78/+2.34%** and ETH **$3,246.19/−1.25%**; exact asset links/identity.
- Actual supplied **nonlinear six-point history**, checked against the rendered SVG polyline's normalized coordinates, not merely the existence of an SVG.
- Asset-scoped verbatim reporting: exact original Google News URLs, publisher, distinct publication/collection timestamps, expandable related reporting, no leakage from another asset.
- HTTP503 quotes/reporting/discovery/market source states; successful empty reporting; quote-only midpoint with **no invented daily change**; current crypto price with **no fabricated history line**.
- Search combobox ArrowDown/Enter/Escape, saved filters/local persistence, workflow roving tabs/arrows/Home/End/Space and live step details.
- Legacy crypto saves merge once with canonical saves; detail/list stars synchronize in both directions, an intentional unsave survives reload, and a real second tab exercises native storage-event synchronization.
- Native mobile navigation dialog focus containment, Escape, focus return, body scroll lock; desktop dropdown keyboard behavior.
- Theme changes a rendered surface and persists across reload/navigation.
- Pricing truthfulness, readable notes/prices on the **actual** dark/light card backgrounds; separate model-credit explanation.
- Main desktop market row at or above **650px**, the **first complete numeric row above the fold at every tested desktop/mobile width**, and no document-level horizontal overflow. Mobile coverage details remain keyboard-scrollable without pushing prices off the first screen.
- Important data text **≥12px, contrast≥4.5:1**, functional chart stroke **≥3:1**. Contrast is measured from computed foreground and composited ancestor backgrounds/opacity, not CSS token strings. Image/gradient ancestors fail explicitly because a flat-color approximation would be dishonest; such a target needs a deliberate sampling strategy. This focused regression check is not a full WCAG audit.

## Safety and fixture maintenance

The auto fixture intercepts requests at the **browser-context** level; service workers are disabled. It answers only the explicitly enumerated public GET consumers (`stock-quotes`, `stock-screener`, `markets`, `topics`, `stories`, `discovery`, and an explicitly unavailable `/api/status` record). Unknown API reads get a fixture503 **and fail the test** rather than falling through. Non-GET/HEAD/OPTIONS writes are blocked; non-analytics mutations fail the test. External provider/article resources are not fetched. No paid predictions/research, collection controls, notifications or workers are invoked.

Date is frozen with Playwright's `setFixedTime`; timers continue normally. Readiness uses assertions, not sleeps. Theme initialization seeds an empty context only and never overwrites a user toggle. Scenarios begin with a foreground, visible page (production price subscriptions intentionally pause in hidden tabs). The default single worker keeps resource use predictable on small CI runners; do not run competing screenshot jobs during a release matrix. Failures also retain rendered visibility, coverage and row-state diagnostics. Use a distinct `PLAYWRIGHT_OUTPUT_DIR` per concurrent investigation: Playwright cleans its output directory when a run starts.

Response shapes are type-checked against the active contracts/API types. Public stable beat IDs are pinned explicitly (verified from the committed seed catalog) to avoid loading the ESM-only runtime contracts package into the web workspace's CommonJS Playwright runner. A mapping/route regression must fail identity tests, not silently change the fixture's meaning.

Use accessible roles/names as the selector contract. Structural leaf selectors are limited to the numeric glyph/change, `time`, and chart polyline where a DOM role alone cannot identify the measured value. No new application `data-testid` hooks were required. Do not weaken numeric/unavailable assertions to make a visual change pass; investigate provider-envelope handling or update the fixture explicitly when the public contract changes.

Initial public-component migration verification on 1 December 2026: Playwright discovered **222 tests**; the integrated production build type-checked the configuration and test sources. The first complete rendered run passed **216 with six inapplicable navigation skips**.

TypeSafe landing-messaging verification later on 1 December 2026: the production build and **76 web unit checks** passed; the complete rendered matrix passed **224 with ten inapplicable navigation/sidebar skips** out of **234 declarations**. Twelve additional landing layout checks covered 1440/1100/1024/768/390/320px in both themes, with no overflow, a visible app CTA, a fitting TypeSafe node label, explicit current/planned availability and no mutations. These checks do not evaluate a forecast or prove provider availability.

Motion verification on 1 December 2026: the scroll-reveal engine (`[data-reveal]` direction/stagger/blur/scale variants and `[data-parallax]`), ambient hero orb/dot drift, floating foundation icons, workflow traveling pulses, active-node beat and feature-card hover transforms were checked with `reducedMotion: no-preference` (all active, no document overflow) and `reducedMotion: reduce` (all cancelled, content fully visible). The rendered suite above runs under `reduced-motion: reduce`, so it confirms the site stays usable with motion disabled. The motion is original Rarebird work in n8n's design language; n8n's own stylesheets/JSON are not imported or reproduced.

Always rebuild/restart the intended existing preview and rerun against that bundle after changes; declaration discovery is not proof of a rendered pass.

Auth route tests require the local server to start with `RAREBIRD_AUTH_ORIGIN`
set to the same origin as `PLAYWRIGHT_BASE_URL` (including port). Do not point
this suite at live provider apps. The default unconfigured build intentionally
shows disabled social-provider buttons.
