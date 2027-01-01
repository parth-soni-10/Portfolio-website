/**
 * Performance budgets for the home page.
 *
 * Measured on the live site before the speed pass (30 Dec 2026): 561 KiB
 * transferred on mobile Lighthouse with 1,720 ms TBT, and 572 KB in the
 * throttled browser profile. The easy weight to lose is the weight no visitor
 * needs before scrolling: the traffic chart pair and the dashboard store read
 * now wait until their section is near the viewport, and the below-fold images
 * no longer compete with the hero's stylesheet and fonts. All three font faces
 * stay preloaded because the hero uses them (Inter draws the big hero numbers).
 * These ceilings keep that from creeping back. Sizes are gzip (what the server
 * actually sends) unless noted.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url));
const gzipSize = (name) => gzipSync(read(name), { level: 9 }).length;
const size = (name) => read(name).length;
const KiB = 1024;

test('the first-screen shell stays inside its byte budget', () => {
  const shell = gzipSize('index.html') + gzipSize('style.css') + gzipSize('script.js') +
    size('fonts/dmsans.woff2') + size('fonts/dmsans-italic.woff2');
  assert.ok(shell <= 115 * KiB, `first-screen shell is ${(shell / KiB).toFixed(1)} KiB, budget 115 KiB`);
  assert.ok(gzipSize('style.css') <= 24 * KiB, `style.css gzip is ${(gzipSize('style.css') / KiB).toFixed(1)} KiB, budget 24 KiB`);
  assert.ok(gzipSize('script.js') <= 10 * KiB, `script.js gzip is ${(gzipSize('script.js') / KiB).toFixed(1)} KiB, budget 10 KiB`);
  assert.ok(gzipSize('gooey-nav.js') <= 5 * KiB, `gooey-nav.js gzip is ${(gzipSize('gooey-nav.js') / KiB).toFixed(1)} KiB, budget 5 KiB`);
});

test('the below-fold scripts and traffic JSON stay inside their byte budgets', () => {
  assert.ok(gzipSize('home.js') <= 16 * KiB, `home.js gzip is ${(gzipSize('home.js') / KiB).toFixed(1)} KiB, budget 16 KiB`);
  assert.ok(gzipSize('traffic-chart.js') <= 8 * KiB, `traffic-chart.js gzip is ${(gzipSize('traffic-chart.js') / KiB).toFixed(1)} KiB, budget 8 KiB`);
  assert.ok(gzipSize('weekly-chart.js') <= 8 * KiB, `weekly-chart.js gzip is ${(gzipSize('weekly-chart.js') / KiB).toFixed(1)} KiB, budget 8 KiB`);
  assert.ok(gzipSize('data/traffic.json') <= 1 * KiB, `traffic.json gzip is ${gzipSize('data/traffic.json')} bytes, budget 1 KiB`);
  // The weekly file is real data, so its gzip size moves with the digits. It was
  // 965 bytes on 31 Dec 2026 and the 07:17 UTC refresh that day wrote 1,026
  // bytes, so the old 1 KiB ceiling failed the scheduled job. 1.25 KiB leaves
  // room for a few refreshes without letting the file grow freely.
  assert.ok(gzipSize('data/traffic-weekly.json') <= 1.25 * KiB, `traffic-weekly.json gzip is ${gzipSize('data/traffic-weekly.json')} bytes, budget 1.25 KiB`);
});

test('font files stay inside their budgets and all three first-screen faces are preloaded', () => {
  assert.ok(size('fonts/dmsans.woff2') <= 38 * KiB, 'DM Sans regular stays under 38 KiB');
  assert.ok(size('fonts/dmsans-italic.woff2') <= 15 * KiB, 'DM Sans italic stays under 15 KiB');
  assert.ok(size('fonts/inter.woff2') <= 48 * KiB, 'Inter stays under 48 KiB');
  const html = read('index.html').toString('utf8');
  assert.match(html, /<link rel="preload" href="fonts\/dmsans\.woff2(?:\?v=[0-9a-f]+)?"/, 'the hero face is preloaded');
  assert.match(html, /<link rel="preload" href="fonts\/dmsans-italic\.woff2(?:\?v=[0-9a-f]+)?"/, 'the hero italic face is preloaded');
  assert.match(html, /<link rel="preload" href="fonts\/inter\.woff2(?:\?v=[0-9a-f]+)?"/, 'Inter (hero numbers and data face) stays preloaded; removing it delayed hero LCP in the profile');
});

test('charts and the dashboard store are requested only near their section', () => {
  const controller = read('script.js').toString('utf8');
  const home = read('home.js').toString('utf8');
  for (const marker of ["querySelector('[data-traffic-chart]')", "querySelector('[data-weekly-chart]')"]) {
    const at = controller.indexOf(marker);
    assert.ok(at !== -1, `${marker} loader exists`);
    const block = controller.slice(at, at + 1400);
    assert.match(block, /IntersectionObserver/, 'the chart script waits for its section to come near the viewport');
    assert.match(block, /rootMargin: '800px 0px'/, 'the chart script starts one screen ahead of its section');
    assert.match(block, /script\.src = '\/(?:traffic|weekly)-chart\.min\.js'/, 'the drawing code is inserted after the intersection');
  }
  const storeAt = home.indexOf('const whenNear = () => whenIdle(ensureData);');
  assert.ok(storeAt !== -1, 'the dashboard store read is gated by whenNear');
  const storeBlock = home.slice(storeAt, storeAt + 500);
  assert.match(storeBlock, /IntersectionObserver/, 'the store read waits for the dashboard section');
  assert.match(storeBlock, /rootMargin: '800px 0px'/, 'the store read starts one screen ahead of the dashboard');
  assert.doesNotMatch(home, /addEventListener\('load', \(\) => whenIdle\(ensureData\)/, 'the store read no longer starts on load');
  assert.match(home, /window\.addEventListener\('beforeprint', paintForPrint\)/, 'print still paints the dashboard before any scroll');
  assert.match(home, /\{ threshold: 0\.05 \}/, 'the dashboard paints from a small visible slice, so a shifted anchor scroll still fills it');
});

test('every home image is low priority and lazy; the print path turns them eager', () => {
  const html = read('index.html').toString('utf8');
  const imgs = html.match(/<img\b[^>]*>/g) || [];
  assert.ok(imgs.length >= 19, 'home page images are present');
  for (const img of imgs) {
    assert.match(img, /fetchpriority="low"/, `below-fold image is low priority: ${img.slice(0, 80)}`);
    assert.match(img, /loading="lazy"/, `below-fold image waits until near: ${img.slice(0, 80)}`);
    assert.match(img, /decoding="async"/, `below-fold image decodes off the main paint: ${img.slice(0, 80)}`);
  }
  const controller = read('script.js').toString('utf8');
  assert.match(controller, /window\.addEventListener\('beforeprint', loadLazyForPrint\)/, 'print turns lazy images eager before the snapshot');
  assert.match(controller, /img\.loading = 'eager'/, 'the print path switches the loading mode');
});

test('the images a 1x desktop loads stay inside their byte budget', () => {
  const html = read('index.html').toString('utf8');
  const root = new URL('..', import.meta.url);
  let total = 0;
  let picked = 0;
  for (const picture of html.match(/<picture>[\s\S]*?<\/picture>/g) || []) {
    const srcset = picture.match(/srcset="([^"]+)"/);
    if (!srcset || !srcset[1].includes('w,')) continue;
    const candidates = srcset[1].split(',').map((part) => part.trim().split(/\s+/));
    if (!candidates.every((part) => part.length === 2 && /^\d+w$/.test(part[1]))) continue;
    // What a 1x desktop screen needs: 630px project media, 444px certificate media.
    const need = picture.includes('project-') ? 630 : 444;
    const fit = candidates
      .map(([url, width]) => ({ url, width: Number(width.slice(0, -1)) }))
      .filter((c) => c.width >= need)
      .sort((a, b) => a.width - b.width)[0];
    assert.ok(fit, 'each picture has a WebP candidate wide enough for its slot');
    total += statSync(new URL(fit.url, root)).size;
    picked += 1;
  }
  assert.equal(picked, 17, 'all 11 project and 6 certificate pictures are counted');
  assert.ok(total <= 220 * KiB, `1x desktop images are ${(total / KiB).toFixed(1)} KiB, budget 220 KiB`);
});
