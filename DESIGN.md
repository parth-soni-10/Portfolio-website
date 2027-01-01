# DESIGN.md - design rules and tokens

This is the design rules file for parth-portfolio-wb. It describes what the
site's CSS really does today: the tokens, the values, and the rules the pages
follow. Every value here is copied from `style.css` or a stylesheet named in
the section that lists it. If the code and this file disagree, the code is
wrong or this file is out of date.

`tests/design-doc.test.mjs` checks that every `:root` token in `style.css` is
named here with its real value, and that every token named in the tables below
exists in the stylesheets.

## Where the rules live

| File | Owns |
| --- | --- |
| `style.css` | The design system for the home page and the project pages: palette and dark theme, type, spacing, radii, shadows, motion, header, hero, sections, cards, charts, print. |
| `privacy.css` | The standalone `/privacy` page. Its own small copy of the palette and type tokens. |
| `404.css` | The standalone 404 page. Its own small copy of the palette and type tokens, following the OS colour scheme. |
| `proof.css` | The printable `/proof/` sheet: black on white, A4, its own `--pf-*` tokens. |
| `gooey-nav.css`, `glide-select.css`, `jelly-radio.css`, `rubber-segment.css`, `squish-switch.css`, `accordion-gallery.css`, `github-activity.css`, `analytics-chart.css`, `time-undo.css`, `stepper.css`, `scroll-island.css` | Kit widgets. `style.css` maps their `--*` hooks onto the site palette (see "Kit hooks"). The kits keep their own defaults in their own files. |
| `index.html` | Carries an inlined copy of `gooey-nav.css` (the only blocking sheet stays `style.css`; the inlined copy is pinned by CSP hash in `_headers` and the `<meta>` policy). No inline `style=""` attributes are allowed: the CSP is `style-src 'self'`. |

## Colour tokens (`style.css`)

The palette is warm paper, warm ink, and one orange accent. Light is the
default in `:root`. Dark is the same roles turned over, set by
`html[data-theme="dark"]` (the theme toggle or a stored choice; `motion-init.js`
sets it before first paint). A token not overridden in the dark block keeps its
light value.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--paper` | `#f6f5f1` | `#12100c` | Page background. |
| `--paper-raise` | `#fcfbf8` | `#1b1813` | Raised surfaces: cards, alternate sections, the mobile menu. |
| `--ink` | `#16130e` | `#f6f5f1` | Primary text, dark fills, focus marks. |
| `--ink-soft` | `#4a453c` | `#d8d2c6` | Secondary text and the visits bar colour. |
| `--ink-mute` | `#756e62` | `#a79e8e` | Labels, notes, captions, axis text. |
| `--line` | `#ddd8cc` | `#332e26` | Hairlines and borders. |
| `--line-strong` | `#b9b2a2` | `#51493d` | Stronger borders, ghost button outline, hover borders. |
| `--accent` | `#e85d04` | `#e85d04` | The one orange: fills, bars, focus ring, links. |
| `--accent-deep` | `#b44500` | `#ff9a57` | Accent text on light surfaces (WCAG AA on paper). |
| `--accent-active` | `#a63f00` | `#ffb27a` | The active nav link only: it sits on the nav's soft blob, where `--accent-deep` measures 4.42:1. `script.js` writes it via `style.color`. |
| `--accent-soft` | `#fdeee0` | `#2a1a0f` | Peach wash: pull quote, active rail item, callouts, snapshot note. |
| `--accent-bar-soft` | `#c2671e` | same | Second, quieter orange bar in the `/analysis/` charts. |
| `--ink-a04` | `rgba(22,19,14,.04)` | same | Quiet fill (card resting shadow, project rail hover). |
| `--hover-tint` | `rgba(22,19,14,.05)` | `rgba(246,245,241,.07)` | Hover fill on nav links, theme toggle and mobile links. |
| `--header-veil` | `rgba(246,245,241,.90)` | `rgba(18,16,12,.90)` | The header's blur layer. |
| `--header-veil-solid` | `rgba(246,245,241,.94)` | light fallback only | Flat header bar when `backdrop-filter` is not supported. |
| `--edge-fade` | `linear-gradient(to top, rgba(246,245,241,.94) 0%, rgba(246,245,241,.70) 38%, rgba(246,245,241,0) 100%)` | `linear-gradient(to top, rgba(18,16,12,.94) 0%, rgba(18,16,12,.70) 38%, rgba(18,16,12,0) 100%)` | Bottom-of-viewport fade. |
| `--accent-line-soft` | `rgba(232,93,4,.25)` | same | Faint accent border (connect indicator, Medium callout). |
| `--accent-line` | `rgba(232,93,4,.35)` | same | Accent underline and link rules. |
| `--accent-line-strong` | `rgba(232,93,4,.40)` | same | Accent border on notes, Medium links, footer hover. |
| `--accent-shadow` | `rgba(232,93,4,.45)` | same | Coloured shadow under solid accent buttons and link underlines. |
| `--accent-wash` | `rgba(232,93,4,.12)` | `rgba(232,93,4,.18)` | Area fill under the dashboard trend line (`--ac-area`). |
| `--ink-mute-on-soft` | `#736c60` | same (dark text rule uses `--ink-mute`) | Small text on the peach callout, one step darker than `--ink-mute` to stay above 4.5:1. |
| `--skeleton` | `#e9e4d9` | `#2a251e` | Loading placeholder block. |
| `--skeleton-shine` | `rgba(255,255,255,.55)` | `rgba(246,245,241,.06)` | The sweep highlight over a placeholder. |

