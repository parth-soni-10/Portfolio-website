# Frontend audit — parth-portfolio-wb.pages.dev — 2026-12-31

*As of 2026-12-31 · live audit of `origin/main` `45c87f6` (site deployed before this branch). No site fixes in this pass.*

- **Live site:** https://parth-portfolio-wb.pages.dev/
- **Routes audited:** all 16 URLs in `sitemap.xml` (home, `/analysis/`, `/privacy`, `/proof/`, 11 `/projects/<slug>/` pages) plus an unknown path for the 404 page. `/cv.pdf` checked for status and size only.
- **How measured:**
  - Lighthouse 12.6.1 mobile (default mobile emulation: throttled 4G, 4× CPU slowdown), fetched 2026-12-31T10:38:32Z, home page.
  - Real headless Chromium 1148 (`/tmp/pw`) at 1440, 1280, 768, 390 and 320 px; light and dark themes; computed colours and contrast from rendered styles; real keyboard-only Tab passes; print emulation via `emulateMedia({ media: 'print' })`; reduced-motion emulation; request blocking and delayed responses for error/loading states; persistent browser profile for repeat-visit bytes.
  - `curl` for response headers and compressed sizes; raw HTML fetch for meta tags and JSON-LD on every route.

## Result

| Result | Count |
| --- | --- |
| Passed | 24 |
| Failed | 11 |
| Not checked (points) | 0 |

The 35 points below use seven separate state points (hover, focus, disabled, loading, error, empty, success) and two stress points (long names; zero and many items).

## The 35 points

