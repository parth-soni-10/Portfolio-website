/* The 25-point UI-details audit, in the site's own plain stack.
 *
 * Adopted in this pass:
 *   3  concentric corners   GlideSelect menu 10px = 4px padding + 6px rows
 *   4  tabular numbers      live-read values and their sub-lines
 *   5  origin-aware menus   GlideSelect grows from the trigger's corner
 *   6  pulse to confirm     Copy email button
 *   8  blurred icon swap    theme toggle moon <-> sun (160 ms)
 *   18 checkmark draw       a check that draws beside "Copied" (220 ms)
 *
 * Already present before this pass: 11 dark-mode wipe (symbiote veil), 12
 * rolling numbers (KPI count-up, stepper), 21 sliding tabs (connect tabs,
 * project rail, GlideSelect pill), 22 staggered entrance (.fade-up delays).
 * The rest are skipped in the report: the site has no hover submenus, no
 * destructive or swipe rows, no drag lists, no avatars, no toasts, no modal
 * dialogs, no like button, no form validation, no carousel and no custom
 * tooltip layer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('GlideSelect rows are concentric with the menu and the menu grows from the trigger corner', () => {
  const css = read('style.css');
  const glideCss = read('glide-select.css');
  const js = read('glide-select.js');
  assert.match(css, /--gs-radius:\s*10px;\s*\n\s*\/\* Concentric[^\n]*\*\/\s*\n\s*--gs-inner-radius:\s*6px;/, '10px menu = 4px padding + 6px row');
  assert.match(glideCss, /--gs-radius:\s*10px;[\s\S]*?--gs-inner-radius:\s*6px;/);
  assert.match(glideCss, /padding:\s*4px;/);
  assert.match(js, /this\.menu\.dataset\.align = align;\s*\n\s*\/\*[\s\S]*?\*\/\s*\n\s*this\.menu\.style\.setProperty\('--gs-origin', \(side === 'top' \? 'bottom' : 'top'\) \+ ' ' \+ \(align === 'right' \? 'right' : 'left'\)\);/);
  assert.match(glideCss, /transform-origin:\s*var\(--gs-origin\)/);
});

test('live-read numbers use tabular figures so changing values do not shift', () => {
  const css = read('style.css');
  const rule = css.match(/\.dash-metric-sub, \.dash-bar-val, \.dash-len, \.traffic-range, \.traffic-note,\s*\n\.dash-snapshot-note, \.dash-chart-sub\s*\{[^}]*font-variant-numeric:\s*tabular-nums;/);
  assert.ok(rule, 'the live-read sub-lines and traffic labels are tabular');
});

test('the copy confirmation pulses the button and pops its filled check within 250 ms', () => {
  const js = read('home.js');
  const css = read('style.css');
  assert.match(js, /copyBtn\.classList\.add\('is-copied'\)/, 'the button gets the confirmation class');
  assert.match(js, /createElementNS\('http:\/\/www\.w3\.org\/2000\/svg', 'svg'\)/, 'the check is a real inline SVG, not a font glyph');
  assert.match(js, /check\.setAttribute\('class', 'icon copy-check'\)/);
  assert.match(js, /check\.setAttribute\('aria-hidden', 'true'\)/, 'the check is decoration; the aria-live status carries the message');
  assert.match(js, /copyBtn\.classList\.remove\('is-copied'\); copyBtn\.innerHTML = original;/, 'the button returns to its original markup');
  assert.match(css, /\.copy-check path\s*\{[^}]*animation:\s*copy-check-pop \.22s ease-out forwards;/);
  assert.match(css, /#copyEmail\.is-copied\s*\{\s*animation:\s*copy-pulse \.2s ease-out;/);
  assert.match(css, /@keyframes copy-check-pop\s*\{\s*from\s*\{[^}]*opacity:\s*0;[^}]*\}\s*to\s*\{[^}]*opacity:\s*1;[^}]*\}\s*\}/);
  for (const m of css.matchAll(/(?:animation|transition)(?:-duration)?:\s*[^;]*?(\d*\.?\d+)(ms|s)\b/g)) {
    const ms = m[2] === 's' ? Number(m[1]) * 1000 : Number(m[1]);
    if (/copy-(?:check|pulse)/.test(m[0])) assert.ok(ms >= 120 && ms <= 250, `the confirmation effect is ${ms} ms, within 120-250 ms`);
  }
  const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduce, /\.copy-check path\s*\{\s*animation:\s*none;\s*opacity:\s*1;\s*transform:\s*none;\s*\}/, 'reduced motion shows the finished check immediately');
  assert.match(reduce, /#copyEmail\.is-copied\s*\{\s*animation:\s*none;\s*\}/, 'reduced motion drops the pulse');
  assert.match(css, /html\[data-motion="reduce"\] \.copy-check path\s*\{\s*animation:\s*none;\s*opacity:\s*1;\s*transform:\s*none;\s*\}/);
  assert.match(css, /html\[data-motion="reduce"\] #copyEmail\.is-copied\s*\{\s*animation:\s*none;\s*\}/);
});

test('the theme icons cross-fade with a short blur in one fixed cell', () => {
  const css = read('style.css');
  const toggle = css.match(/\.theme-toggle\s*\{([^}]*)\}/s)[1];
  assert.match(toggle, /display:\s*inline-grid/, 'the two icons share one grid cell, so no layout shift');
  assert.match(toggle, /width:\s*44px; height:\s*44px;/, 'the 44px tap target stays');
  assert.match(css, /\.theme-toggle \.theme-icon\s*\{[^}]*grid-area:\s*1 \/ 1;[^}]*transition:\s*opacity \.16s ease, transform \.16s ease, filter \.16s ease;/);
  assert.match(css, /\.theme-toggle \.theme-icon-sun\s*\{[^}]*opacity:\s*0;[^}]*filter:\s*blur\(3px\);/);
  assert.match(css, /html\[data-theme="dark"\] \.theme-toggle \.theme-icon-moon\s*\{\s*opacity:\s*0;\s*transform:\s*scale\(\.82\);\s*filter:\s*blur\(3px\);\s*\}/);
  assert.match(css, /html\[data-theme="dark"\] \.theme-toggle \.theme-icon-sun\s*\{\s*opacity:\s*1;\s*transform:\s*none;\s*filter:\s*none;\s*\}/);
  assert.doesNotMatch(css, /\.theme-icon-sun\s*\{\s*display:\s*none/, 'the hidden icon is faded and blurred, not removed from the swap');
  assert.doesNotMatch(css, /html\[data-theme="dark"\] \.theme-toggle \.theme-icon-moon\s*\{\s*display:\s*none/, 'both icons stay rendered so the swap can cross-fade');
});
