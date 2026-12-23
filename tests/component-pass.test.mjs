/* The component pass: three more uispace ideas rebuilt in the site's own plain
 * HTML, CSS and JS, and the limits they must respect.
 *
 *   timeline     a single rail with a node per role in #experience
 *   collapsible  a turning chevron on the traffic table <details> rows
 *   toc          a soft pill that slides to the current row in the sections overlay
 *
 * None of them adds a package, a network request, an inline style or motion
 * that ignores reduced-motion.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('the experience timeline is one rail with a node per role', () => {
  const html = read('index.html');
  const css = read('style.css');
  const section = html.slice(html.indexOf('id="experience"'), html.indexOf('id="projects"'));
  assert.equal((section.match(/class="exp-block"/g) ?? []).length, 2, 'both roles are still on the page');
  assert.doesNotMatch(section, /exp-divider/, 'the old hairline divider is retired');
  assert.match(css, /\.exp-timeline\s*\{[^}]*position:\s*relative;[^}]*gap:\s*44px;[^}]*padding-left:\s*30px;/s);
  assert.match(css, /\.exp-timeline::before\s*\{[^}]*content:\s*"";[^}]*left:\s*6px;[^}]*background:\s*var\(--line\)/s);
  assert.match(css, /\.exp-block::before\s*\{[^}]*left:\s*-30px;[^}]*border-radius:\s*50%/s);
  assert.match(css, /\.exp-block:first-child::before\s*\{[^}]*background:\s*var\(--accent\)/s);
  assert.doesNotMatch(css, /\.exp-divider\b/, 'no orphan divider rule is left behind');
});

test('the traffic disclosure rows keep their tap box and gain a turning chevron', () => {
  const css = read('style.css');
  const summary = css.match(/\.traffic-details summary\s*\{([^}]*)\}/s)[1];
  for (const rule of [/min-height:\s*44px/, /padding:\s*11px 0/, /font-family:\s*var\(--data\)/, /font-size:\s*12\.5px/, /color:\s*var\(--ink-soft\)/]) {
    assert.match(summary, rule);
  }
  assert.match(summary, /display:\s*flex/, 'the label and chevron sit on one row');
  assert.match(summary, /list-style:\s*none/, 'the default marker is removed in favour of the chevron');
  assert.match(css, /\.traffic-details summary::after\s*\{[^}]*border-right:[^}]*transform:\s*rotate\(45deg\)/s);
  assert.match(css, /\.traffic-details\[open\] summary::after\s*\{[^}]*transform:\s*rotate\(225deg\)/s);
  assert.match(css, /\.traffic-details summary::after\s*\{[^}]*transition:\s*transform var\(--dur-fast\)/s);
});

test('the sections overlay builds a sliding pill behind the current row', () => {
  const js = read('scroll-island.js');
  const css = read('scroll-island.css');
  assert.match(js, /function positionPill\(immediate\)/);
  assert.match(js, /pill\.style\.height = item\.offsetHeight \+ 'px'/);
  assert.match(js, /pill\.style\.transform = 'translateY\(' \+ item\.offsetTop \+ 'px\)'/);
  assert.match(js, /el\('div', 'si-list-wrap'\)/);
  assert.match(js, /pill\.setAttribute\('aria-hidden', 'true'\)/, 'the pill is decoration and hidden from assistive tech');
  assert.match(js, /panel\.hidden = false;\s*\n\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*positionPill\(true\);/, 'the pill is placed after the panel can be measured');
  assert.match(js, /positionPill\(false\);\s*\n\s*var section = state\.sections\[next\]/, 'a scroll that changes section slides the pill');
  assert.match(css, /\.si-pill\s*\{[^}]*position:\s*absolute;[^}]*pointer-events:\s*none;[^}]*transition:\s*transform 0\.22s/s);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.si-pill\s*\{[^}]*transition:\s*none/s);
  assert.match(css, /html\[data-motion="reduce"\] \.si-pill\s*\{[^}]*transition:\s*none/s);
});

test('the pass adds no framework, no package, no inline style and no new first-paint script', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.equal(pkg[field], undefined, `${field} stays absent`);
  }
  const html = read('index.html');
  assert.doesNotMatch(html, /<script[^>]+data-table\.js/, 'data-table is never a blocking tag');
  assert.doesNotMatch(html, /<(?:script|link)[^>]+(?:uispace|daisyui|shoelace|chart\.js|echarts)/i);
  const js = read('data-table.js') + read('scroll-island.js');
  assert.doesNotMatch(js, /\.style\.(?:cssText|background|color)\b/, 'the new code sets no visual style inline; only the pill geometry is measured');
});