Colour rules:

- One accent. `--accent` is the fill and mark; `--accent-deep` is accent text on
  paper; `--accent-active` is the active nav link only. Do not add a second hue
  to carry meaning.
- Contrast is checked where a token sits on a tinted surface: `--accent-deep`
  on paper, `--accent-active` on the nav blob (`#f4e3d5`), `--ink-mute-on-soft`
  on `--accent-soft`, and the certificate tokens (`--ag-*`) over photos.
- Dark mode re-tones tokens, not components. Rules that use a token change by
  themselves; the dark block lists the few literal light values still left
  (theme toggle hover `rgba(246,245,241,.08)`, dashboard fixed light surface
  re-tones, hero dot grid `rgba(246,245,241,.12)`, cert-card shadow
  `0 1px 2px rgba(0,0,0,.3)`).
- Fixed literals kept on purpose:
  - LinkedIn brand button: `#0a66c2` fill and `#fff` text.
  - Dashboard inside its light card: `#333333`, `#6f6f6f`, `#e3e0d8`, `#fff`,
    `#f4f2ec`, `#eae6dc`, `#e9e4db` in the stepper and trend chart mappings.
    The card is its own light surface in both themes.
  - Masks use `#000` (it is an alpha mask, not a colour).
  - The hero dot grid is `rgba(22,19,14,.10)` in light and
    `rgba(246,245,241,.12)` in dark.
- Print palette: `@media print` forces the light palette on white, whatever
  theme is active (`--paper` and `--paper-raise` `#ffffff`, `--ink` `#16130e`,
  `--ink-soft` `#33302a`, `--ink-mute` `#5b554b`, `--line` `#c9c3b6`,
  `--line-strong` `#99927f`, `--accent` `#b44500`, `--accent-deep` and
  `--accent-active` `#9a3b00`, `--accent-soft` `#fdeee0`).

## Typography

- Display and body: DM Sans (`--sans`: `'DM Sans', system-ui, -apple-system, sans-serif`).
  Italic file is self-hosted too.
- Data, labels and tabular numbers: Inter (`--data`: `'Inter', system-ui, -apple-system, sans-serif`).
  Numerals use `font-variant-numeric: tabular-nums` in data read-outs.
- Body: `16px` (`--text-base`), line-height `1.65`, colour `--ink`, background
  `--paper`, antialiased.
- Fonts are self-hosted in `fonts/`; no third-party font request is made.

Named size tokens (`style.css :root`):

