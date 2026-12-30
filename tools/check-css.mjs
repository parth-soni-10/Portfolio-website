#!/usr/bin/env node
/**
 * CSS that no page uses, and classes a page uses that no rule covers.
 *
 * Two lists, one exit code:
 *
 *   1. classes a stylesheet styles that no page ever names. Printed, not
 *      failed on: this list moves with design work - a rule kept for a section
 *      that is coming back, a kit class the page adds later - and failing on it
 *      would push a rename through every branch for a rule nobody sees.
 *   2. classes a page names that no rule covers. That one fails, because it is
 *      almost always a mistake: a typo, a renamed class, or a class deleted
 *      from the stylesheet while the markup still asks for it.
 *
 * The classes the scripts add at run time are in RUNTIME below. They are named
 * one at a time and never guessed by pattern, so a new one shows up here as a
 * surprise rather than passing silently.
 *
 *   node tools/check-css.mjs            # check, fail on list 2
 *   node tools/check-css.mjs --report   # print both lists, fail on nothing
 */
import { execSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

/* Classes no HTML file names because a script writes them. They are named here
   one at a time, never guessed by a prefix: a new one shows up in list 1 as a
   surprise instead of passing silently. Two kinds:

     - the design system's own internals. A kit file builds its markup
       (glide-select__trigger, ga-cell, stp-in-up, si-panel...), so no page
       contains those names even though the drawing on screen uses them.
     - the states script.js writes on the page it already has (fade-up,
       visible, is-splashing, open).

   HTML that names a class no rule covers is still a failure, and so is a name
   here that no stylesheet styles any more (list 3): a rename that misses this
   list would otherwise pass, because list 1 skips these names. */
const RUNTIME = new Map();
const built = (why, names) => {
  for (const name of names.split(' ')) RUNTIME.set(name, why);
};
built('analytics-chart.js builds the chart', 'ac ac-area ac-axis ac-cross ac-dot ac-empty ac-grid ac-line ac-live ac-plot ac-svg ac-table ac-tip ac-tip-label ac-tip-value is-live');
built('accordion-gallery.js builds the gallery', 'ag-caption ag-gallery ag-media ag-num ag-panel ag-spine is-open');
built('github-activity.js builds the heatmap', 'ga ga-bar ga-body ga-cell ga-cells ga-col ga-days ga-foot ga-month ga-months ga-rank ga-rank-bar ga-rank-label ga-rank-n ga-scroll ga-total is-future is-on');
built('glide-select.js builds the list', 'glide-select glide-select-native glide-select__caption glide-select__check glide-select__chevron glide-select__label glide-select__list glide-select__menu glide-select__name glide-select__option glide-select__pill glide-select__tag glide-select__trigger');
built('gooey-nav.js builds the nav pill', 'gn-blob gn-goo gn-on gn-svg gooey-nav is-instant is-stretch');
built('jelly-radio.js builds the chips', 'jelly-radio jelly-radio__chip');
built('rubber-segment.js builds the segments', 'rubber-segment rubber-segment__chip rubber-segment__thumb');
built('scroll-island.js builds the island', 'si si-bar si-count si-dot si-empty si-glyph si-head si-item si-label si-list si-list-wrap si-mark si-panel si-pill si-ring si-track si-trigger');
built('data-table.js builds the sortable headings', 'dt-sort dt-th');
built('squish-switch.js builds the switch', 'on squish-switch squish-switch--bare squish-switch__input squish-switch__label squish-switch__thumb squish-switch__track');
built('stepper.js builds the stepper', 'stp stp-btn stp-col stp-cur stp-d stp-digits stp-glyph stp-host stp-in-down stp-in-up stp-native stp-old stp-out-down stp-out-up stp-roll stp-sr stp-unit stp-value');
built('time-undo.js builds the countdown', 'tu-btn tu-sr');
built('script.js, home.js or project-chart.js builds it', 'dash-bar dash-bar-area dash-bar-col dash-bar-genre dash-bar-val dash-reset fade-up gh-loading ga-enter is-revealed is-scrolled is-splashing open pc-axis pc-bar pc-cross pc-dot pc-hit pc-line pc-marker pc-rule pc-rule-soft pc-svg pc-value pc-enter section-reveal visible');
built('traffic-chart.js and weekly-chart.js build the traffic charts', 'is-on tr-axis tr-axis-y tr-bar tr-cross tr-delta tr-enter tr-grid tr-hit tr-last tr-pv tr-svg tr-table tr-visits traffic-loading traffic-retry');
built('script.js builds the symbiote canvas', 'symbiote-veil theme-instant');

const reportOnly = process.argv.includes('--report');

/* ── what the pages ask for ─────────────────────────────────────────────── */

const files = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n');
const pages = files.filter((f) => f.endsWith('.html'));

/* Every stylesheet, including the ones a page carries in its own <style>: the
   CV sheet (tools/resume.html) is styled that way and nowhere else, and
   reading only the .css files called its eight classes uncovered. */
const sheets = files.filter((f) => f.endsWith('.css')).map((f) => ({ name: f, text: readFileSync(f, 'utf8') }));
for (const page of pages) {
  readFileSync(page, 'utf8').replace(/<style[^>]*>([\s\S]*?)<\/style>/g, (_, css) => {
    sheets.push({ name: `${page} <style>`, text: css });
    return '';
  });
}

const usedByPage = new Map(); // class -> Set(page)
for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  for (const m of html.matchAll(/\bclass="([^"]*)"/g)) {
    for (const cls of m[1].split(/\s+/)) {
      if (!cls) continue;
      if (!usedByPage.has(cls)) usedByPage.set(cls, new Set());
      usedByPage.get(cls).add(page);
    }
  }
}

