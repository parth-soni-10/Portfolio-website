#!/usr/bin/env node
/**
 * Does every published page actually answer, and does it still look like a page?
 *
 * The file checks would all pass while the live site served a blank shell: a
 * deploy that drops the upload, a host that answers 200 with an empty body, an
 * asset that 404s only in production. This reads the pages the sitemap
 * publishes, one by one, and asks four things of each:
 *
 *   - the status is 200
 *   - the body is a plausible size (a page is not a stub, not a megabyte)
 *   - its <title> is there and says something
 *   - every same-origin asset it loads - stylesheet, script, image - answers 200
 *
 * It also probes the routes the sitemap cannot list: `/api/medium` and
 * `/api/contributions` must answer valid JSON with `noindex`, `/index.md` must
 * answer Markdown, and an unknown path must answer a real 404 page.
 *
 * Every failure names the page's URL and what was wrong with it, so a red run
 * says which page to open.
 *
 *   node tools/check-live.mjs                       # the live site
 *   node tools/check-live.mjs --base http://127.0.0.1:8788/
 */
import { readFileSync } from 'node:fs';

const LIVE = 'https://parth-portfolio-wb.pages.dev/';
const argBase = process.argv.indexOf('--base');
const BASE = (argBase > -1 ? process.argv[argBase + 1] : LIVE).replace(/\/?$/, '/');

/* A page is between these bytes. The largest one is about 97 KB and the
   smallest about 10 KB; a body outside this range is a stub, an error page
   wearing a 200, or something that grew by an order of magnitude. */
const PAGE_MIN = 3000;
const PAGE_MAX = 600_000;
/* Assets are smaller than pages but never empty: a 0-byte CSS or image is a
   broken deploy, not a small file. */
const ASSET_MIN = 200;
const ASSET_MAX = 4_000_000;

const origin = new URL(BASE).origin;
const problems = [];

const fetchOnce = async (url, attempts = 3) => {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow', headers: { 'cache-control': 'no-cache' } });
      const body = Buffer.from(await res.arrayBuffer());
      return { res, body };
    } catch (error) {
      lastError = error;
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastError;
};

const sitemap = readFileSync('sitemap.xml', 'utf8');
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
if (!pages.length) {
  console.error('\nsitemap.xml lists no pages - nothing to check\n');
  process.exit(1);
}

/* Assets are shared between pages, so each one is fetched once and its result
   is remembered: the same broken stylesheet is reported once, not 17 times. */
const assetSeen = new Map();
const assetsOf = (html) => {
  const found = new Set();
  for (const m of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) found.add(m[1]);
  for (const m of html.matchAll(/<script\b[^>]*src="([^"]+)"/g)) found.add(m[1]);
  for (const m of html.matchAll(/<img\b[^>]*src="([^"]+)"/g)) found.add(m[1]);
  for (const m of html.matchAll(/<source\b[^>]*srcset="([^" ]+)/g)) found.add(m[1]);
  return [...found].filter((href) => {
    if (/^(data:|mailto:|#)/.test(href)) return false;
    try {
      return new URL(href, BASE).origin === origin;
    } catch {
      return false;
    }
  });
};

const titleOf = (html) => (html.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] || '').trim();

console.log(`\n${pages.length} published pages at ${BASE}\n`);