| Token | Value | Used for |
| --- | --- | --- |
| `--text-2xs` | `12px` | Skills ticker row. |
| `--text-xs` | `12.5px` | Project-page back link and small metadata. |
| `--text-sm` | `13px` | Experience count label. |
| `--text-base` | `16px` | Body text. |
| `--text-lg` | `20px` | Analysis section heading tier. |
| `--text-xl` | `24px` | Experience role title. |
| `--text-3xl` | `30px` | Footer grey stat number. |
| `--text-4xl` | `34px` | Dashboard metric value. |
| `--text-display` | `clamp(34px, 4.2vw, 48px)` | Experience and projects section headings. |

Named weight tokens (`style.css :root`):

| Token | Value | Used for |
| --- | --- | --- |
| `--weight-regular` | `400` | Body copy and quiet labels. |
| `--weight-medium` | `500` | Secondary labels, links and small controls. |
| `--weight-semibold` | `600` | Tabs, buttons, emphasis labels and widget values. |
| `--weight-bold` | `700` | Headings, buttons and data values. |
| `--weight-heavy` | `800` | Display headings and hero emphasis. |

Display clamps set per component (not tokens): hero `clamp(44px, 6.4vw, 76px)`
and on phones `clamp(38px, 11vw, 52px)`; big heading
`clamp(38px, 4.6vw, 54px)`; footer heading `clamp(36px, 4.4vw, 52px)`; built
sites heading `clamp(28px, 3.4vw, 38px)`; project-page title
`clamp(30px, 4.6vw, 48px)`; traffic heading `clamp(20px, 2.2vw, 24px)`.
Headings use `--weight-bold` to `--weight-heavy` and letter-spacing `-.02em`
to `-.035em`.

The home text uses the named size and weight tokens above, or a component
display clamp. The old intermediate sizes (`13.5px`, `14px`, `14.5px`, `15px`,
`15.5px`, `17px`, `18px`, `26px`) are folded onto the nearest named step.

## Spacing and layout

| Token | Value | Role |
| --- | --- | --- |
| `--maxw` | `1180px` | Content width for header, hero and every section. |
| `--pad` | `24px` | Side padding. Drops to `16px` under 340px in the header. |
| `--section-y` | `112px` | Vertical section padding. |
| `--space-1` | `4px` | Tight icon and text inset. |
| `--space-2` | `8px` | Small gap. |
| `--space-3` | `12px` | Traffic grid gap. |
| `--space-4` | `16px` | Masonry gap and section-reveal travel. |
| `--space-5` | `20px` | Medium inset and gap. |
| `--space-6` | `24px` | Card and panel spacing. |
| `--space-8` | `32px` | Large gap. |
| `--space-10` | `40px` | Wide inner spacing. |
| `--space-12` | `48px` | Header-to-content spacing. |
| `--space-14` | `56px` | Tablet and hero spacing. |
| `--space-16` | `64px` | Large layout spacing. |
| `--space-20` | `80px` | Extra-wide spacing. |
| `--space-24` | `96px` | Connect band padding. |

Layout rules: sections are full-width bands with a `1px solid var(--line)` top
hairline and a centred `--maxw` inner. Editorial sections use alternating
`--paper` / `--paper-raise` backgrounds. The header is sticky at `64px` with
`scroll-margin-top: 80px` on anchors.

Breakpoints (`style.css` media queries):

| Width | Change |
| --- | --- |
| `max-width: 1024px` | Hero, two-column layouts, experience rows, project rail and footer go to one column; dashboard metrics to 2; cert grid to 2. |
| `max-width: 900px` | Built grid to 2 columns; traffic grid to 1 column. |
| `max-width: 780px` | Desktop nav hides; menu button shows. |
| `max-width: 640px` | Phone paddings and type; dashboard metrics and cert grid to 1; project nav and wide shots to 1 column; shots to 2. |
| `max-width: 600px` | Built grid to 1 column. |
| `min-width: 561px` | Certificate kit rank gutter widens to `96px 1fr 42px`. |
| `max-width: 545px` | Project chart plot min-height `168px`. |
| `min-width: 928px` | Contribution skeleton height `277px`. |
| `min-width: 641px` | Traffic plot min-height `210px`, headline skeleton `30px`. |
| `max-width: 380px` / `340px` | Header gap tightens (`4px`, then `2px` and `16px` padding). |
| `hover: none`, `prefers-reduced-motion: reduce` | Hover depth and cursor motion are off. |