/* ── what the stylesheets cover ─────────────────────────────────────────── */

const covered = new Map(); // class -> Set(sheet)
const unusedRules = new Map(); // class -> { bytes, sheets:Set }
for (const { name: sheet, text } of sheets) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  let depth = 0;
  let selStart = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      if (depth === 0) {
        const selector = clean.slice(selStart, i);
        const classes = [...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);
        for (const cls of classes) {
          if (!covered.has(cls)) covered.set(cls, new Set());
          covered.get(cls).add(sheet);
        }
        /* Remember the whole rule's length for the report below. */
        const end = clean.indexOf('}', i);
        if (end > -1 && classes.length) {
          const bytes = Buffer.byteLength(text.slice(selStart, end + 1).trim());
          for (const cls of classes) {
            if (!unusedRules.has(cls)) unusedRules.set(cls, { bytes: 0, sheets: new Set() });
            const r = unusedRules.get(cls);
            r.bytes += Math.round(bytes / classes.length);
            r.sheets.add(sheet);
          }
        }
      }
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) selStart = i + 1;
    } else if (ch === ';' && depth === 0) {
      selStart = i + 1;
    }
  }
}

/* ── the two lists ──────────────────────────────────────────────────────── */

const unusedCss = [...covered.keys()]
  .filter((cls) => !usedByPage.has(cls) && !RUNTIME.has(cls))
  .sort();

const uncovered = [...usedByPage.keys()]
  .filter((cls) => !covered.has(cls) && !RUNTIME.has(cls))
  .sort();

/* An allow-listed name that no stylesheet carries any more is a stale entry:
   the kit class was renamed and this list was not told. */
const stale = [...RUNTIME.keys()].filter((cls) => !covered.has(cls)).sort();

const runtimeSeen = [...usedByPage.keys()].filter((cls) => RUNTIME.has(cls)).length;

console.log(`\n${pages.length} pages, ${sheets.length} stylesheets\n`);

console.log(`1. Styled by CSS, named by no page: ${unusedCss.length}`);
for (const cls of unusedCss) {
  const r = unusedRules.get(cls) || { bytes: 0, sheets: new Set() };
  console.log(`     .${cls.padEnd(26)} ${String(r.bytes).padStart(5)} B  ${[...r.sheets].join(', ')}`);
}

console.log(`\n2. Named by a page, covered by no rule: ${uncovered.length}`);
for (const cls of uncovered) {
  console.log(`     .${cls.padEnd(26)} ${[...usedByPage.get(cls)].join(', ')}`);
}

if (runtimeSeen) console.log(`\n   (${runtimeSeen} run-time class${runtimeSeen === 1 ? '' : 'es'} allowed by name, see RUNTIME in this file)`);

if (stale.length) {
  console.log(`\n3. Allow-listed here, styled by no stylesheet: ${stale.length}`);
  for (const cls of stale) console.log(`     .${cls.padEnd(26)} ${RUNTIME.get(cls)}`);
}

if (reportOnly) {
  console.log('\nreport only: nothing failed\n');
  process.exit(0);
}
if (uncovered.length || stale.length) {
  if (uncovered.length) {
    console.log(`\n${uncovered.length} class${uncovered.length === 1 ? '' : 'es'} used on a page with no rule to cover ${uncovered.length === 1 ? 'it' : 'them'}`);
  }
  if (stale.length) {
    console.log(`${stale.length} run-time name${stale.length === 1 ? '' : 's'} in RUNTIME that no stylesheet styles any more - rename or remove ${stale.length === 1 ? 'it' : 'them'}`);
  }
  console.log('');
  process.exit(1);
}
console.log(`\nCSS covers every class the pages use, and every run-time name in RUNTIME is real\n`);