const results = await Promise.all(
  pages.map(async (listed) => {
    const path = new URL(listed).pathname;
    const url = BASE.replace(/\/$/, '') + path;
    const row = { url, status: null, bytes: 0, title: '', problems: [] };

    let res;
    let body;
    try {
      ({ res, body } = await fetchOnce(url));
    } catch (error) {
      row.problems.push(`could not be fetched (${error.message})`);
      return row;
    }
    row.status = res.status;
    row.bytes = body.length;

    if (res.status !== 200) row.problems.push(`answered ${res.status}, not 200`);
    if (body.length < PAGE_MIN) row.problems.push(`body is ${body.length} B, below the ${PAGE_MIN} B floor`);
    if (body.length > PAGE_MAX) row.problems.push(`body is ${body.length} B, above the ${PAGE_MAX} B ceiling`);

    // The sitemap also lists the CV, which is a file rather than a page: it has
    // no title and no assets. What can be said about it is that it is a PDF and
    // that it is not empty, so that is what is checked.
    if (/\.pdf$/.test(path)) {
      if (!body.subarray(0, 5).toString('latin1').startsWith('%PDF-')) row.problems.push('is not a PDF (no %PDF- header)');
      row.title = `PDF, ${Math.round(body.length / 1024)} KB`;
      return row;
    }

    const html = body.toString('utf8');
    row.title = titleOf(html);
    if (!row.title) row.problems.push('has no <title>');
    else if (row.title.length < 5) row.problems.push(`title is too short: "${row.title}"`);
    else if (row.title.length > 120) row.problems.push(`title is ${row.title.length} characters`);

    if (res.status === 200) {
      for (const href of assetsOf(html)) {
        const assetUrl = new URL(href, url).href;
        if (!assetSeen.has(assetUrl)) assetSeen.set(assetUrl, null);
        if (!assetSeen.get(assetUrl)) {
          const entry = { url: assetUrl, problems: [] };
          try {
            const asset = await fetchOnce(assetUrl);
            if (asset.res.status !== 200) entry.problems.push(`answered ${asset.res.status}`);
            if (asset.body.length < ASSET_MIN) entry.problems.push(`is ${asset.body.length} B, which is empty`);
            if (asset.body.length > ASSET_MAX) entry.problems.push(`is ${asset.body.length} B, which is too big`);
          } catch (error) {
            entry.problems.push(`could not be fetched (${error.message})`);
          }
          assetSeen.set(assetUrl, entry);
          if (entry.problems.length) row.problems.push(...entry.problems.map((p) => `${href} ${p}`.replace(/^(?=\S+\s)/, '$&asset ')));
        }
      }
    }
    return row;
  }),
);