Touch rule: interactive controls keep a `44px` minimum target (`min-height` or
padding): nav links, theme and menu buttons, summary rows, table sort buttons,
footer links, traffic retry button and chart summaries. Inline prose links on
`/privacy` and the `/analysis/` project-list link grow a `::after` hit box to
`44px` without changing line height; print drops it.

## Radii

| Token | Value | Shape |
| --- | --- | --- |
| (literal `0`) | `0px` | Editorial section surfaces: sharp, hairlines. |
| `--radius-control` | `8px` | Small controls: buttons, nav links, tabs, inputs, notes, retry button. |
| `--radius-panel` | `12px` | Medium panels: built cards, Medium callout, traffic cards, project media and figures. |
| `--radius-card` | `14px` | Elevated cards: hero profile card, connect card, project spotlight, dashboard cards, certificate cards, footer grey block. |

Smaller literal radii stay as written: `6px` tags (`.etag`, `.ptag`), `10px`
pull quote, project media and project nav links, `4px` focus ring and sort
buttons, `2px` chart bars and marks, `50%` avatar and timeline nodes.

## Shadows

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--shadow-card` | `0 1px 2px rgba(22,19,14,.05), 0 10px 30px -14px rgba(22,19,14,.14)` | `0 1px 2px rgba(0,0,0,.35), 0 10px 30px -14px rgba(0,0,0,.6)` | Cards at rest. |
| `--shadow-header` | `0 1px 2px rgba(22,19,14,.05), 0 10px 28px -14px rgba(22,19,14,.18)` | `0 1px 2px rgba(0,0,0,.35), 0 10px 28px -14px rgba(0,0,0,.55)` | Sticky header once scrolled. |
| `--shadow-float` | `0 20px 40px -24px rgba(22,19,14,.25)` | `0 20px 40px -24px rgba(0,0,0,.55)` | Open mobile menu. |
| `--shadow-hover` | `0 2px 4px rgba(22,19,14,.05), 0 20px 44px -18px rgba(22,19,14,.24)` | `0 2px 4px rgba(0,0,0,.35), 0 20px 44px -18px rgba(0,0,0,.65)` | Hover lift on dashboard, certificate, connect cards. |

Resting certificate cards use `0 1px 2px var(--ink-a04)` (dark override
`0 1px 2px rgba(0,0,0,.3)`). Hover lift is at most `translateY(-5px)` plus
`--shadow-hover`; small buttons lift `-1px` or `-2px` with `--accent-shadow`.
All lift is off under reduced motion.

## Motion

| Token | Value | Role |
| --- | --- | --- |
| `--ease-out` | `cubic-bezier(.22,1,.36,1)` | The shared ease for reveals, bars and drawers. |
| `--dur-fast` | `.2s` | Small hover/press state changes. |
| `--dur-slow` | `.7s` | Section reveal. |

Motion rules:

- Animate `transform` and `opacity` only. Duration and easing tokens cover the
  shared states; component-specific beats are explicit: hero line rise `.55s`
  `cubic-bezier(.19,1,.22,1)` (lines at `.3s` / `.42s` delay), hero text fade
  `.45s ease`, panel swap `.35s ease`, `.fade-up` `.7s`
  `cubic-bezier(.32,.72,0,1)`, skeleton sweep `1.5s ease-in-out`, splash out
  `.5s cubic-bezier(.76,0,.24,1)` at `.7s`, chart bar grow `.6s` with
  `--ease-out`, copy-check draw `.22s`, theme icon swap `.16s`, nav underline
  `.25s`, connect indicator `.3s cubic-bezier(.32,.72,0,1)`, card hover `.35s
  cubic-bezier(.22,.61,.36,1)`, certificate image zoom `.4s ease`.
- Reduced motion is honoured two ways, both defined in `style.css`: the
  `prefers-reduced-motion: reduce` media query and `html[data-motion="reduce"]`
  (the footer switch, written before paint by `motion-init.js`). Both flatten
  animation and transition duration to `.01ms`, stop the splash, reveal
  sections at once, and remove lift transforms. Hover-only motion also sits
  inside `prefers-reduced-motion: no-preference` and is skipped under
  `data-motion="reduce"` and `(hover: none)`.
- Motion must never hide content: `.fade-up` and `.section-reveal` start
  visible without the classes that script adds, and print forces them visible.

## Focus, accessibility and conventions

- Global focus ring: `:focus-visible { outline: 2px solid var(--accent);
  outline-offset: 3px; border-radius: 4px; }`. Sections focused by the skip
  link (`#hero`, `#main`) draw no ring; the heading is the cue.