| # | Point | Result | Real measurement |
| --- | --- | --- | --- |
| 1 | Performance and payload | **FAIL** | Lighthouse mobile: Performance **78**, FCP 1.2 s, LCP **3.0 s**, TBT **610 ms**, CLS 0, SI 3.1 s, TTI 3.9 s, TTFB 90 ms, total **532 KiB**, **61 requests**, main thread **5.0 s** (Other 2,438 ms, Style & Layout 1,393 ms, Script Evaluation 667 ms), DOM **1,277 elements**. LCP element `a.logo-box`: TTFB 675 ms (23%), **render delay 2,306 ms (77%)**. |
| 2 | Images (format, size, lazy loading, width and height) | **FAIL** | 19 `<img>` on home: all have `width`/`height` and `alt`; 18 in `<picture>` serving WebP to Chromium (7–26 KiB each; JPEG fallback not requested). **18 of 19 have no `loading="lazy"`** (only the footer scene does). Lighthouse `offscreen-images`: **17 images, 213 KiB wasted** (e.g. `certificate-other-certificates-560.webp` 26,424 B; `project-rbi-weekly-dashboard-700.webp` 20,228 B; `project-content-dashboard-700.webp` 17,024 B; `project-game-hours-700.webp` 16,882 B). Project pages: **0 lazy images** (game-hours 9, herbarium 5, 1 on each of the other 9). |
| 3 | CSS and JS weight | **FAIL** | **11 stylesheets** (blocking `style.css` + inlined `gooey-nav.css`; 9 kit sheets loaded `media="print"` then flipped) and **20 scripts**. `style.css` **95,480 B raw / 24,365 B br**; `home.js` 48,595 B raw / 16,162 B br; `script.js` 29,529 B raw / 9,561 B br. Lighthouse: unused CSS **13 KiB** (`style.css`: 12,962 of 24,342 B wasted), unminified CSS **8 KiB**, unminified JS **32 KiB** (`home.js` 7,759; `script.js` 4,177; `scroll-island.js` 3,385; `rubber-segment.js` 2,864; `squish-switch.js` 2,592; `glide-select.js` 2,456; `github-activity.js` 2,337; `jelly-radio.js` 2,328; `medium-feed.js` 2,252; `state-machine.js` 2,142 B, and more). |
| 4 | Caching | **FAIL** | CSS/JS: `cache-control: public, max-age=3600, stale-while-revalidate=86400` (1 h). Fonts/images: `max-age=604800` (7 d). HTML and `data/traffic.json`: `max-age=0, must-revalidate`. No content-hashed filenames (only `?v=2026-12-20` on some sheets). Lighthouse `cache-insight`: **161 KiB** estimated savings (`style.css` 19,704 B, `home.js` 13,266 B, `script.js` 7,917 B; 1 h lifetime). Immediate repeat visit in one profile: 59 requests, **57 from cache**, only **1,227 B** from network (`/api/medium`); after the 1 h / 7 d TTLs expire these revalidate. |
| 5 | Font loading | **PASS** | 3 self-hosted woff2: Inter 48,256 B, DM Sans 36,932 B, DM Sans Italic 14,800 B (total 99,988 B; Lighthouse 98.7 KiB over 3 requests). All three preloaded in `<head>`; `font-display: swap` at `style.css:17,25,33`; CLS 0; no third-party font request; Lighthouse `font-display` pass. |
| 6 | Layout shift and reserved space | **PASS** | Lighthouse CLS **0**; real-browser LayoutShift observer recorded **0** shifts over load and full-page scroll; all 19 home images carry `width`/`height`; skeletons reserve space for contribution graph, traffic headline/plot and dashboard figures (`#ghGraph.skeleton`, `[data-traffic-headline].skeleton`, `[data-traffic-plot].skeleton`, `#mTitles.skeleton` etc.). |
| 7 | Colour contrast on the real backgrounds | **PASS** | Rendered text scans against real computed backgrounds: home light 1440 **158 nodes, 0 fails, lowest 4.57:1**; dark 1440 **64 nodes, 0 fails, lowest 5.43:1**; light 390 **62 nodes, 0 fails, lowest 4.62:1**; dark 390 **59 nodes, 0 fails, lowest 5.43:1**; connect panes LinkedIn 34 / Open to work 38 / Email 36 nodes, 0 fails. All 15 HTML routes at 1280 light: **0 fails** (`/analysis/` 117, `/privacy` 68, `/proof/` 72, project pages 44–81, home 64). Dark on `/projects/game-hours/` 61 nodes and `/analysis/` 117 nodes: **0 fails**. Lighthouse accessibility 100. |
| 8 | One accent and one text scale | **FAIL** | One orange accent holds (12 distinct text colours, all ink/neutral tones + the orange family). Text scale does not: **18 distinct computed font sizes** on home — 12, 12.5, 13, 13.5, 14, 14.5, 15, 16, 17, 18, 24, 26, 30, 34, 38, 48, 54, 76 px — and **6 weights** (400, 500, 600, 650, 700, 800). `DESIGN.md` names the 12–18 px literal steps as a known gap. |
| 9 | Spacing scale and one-off values | **FAIL** | **49 distinct** computed padding/margin/gap values on home; **35 not on the site's 4/8/16/24 px scale** (measured against 0/4/8/12/16/20/24/32/40/48/56/64/80/96/112); **10 values used once** (e.g. 18, 104, 88, 72, 36, 30, 28, 22, 14.64, 4.56 px). Top values: 4 px ×65, 11 px ×58, 3 px ×56, 10 px ×46. |
| 10 | Icon set consistency | **FAIL** | 15 inline SVGs on home in **7 different viewBoxes** (24, 384, 448, 496, 512, 640, 36) plus one SVG with no `viewBox`; theme toggle icons are 24×24 stroke icons (stroke 2, fill none) while the rest are filled Font Awesome paths; the mobile menu toggle is the text glyph **☰** in DM Sans 22 px (`#menuToggle`), not an SVG. All 15 SVGs are `aria-hidden="true"` and `focusable="false"`; no icon font or CDN. |
| 11 | Hover | **PASS** | Real `hover()` probe at 1280: computed style changed on header nav link, theme toggle, `.btn-editorial`, `.connect-btn-solid`, `.built-card`, `.footer-link`; `.traffic-details summary:hover { color: var(--ink) }` exists (`style.css:2124`) and summary is 44 px high with `cursor: pointer`. Lift/shadow motion is skipped under `prefers-reduced-motion` and `(hover: none)` (`style.css` rules). |
| 12 | Focus | **PASS** | 52-tab-stop keyboard pass at 1280: every stop takes focus in DOM order; mobile menu opens with `aria-expanded="true"`, Tab moves into the drawer (`About`, 342×49), Escape closes and returns focus to `#menuToggle`; connect tabs respond to ArrowRight (roving tabindex, `aria-selected` moves to `tab-linkedin`, pane swaps); project spotlight tabs respond to ArrowRight (`spotTab-04` selected). |
| 13 | Disabled | **PASS** | No disabled control exists on any live route (read-only content; 0 forms/inputs). Component disabled styles are defined for the controls used: `squish-switch.css:96–97`, `stepper.css:87`, `glide-select.css:127`, `jelly-radio.css:103–108`, `rubber-segment.css:90`. |
| 14 | Loading | **PASS** | With `/data/traffic*.json`, `/api/contributions` and `/api/medium` delayed 2.5 s, at 900 ms the page showed **12 `.skeleton` elements**, sr-only “Loading traffic” ×2, “Loading contribution graph”, “Loading” ×4, dashboard title “Loading”; headline showed “Loading traffic” and plot class `traffic-plot skeleton`; no CLS. |
| 15 | Error | **PASS** | Blocking traffic/weekly JSON: both cards show “Traffic unavailable”, “Traffic data could not be loaded right now.” / “Weekly traffic could not be loaded right now.” and 44 px “Try again” buttons. Blocking `/api/contributions`: “Contribution graph unavailable right now. Check your connection and reload.” Blocking `/api/medium`: snapshot note visible (“…newest articles as of 2026-12-24.”). Blocking the dashboard watchlist: snapshot note “…figures captured on 2026-12-27.” with 400 titles / 3,122 hours, not zeros. Console showed only the expected failed-resource errors. |
| 16 | Empty | **PASS** | A traffic JSON with **0 days** renders the explicit “Traffic unavailable / data could not be loaded” state with no bars and no fake zero; per-day missing data uses “no data” (rule pinned by `tests/traffic-charts.test.mjs`). No empty-list crash observed. |
| 17 | Success | **PASS** | Copy email click sets the button to “Copied” and `#copyStatus` (`aria-live="polite"`) to “Email address copied to clipboard”. Sortable tables update `aria-sort`; chart readouts update inside `aria-live="polite"` paragraphs. |
| 18 | Focus rings and focus order | **PASS** | Global `:focus-visible` ring is `solid 2px rgb(232, 93, 4)` with 3 px offset (`style.css:206–208`); chips use 2 px offset ink ring; 51 of 52 tab stops expose the ring on the element, `#motionSwitch` puts its 2 px ring on `.squish-switch__track` (`squish-switch.css:87–93`). Skip link is the first stop and appears at [16,16,134×47] when focused, jumping to `#hero`. |
| 19 | 44 px touch targets | **FAIL** | Measured with `::before/::after` hit-area expansion at 390 and 320 px. Home, `/proof/`, `/404` and all 11 project pages: **0 below 44 px** (project and analysis link hit areas are 45.6–46.4 px via `::after`). `/privacy`: **10 links at 390 / 9 at 320 below 44 px** — prose links 22 px tall (e.g. email 211×22, `dataprotection.ie` 138×22, “about section” 112×22, `llms.txt` 57×22) and footer links **15 px tall** (`Portfolio` 52×15, `Contact` 46×15, `llms.txt` 43×15). `/analysis/`: “project list” link **68×18**. |
| 20 | Labels on icon buttons | **PASS** | 0 buttons and 0 links without an accessible name on home and all tested routes; theme toggle has `aria-label="Dark theme"` + `aria-pressed`; menu toggle has `aria-label="Toggle menu"`, `aria-controls="mobileNav"`, `aria-expanded`; Lighthouse `button-name`/`link-name` pass; accessibility 100. |
| 21 | Heading levels | **PASS** | Every route has exactly one shown `<h1>`; no skipped levels on home or any of the 15 HTML routes (e.g. home: H1, H2, H2, H3, H3, H2, H3, H2, H3, H3, H2, H2, H2, H2). |
| 22 | Landmark roles and skip link | **FAIL** | Home, `/analysis/`, `/privacy` and all project pages have header/nav/main/footer and a working skip link. **`/proof/` has 12 links, a header and a footer inside `<main>`, but no skip link**; **`/404` also has no skip link**. |
| 23 | Alt text | **PASS** | 42 `<img>` across the HTML routes (19 home, 9 game-hours, 5 herbarium, 1 each on the other 9 project pages): **0 missing `alt`**; all are descriptive (e.g. “Game Hours social card with Download for Windows and a phone showing the recap dashboard”). Lighthouse `image-alt` pass. |
| 24 | Form labels and errors | **PASS (not applicable)** | No `<form>`, `<input>`, `<select>` or `<textarea>` exists in any tracked HTML file (0 in the live home DOM); nothing to label or error. |
| 25 | Live regions and announcements | **PASS** | Home has **6 live regions**: GitHub stats (`aria-live="polite"`), `#copyStatus` (polite), `#mediumSnapshotNote` (`role="status"`), both traffic readouts (polite), `#dashSnapshotNote` (`role="status"`). 9 of 11 project pages carry the chart readout live region; analysis/privacy/proof/404 are static. Copy-to-clipboard announcement verified with text. (Real screen-reader speech not listened to; see Not checked.) |
| 26 | Tabs and filters synced to the URL | **FAIL** | Dashboard period filter **does sync**: changing it to 2025 produced `/?period=2025` and loading that URL restored select `2025` with 159 titles. **Connect tabs (4) and project spotlight tabs (11) do not sync**: after clicking each, the URL stayed `https://parth-portfolio-wb.pages.dev/` (hash `""`, search `""`); the active tab cannot be linked or restored. |
| 27 | Reduced motion | **PASS** | With `prefers-reduced-motion: reduce`, `<html data-motion="reduce">`; reveal transition `1e-05s`; animation `none 0s`; `scroll-behavior: auto`; splash hidden (`style.css:1421,1680`); no bar animation; both the media query and the footer switch path are present. |
| 28 | Dark theme parity | **PASS** | Dark theme renders page `rgb(18,16,12)`, body text `rgb(246,245,241)`, raised card `rgb(27,24,19)`. Contrast 0 fails on home dark at 1440 (64 nodes) and 390 (59 nodes), connect panes, `/projects/game-hours/` dark (61 nodes) and `/analysis/` dark (117 nodes). Theme is set before paint by the inlined `motion-init.js`; footer scene has a dark variant. |
| 29 | Stress with long names | **FAIL** | Injecting an 86-char unbroken name at 320 px: document horizontal overflow **1,386 px** (`.hero-h1` text right 1,706), **1,218 px** (`h2.section-h-light`), **1,120 px** (`.big-num`), **827 px** (`.exp-role`); `.built-name` scrollWidth 739 vs client 226; clipping inside `.connect-pane-title` (1,093 vs 234) and `.traffic-headline` (589 vs 172). All measured `overflow-wrap: normal; word-break: normal`. |
| 30 | Zero items and many items | **PASS** | Many: cloning the Medium list ×50 to **53 items** kept document overflow at **0** at 320 px (page height 20,437 px). Zero: a traffic file with 0 days shows explicit “Traffic unavailable”, never a zero bar; per-day “no data” rule is pinned by tests. |
| 31 | Print output | **PASS** | Print emulation: header, mobile nav, skip link, theme/menu buttons and edge blur are `display:none`; no fixed-position element visible on any tested route; `body` prints `rgb(255,255,255)` on home, `/analysis/`, `/privacy`, `/proof/` and project pages; `@media print` at `style.css:2282` forces the light palette; home print height 11,139 px, print screenshot checked. Note: `/404` prints its paper background `rgb(246,245,241)` (no print override). |
| 32 | Noindex and meta tags | **PASS** | All 16 URLs: unique titles 23–49 chars and descriptions 119–158 chars; self canonical on all 15 indexable pages; OG + Twitter tags and images (1200×630) on all except 404; 404 has `meta robots noindex` and `X-Robots-Tag: noindex`; `/index.md` and `/privacy.md` answer 200 `text/markdown` with `X-Robots-Tag: noindex`; `/privacy` is `index, follow`; Lighthouse SEO 100. |
| 33 | Structured data | **PASS** | 14 pages carry one parses-clean JSON-LD block: home Person + Organization + WebSite + ProfilePage + ItemList; `/analysis/` and `/proof/` WebPage + BreadcrumbList; each of the 11 project pages WebPage + SoftwareApplication/CreativeWork + BreadcrumbList. `/privacy` and 404 deliberately carry none (pinned by `tests/jsonld.test.mjs`). |
| 34 | The 404 page | **PASS** | Unknown path answers **HTTP 404** with title “Page not found | Parth Soni” (27 chars), description 119 chars, `meta robots noindex`, `X-Robots-Tag: noindex`, `<h1>Nothing at this address</h1>`, one “Back to the portfolio” link, no script, dark/light via `prefers-color-scheme`. |
| 35 | Phone layout with no horizontal scroll | **PASS** | `document.scrollWidth − clientWidth` = **0** at 1440, 1280, 768, 390 and 320 px on home; 0 at 390 and 320 on every other route (`/analysis/`, `/privacy`, `/proof/`, all 11 project pages, 404); no unclipped element past the viewport edge, no small-target flood on home. |