results.sort((a, b) => a.url.localeCompare(b.url));
for (const row of results) {
  const ok = row.problems.length === 0;
  const size = String(row.bytes).padStart(7);
  const status = String(row.status ?? '---').padStart(3);
  const title = row.title.length > 58 ? `${row.title.slice(0, 55)}...` : row.title;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${status} ${size} B  ${row.url}`);
  console.log(`        ${title || '(no title)'}`);
  for (const p of row.problems) console.log(`        -> ${p}`);
}

/* An asset that only page X loads is reported under X, but a stylesheet used
   by every page must still be checked once. */
const brokenAssets = [...assetSeen.values()].filter((a) => a && a.problems.length);
for (const asset of brokenAssets) {
  if (!results.some((row) => row.problems.some((p) => p.includes(asset.url.replace(origin, '')) || p.includes(asset.url)))) {
    problems.push(`${asset.url}: ${asset.problems.join(', ')}`);
  }
}

/* The routes the sitemap cannot list: the Functions, the Markdown alias and
   the branded 404. Each must answer with the right status and a real body. */
const routeResults = [];
async function checkRoute(label, path, test) {
  const url = BASE.replace(/\/$/, '') + path;
  const row = { label, url, status: null, bytes: 0, problems: [] };
  let res;
  let body;
  try {
    ({ res, body } = await fetchOnce(url));
  } catch (error) {
    row.problems.push(`could not be fetched (${error.message})`);
    routeResults.push(row);
    return;
  }
  row.status = res.status;
  row.bytes = body.length;
  try {
    await test(res, body, row);
  } catch (error) {
    row.problems.push(`check failed (${error.message})`);
  }
  routeResults.push(row);
}

const expect = (row, condition, message) => {
  if (!condition) row.problems.push(message);
};
const isJson = (res) => /^application\/json/i.test(res.headers.get('content-type') || '');
const noindex = (res) => /noindex/i.test(res.headers.get('x-robots-tag') || '');

await Promise.all([
  checkRoute('/api/medium', '/api/medium', (res, body, row) => {
    expect(row, res.status === 200, `answered ${res.status}, not 200`);
    expect(row, isJson(res), `content-type is ${res.headers.get('content-type') || '(missing)'}, not JSON`);
    expect(row, noindex(res), 'is missing X-Robots-Tag: noindex');
    let data;
    try {
      data = JSON.parse(body.toString('utf8'));
    } catch {
      row.problems.push('body is not valid JSON');
      return;
    }
    const items = data && data.items;
    const valid = Array.isArray(items) && items.length > 0 && items.every((item) =>
      item &&
      typeof item.title === 'string' && item.title.trim() &&
      typeof item.link === 'string' && /^https?:\/\//.test(item.link));
    expect(row, valid, 'body is not { items: [...] } with a title and link for each item');
  }),
  checkRoute('/api/contributions', '/api/contributions', (res, body, row) => {
    expect(row, res.status === 200, `answered ${res.status}, not 200`);
    expect(row, isJson(res), `content-type is ${res.headers.get('content-type') || '(missing)'}, not JSON`);
    expect(row, noindex(res), 'is missing X-Robots-Tag: noindex');
    let data;
    try {
      data = JSON.parse(body.toString('utf8'));
    } catch {
      row.problems.push('body is not valid JSON');
      return;
    }
    const days = data && data.contributions;
    const valid = Array.isArray(days) && days.length > 0 && days.every((day) =>
      day &&
      typeof day.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day.date) &&
      typeof day.count === 'number' && Number.isFinite(day.count) && day.count >= 0);
    expect(row, valid, 'body is not { contributions: [...] } with a date and count for each day');
  }),
  checkRoute('/index.md', '/index.md', (res, body, row) => {
    expect(row, res.status === 200, `answered ${res.status}, not 200`);
    expect(row, /^text\/markdown/i.test(res.headers.get('content-type') || ''), `content-type is ${res.headers.get('content-type') || '(missing)'}, not Markdown`);
    expect(row, noindex(res), 'is missing X-Robots-Tag: noindex');
    const text = body.toString('utf8');
    expect(row, text.length > 1000, `body is ${text.length} B, too small for the Markdown home page`);
    expect(row, text.startsWith('# Parth Soni'), 'body does not start with the Parth Soni heading');
  }),
  checkRoute('unknown path', '/__live-check-missing-page__', (res, body, row) => {
    expect(row, res.status === 404, `answered ${res.status}, not 404`);
    const html = body.toString('utf8');
    expect(row, html.length > 200, `body is ${html.length} B, which is empty`);
    expect(row, /Page not found|404/.test(html), 'body does not look like the branded 404 page');
  }),
]);

console.log('\nRoute probes not listed in the sitemap\n');
for (const row of routeResults) {
  const ok = row.problems.length === 0;
  const size = String(row.bytes).padStart(7);
  const status = String(row.status ?? '---').padStart(3);
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${status} ${size} B  ${row.label} (${row.url})`);
  for (const p of row.problems) console.log(`        -> ${p}`);
}

const failed = results.filter((row) => row.problems.length);
const failedRoutes = routeResults.filter((row) => row.problems.length);
const totalAssets = [...assetSeen.keys()].length;

console.log(`\n${results.length} pages, ${totalAssets} assets: ${results.length - failed.length} pages ok, ${failed.length} failed`);
for (const row of failed) console.log(`  ${row.url}: ${row.problems.join('; ')}`);
for (const p of problems) console.log(`  ${p}`);
console.log(`${routeResults.length} route probes: ${routeResults.length - failedRoutes.length} ok, ${failedRoutes.length} failed`);
for (const row of failedRoutes) console.log(`  ${row.label} (${row.url}): ${row.problems.join('; ')}`);

const ok = failed.length === 0 && problems.length === 0 && failedRoutes.length === 0;
console.log(`\n${ok ? 'every published page, its assets and the route probes answer' : 'the live site has the failures above'}\n`);
process.exit(ok ? 0 : 1);