- Skip link is the first tab stop; it is fixed off-screen until focused.
- Charts: no colour-only meaning. Page views use `--accent`; visits use
  `--ink-soft`; earlier periods use the same colours at lower opacity
  (`.42`, hover `.72` for light bars). Every chart has text read-outs and a
  real data table.
- Icons are inline `<svg class="icon">` (or `.menu-icon`) with
  `aria-hidden="true"` and `focusable="false"`. No icon font, no CDN. Every
  icon in the set shares one `0 0 24 24` viewBox, filled `currentColor` paths
  (no stroke) and an `18px` box; the menu toggle uses an inline `.menu-icon`
  SVG, not a text glyph.
- No inline `style=""` in markup (CSP `style-src 'self'`). One exception in
  behaviour only: `script.js` sets `style.color` on the active nav link to
  `var(--accent-active)`.
- Standalone sheets carry their own token copies rather than importing
  `style.css`, because those pages load no other stylesheet.

## Kit hooks

`style.css` maps the kit widgets onto the site tokens. The kit sheets keep
their own defaults for any host that sets nothing.

- **Activity heatmap** (`github-activity.css`): `--ga-radius: 2.5px`,
  `--ga-gutter: 30px`, five shades `--ga-0` to `--ga-4`:
  light `#eae6db`, `#f5c9a4`, `#f0a064`, `#e8730f`, `var(--accent-deep)`;
  dark `#2a251e`, `#5a2f13`, `#8f4313`, `#c8570d`, `var(--accent-deep)`.
  `--ga-ink: var(--ink)`, `--ga-ink-soft: var(--ink-mute)`,
  `--ga-font: var(--data)`.
- **Accordion gallery** (`accordion-gallery.css`): `--ag-h: 330px`,
  `--ag-gap: 12px`, `--ag-radius: 14px`, `--ag-open: 3.6`,
  `--ag-ink: #fffaf1`, `--ag-ink-soft: rgba(255,250,241,.96)`,
  `--ag-veil: rgba(20,16,11,.62)`, `--ag-scrim: rgba(20,16,11,.92)`,
  `--ag-badge-bg: rgba(20,16,11,.88)`, `--ag-accent: var(--accent)`,
  `--ag-mono: var(--data)`, `--ag-panel-bg: var(--paper)`. Dark adds
  `--ag-panel-bg-strong: var(--paper-raise)`, `--ag-ink-solid: var(--ink)`,
  `--ag-ink-solid-soft: var(--ink-mute)`.
- **Scroll island** (`scroll-island.css`): `--si-surface: var(--paper-raise)`,
  `--si-ink: var(--ink)`, `--si-muted: rgba(22,19,14,.18)`
  (dark `rgba(246,245,241,.22)`), `--si-line: var(--line)`,
  `--si-accent: var(--accent-deep)`, `--si-soft: var(--accent-soft)`,
  `--si-shadow: rgba(22,19,14,.22)` (dark `rgba(0,0,0,.5)`).
- **Analytics trend chart** (`analytics-chart.css`): `--ac-height: 220px`,
  `--ac-accent: var(--accent)`, `--ac-area: var(--accent-wash)`,
  `--ac-font: var(--data)`. The dashboard's light card keeps fixed values:
  `--ac-grid: #e9e4db`, `--ac-ink: #6f6f6f`, `--ac-tip-bg: #333333`,
  `--ac-tip-ink: #ffffff` in light; dark uses `--line`, `--ink-mute`,
  `--ink`, `--paper`.