## Lighthouse mobile details (home)

| Metric | Value |
| --- | --- |
| Performance / Accessibility / Best Practices / SEO | 78 / 100 / 100 / 100 |
| FCP / LCP / Speed Index / TTI | 1.2 s / 3.0 s / 3.1 s / 3.9 s |
| TBT / CLS / TTFB | 610 ms / 0 / 90 ms |
| Total bytes / requests | 532 KiB / 61 |
| Transfer by type | Image 18 req 231.5 KiB; Script 20 req 119.1 KiB; Font 3 req 98.7 KiB; Stylesheet 11 req 46.4 KiB; Document 25.4 KiB; Fetch 7.2 KiB; Other 2.0 KiB; Manifest 1.4 KiB |
| LCP element | `a.logo-box`; TTFB 675 ms (23%), render delay 2,306 ms (77%) |
| Main thread | 5.0 s (Other 2,438 ms; Style & Layout 1,393 ms; Script Evaluation 667 ms; Rendering 276 ms; Parse HTML & CSS 140 ms; Script parse/compile 47 ms) |
| DOM | 1,277 elements |
| Offscreen images | 17 images, 213 KiB estimated savings |
| Unused CSS / unminified CSS / unminified JS | 13 KiB / 8 KiB / 32 KiB |
| Cache insight | 161 KiB estimated savings |

