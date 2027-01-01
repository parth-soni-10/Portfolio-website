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
  for (const rule of [/min-height:\s*44px/, /padding:\s*11px 0/, /font-family:\s*var\(--data\)/, /font-size:\s*var\(--text-xs\)/, /color:\s*var\(--ink-soft\)/]) {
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

test('no CSS custom property defines itself through a cycle', () => {
  const sheets = ['style.css', 'analysis.css', 'privacy.css', 'proof.css', '404.css', 'scroll-island.css', 'github-activity.css'];
  for (const name of sheets) {
    const css = read(name).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) {
      assert.doesNotMatch(m[2], new RegExp(`var\\(\\s*${m[1]}\\s*[,)]`), `${name}: ${m[1]} must not reference itself; a self-reference makes every rule that uses it invalid`);
    }
  }
  const style = read('style.css');
  assert.match(style, /--ink-a04:\s*rgba\(22,19,14,\.04\);/);
  assert.match(style, /--accent-line:\s*rgba\(232,93,4,\.35\);/);
  assert.match(style, /--accent-shadow:\s*rgba\(232,93,4,\.45\);/);
});

test('print hides the chrome and shows the below-fold blocks', () => {
  const css = read('style.css');
  const print = css.slice(css.indexOf('@media print {'));
  assert.match(print, /#site-header, \.mobile-nav, \.skip-link, \.edge-blur, #splash,/);
  assert.match(print, /\.footer-motion\s*\{\s*display: none !important;/);
  assert.match(print, /\.fade-up\.visible,[\s\S]*?\.section-reveal\.is-revealed[\s\S]*?opacity: 1 !important;/);
  assert.match(print, /html\[data-theme="dark"\][\s\S]*?--paper:\s*#ffffff/);
  const privacy = read('privacy.css');
  const pprint = privacy.slice(privacy.indexOf('@media print {'));
  assert.match(pprint, /\.legal-header, \.skip-link \{ display: none !important; \}/);
  assert.match(pprint, /--ink:\s*#16130e;/);
});

test('the connect tabs, project rail and period filter sync their state to the URL', () => {
  const js = read('home.js');
  const controller = read('script.js');
  assert.match(controller, /function setUrlParam\(k, v, s\)/, 'one helper writes query keys and keeps the hash');
  assert.match(controller, /u\.searchParams\.set\(k, v\)/);
  assert.match(controller, /history\.replaceState\(Object\.assign\(\{\}, history\.state, s\), '', u\.pathname \+ u\.search \+ u\.hash\)/);
  assert.match(js, /setUrlParam\('connect', tabs\[next\]\.dataset\.view, \{ connect: tabs\[next\]\.dataset\.view \}\)/, 'connect tabs write ?connect=');
  assert.match(js, /new URLSearchParams\(location\.search\)\.get\('connect'\)/, 'connect tabs restore from ?connect=');
  assert.match(js, /setUrlParam\('project', slugs\[i\], \{ spot: i \}\)/, 'project tabs write ?project=');
  assert.match(js, /new URLSearchParams\(location\.search\)\.get\('project'\)/, 'project tabs restore from ?project=');
  assert.match(js, /history\.state\.spot/, 'back from a project page keeps the chosen project when no URL parameter is present');
  assert.match(js, /setSpot\(active, false\)/);
  assert.match(js, /setUrlParam\('period', period, \{ period: period \}\)/, 'the period filter keeps the tab keys when it rewrites the URL');
});

test('print before scrolling loads every image and paints the dashboard with real figures', () => {
  const html = read('index.html');
  const imgs = html.match(/<img\b[^>]*>/g) || [];
  const lazy = imgs.filter((img) => /loading="lazy"/.test(img));
  assert.equal(lazy.length, imgs.length, 'every home image waits for approach instead of competing with the first screen');
  assert.ok(lazy.some((img) => /src="scenes\/footer-scene\.png(?:\?v=[0-9a-f]+)?"/.test(img)), 'the footer scene is among the lazy images');
  assert.match(read('tools/project-page.mjs'), /loading="lazy"/, 'the project page generator emits lazy images too');
  const js = read('home.js');
  assert.match(js, /window\.addEventListener\('beforeprint', paintForPrint\)/, 'printing before the section scrolls into view paints it first');
  assert.match(js, /function paintForPrint\(\) \{[\s\S]*?if \(inited\) return;[\s\S]*?applyBuilt\(FALLBACK, true\);[\s\S]*?paintDashboard\(false\);[\s\S]*?\}/, 'the print path uses live rows when present and the labelled snapshot otherwise, with no animation');
  assert.match(js, /if \(renderedFromSnapshot\) \{ renderedFromSnapshot = false; paintDashboard\(false\); \}/, 'when the live rows land after a snapshot print, the section repaints');
  const controller = read('script.js');
  assert.match(controller, /Start now, while the page loads/, 'the kits load before the load event so home.js has attached its print handler');
  assert.match(controller, /window\.addEventListener\('beforeprint', loadLazyForPrint\)/, 'the shared controller turns lazy images eager for print');
  assert.match(controller, /img\.loading = 'eager'/, 'the print path switches every lazy image to eager');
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