- **Length stepper** (`stepper.css`): dashboard light card `--stp-line:
  #e3e0d8`, `--stp-bg: #fff`, `--stp-btn-bg: #f4f2ec`, `--stp-btn-hover:
  #eae6dc`, `--stp-radius: 8px`, `color: #333`, `--stp-unit-ink: #6f6f6f`,
  `--stp-btn: 44px`; dark uses `--line`, `--paper-raise`, `--paper`, `--ink`,
  `--ink-mute`.
- **Motion switch** (`squish-switch.css`): `--ss-track: #857d70`,
  `--ss-track-on: var(--accent)`, `--ss-thumb-color: #fff`,
  `--ss-focus: var(--accent-deep)`; dark `--ss-track: #6f6658`,
  `--ss-thumb-color: #f6f5f1`.
- **Glide select** (`glide-select.css`): `--gs-surface: var(--paper)`,
  `--gs-highlight: var(--accent-soft)`, `--gs-text: var(--ink)`,
  `--gs-accent: var(--accent)`, `--gs-radius: 10px`, `--gs-inner-radius: 6px`,
  `--gs-menu-w: 170px`.
- **Gooey nav** (`gooey-nav.css`): the header sets
  `--gn-fill: color-mix(in srgb, var(--accent) 12%, var(--paper))`
  (dark: `26%`) and `--gn-radius: 8px`.
- **Traffic and project charts** are drawn by `traffic-chart.js`,
  `weekly-chart.js` and `project-chart.js` with the `.tr-*` and `.pc-*`
  classes in `style.css`: grid `--line`, bars `--accent`, visits
  `--ink-soft`, hover `--accent-deep` / `--ink`, axes Inter with
  `--ink-mute`.

## Standalone sheets

- `privacy.css` defines its own `--paper`, `--paper-raise`, `--ink`,
  `--ink-soft`, `--ink-mute`, `--line`, `--line-strong`, `--accent`,
  `--accent-deep`, `--sans`, `--data`, `--maxw: 1180px`, `--measure: 740px`,
  `--pad: 24px` with the same light values as `style.css`, and the same dark
  values under `@media (prefers-color-scheme: dark)`.
- `404.css` defines `--ink`, `--muted`, `--bg`, `--card`, `--line`,
  `--accent`, `--accent-deep`, `--sans`, `--data` with the same light and dark
  values, following the OS scheme.
- `proof.css` is a print-first A4 sheet: `--pf-ink: #000000`,
  `--pf-soft: #3a3a3a`, `--pf-line: #b4b4b4`, body `10.5pt` DM Sans on
  `#f2f2f0` screen with white pages, `@page { size: A4; margin: 14mm; }`.

## Known gaps (true today, not fixed)

- The standalone sheets (`privacy.css`, `404.css`, `proof.css`) and the
  project-page layer keep their own literal sizes; the home page uses the named
  size and weight tokens (see Typography). The brief splash wordmark and the
  menu glyph keep their own literals until their dedicated fixes.
- Radii below the three tiers (`2px`, `4px`, `6px`, `10px`) are literal.
- Spacing stays literal where folding it would move the approved layout. The
  named tokens cover the on-scale values that render identically; the remaining
  off-scale computed values on home are `-154px`, `-15px`, `-11px`, `-10.64px`, `-10px`, `-8px`, `-6.275px`, `-4.56px`, `-1px`, `1px`, `2px`, `3px`, `4.56px`, `4.8px`, `5px`, `6px`, `7px`, `9px`, `10px`, `10.64px`, `11px`, `13px`, `14px`, `14.64px`, `15px`, `18px`, `22px`, `26px`, `28px`, `30px`, `34px`, `36px`, `42px`, `44px`, `72px`, `88px`, `104px`, `106px`, `130px`. (Measured with all padding,
  margin and gap longhands on visible elements.)
- The dashboard keeps its own fixed light surface values inside the dark
  theme, on purpose.
- `privacy.css`, `404.css` and `proof.css` repeat palette values instead of
  importing `style.css`, because those pages load nothing else.