## Findings queued (one item each, in “Running queue”)

1. Mobile LCP 3.0 s and TBT 610 ms on home (Lighthouse Performance 78; logo-box render delay 2,306 ms = 77%; main thread 5.0 s). Cut main-thread work and LCP render delay (splash/font/hero/KPI setup) and re-measure.
2. DOM size 1,277 elements (Lighthouse `dom-size` score 0). Trim duplicated hidden panels/markup and re-measure.
3. 18 of 19 home images have no `loading="lazy"`; Lighthouse 17 offscreen images, 213 KiB wasted; project pages have 0 lazy images. Lazy-load below-the-fold images while keeping the print path (beforeprint) from getting blank frames.
4. Unminified CSS 8 KiB (`style.css`) and JS 32 KiB across 20 scripts (`home.js` 7,759 B, `script.js` 4,177 B, …). Minify CSS/JS with the existing tooling and keep the output identical.
5. Unused CSS 13 KiB (`style.css`: 12,962 of 24,342 B wasted) and 11 stylesheets / 20 scripts on first load. Drop unused rules and first-load sheets/scripts, then re-measure.
6. CSS/JS cached 1 h (`max-age=3600`), fonts/images 7 d (`max-age=604800`), no hashed names; Lighthouse cache-insight 161 KiB. Serve versioned/hashed assets with a long immutable cache and update references.
7. 18 distinct font sizes and 6 weights on home (12–76 px incl. 12.5, 13.5, 14.5, 17, 18). Collapse onto the named `DESIGN.md` text tokens.
8. 49 distinct spacing values on home, 35 off the 4/8/16/24 scale, 10 one-offs (18, 104, 88, 72, 36, 30, 28, 22, 14.64, 4.56 px). Snap to the spacing tokens.
9. Icon set: 15 SVGs in 7 viewBoxes plus one without, stroke theme icons vs filled Font Awesome paths, and the mobile menu toggle is the “☰” glyph in DM Sans 22 px. Replace the glyph with an inline SVG and unify icon style/size.
10. `/privacy` has 10 links under 44 px at 390 px (9 at 320): footer links 15 px high (Portfolio 52×15, Contact 46×15, llms.txt 43×15) and prose links 22 px high; `/analysis/` “project list” is 68×18. Expand hit areas (e.g. the existing `::after` pattern) to 44 px.
11. `/proof/` (12 links) and `/404` have no skip link. Add a skip link and `#main` target.
12. Connect tabs (4) and project spotlight tabs (11) do not change the URL (stayed `/` after every click); only the dashboard period filter syncs (`?period=2025`). Sync active tabs to the URL and restore on load.
13. Long unbroken names overflow at 320 px: document overflow 1,386 px (`.hero-h1`), 1,218 px (`h2.section-h-light`), 1,120 px (`.big-num`), 827 px (`.exp-role`); clipping in `.connect-pane-title` (1,093 vs 234) and `.traffic-headline` (589 vs 172); `overflow-wrap: normal`. Add `overflow-wrap: anywhere`/`break-word` and `min-width: 0` where needed.

## Not checked

- Lighthouse was run on **home only**; other routes were measured in the live browser and by response/HTML checks.
- Real screen-reader speech (NVDA/VoiceOver) was not available in this headless VM; live regions, accessible names and keyboard behaviour were checked in the DOM.
- `/cv.pdf` content was not reviewed (status 200, 15,199 B only). External sites linked from the portfolio were out of scope.
- Real iOS/Android devices, Firefox/Safari and widths other than 1440/1280/768/390/320 px were not tested.
- Full print-to-PDF output for every route was not generated; print emulation and one home screenshot were checked.
