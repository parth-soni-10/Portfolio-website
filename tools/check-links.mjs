#!/usr/bin/env node
/**
 * Checks every external link this site publishes.
 *
 * Reads every HTML surface, collects the http(s) links in `href`, asks each
 * host for the page and fails when the final status is not 200.
 *
 * This is the one check that sees a link leaving the site. `check-live` reads
 * the sitemap's own pages and the files they load, so a dead address in the
 * "Things I built" block passed every job. This job runs in CI (a separate job
 * in check.yml, because it needs the network and the rest does not).
 *
 * A slow or unsteady host gets two more tries, each with a short time limit, and
 * only the last answer is judged: one request that timed out is not a dead link.
 *
 * The site's own origin is skipped: `check-live` already opens every page the
 * sitemap publishes, and those pages answer from this deployment, not from the
 * host an outside link points at.
 *
 * Some hosts answer a scripted request with a bot block instead of a page.
 * That is the host's choice, not a dead link. Each entry below names the
 * statuses that host returns to a script and why it does so, and only those
 * statuses are skipped. LinkedIn's edge sometimes answers 404 instead of its
 * usual 999, so both are listed for that host; a 404 from any other host still
 * fails the check. Never widen an entry to "this host is fine" - the returned
 * status is the evidence.
 *
 * A <link> whose rel is preconnect, dns-prefetch or prefetch is a browser
 * hint, not a page the visitor opens. The hint host may rate-limit the runner,
 * and a failed hint is not a dead page link, so those links are skipped. Every
 * ordinary link (anchors, stylesheets, anything else) is still checked.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const UA =
  'Mozilla/5.0 (compatible; parth-portfolio-link-check/1.0; +https://parth-portfolio-wb.pages.dev/)';
const TIMEOUT_MS = 10000;
const ATTEMPTS = 3;
const CONCURRENCY = 6;
const SITE_ORIGIN = 'https://parth-portfolio-wb.pages.dev';

const BOT_BLOCKED = new Map([
  [
    'medium.com',
    {
      codes: [403, 429],
      why: 'Medium answers 403/429 to non-browser requests (Cloudflare challenge); the article opens in a browser.',
    },
  ],
  [
    'www.linkedin.com',
    {
      codes: [999, 404],
      why: 'LinkedIn answers 999, or sometimes 404, to scripted requests on purpose; the profile opens in a browser.',
    },
  ],
]);

const PAGES = ['index.html', 'privacy.html', '404.html', 'analysis/index.html', 'proof/index.html'];

async function pages() {
  const list = [...PAGES];
  for (const entry of await readdir(path.join(ROOT, 'projects'), { withFileTypes: true })) {
    if (entry.isDirectory()) list.push(`projects/${entry.name}/index.html`);
  }
  return list;
}

const SKIP_REL = new Set(['preconnect', 'dns-prefetch', 'prefetch']);

/** The external http(s) page links in one page's HTML, in page order. */
export function externalLinks(html, origin = SITE_ORIGIN) {
  const urls = new Set();
  for (const match of html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)\bhref="(https?:\/\/[^"]+)"([^>]*)>/g)) {
    const tag = match[1].toLowerCase();
    if (tag === 'link') {
      const attrs = `${match[2]} ${match[4]}`;
      const rel = attrs.match(/\brel="([^"]*)"/i);
      const values = rel ? rel[1].toLowerCase().split(/\s+/) : [];
      if (values.some((value) => SKIP_REL.has(value))) continue;
    }
    const url = match[3].replace(/&amp;/g, '&');
    if (url.startsWith(origin)) continue;
    urls.add(url);
  }
  return [...urls];
}

async function collect(list) {
  const links = new Map();
  for (const page of list) {
    let html;
    try {
      html = await readFile(path.join(ROOT, page), 'utf8');
    } catch {
      continue;
    }
    for (const url of externalLinks(html)) {
      if (!links.has(url)) links.set(url, new Set());
      links.get(url).add(page);
    }
  }
  return links;
}

function allowEntry(url) {
  const host = new URL(url).host;
  for (const [domain, entry] of BOT_BLOCKED) {
    if (host === domain || host.endsWith(`.${domain}`)) return entry;
  }
  return null;
}

/** One request, with a short time limit. Returns the status, or how it ended. */
async function attempt(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,*/*' },
      signal: controller.signal,
    });
    // The status is all this check needs; do not download the body.
    if (response.body) await response.body.cancel().catch(() => {});
    return response.status;
  } catch (error) {
    return error.name === 'AbortError' ? 'timeout' : 'error';
  } finally {
    clearTimeout(timer);
  }
}

/** Judge one answered status for one URL. */
export function verdict(url, status) {
  if (status === 200) return { result: 'ok' };
  const allowed = allowEntry(url);
  if (allowed && allowed.codes.includes(status)) {
    return { result: 'skip', why: allowed.why };
  }
  return { result: 'fail', allowedHost: Boolean(allowed) };
}

/** The first answer that is final; a timeout, a 429 or a 5xx gets two retries. */
async function check(url) {
  let status = null;
  let tries = 0;
  for (let n = 1; n <= ATTEMPTS; n++) {
    tries = n;
    status = await attempt(url);
    const final = typeof status === 'number' && status !== 429 && status < 500;
    if (final) break;
    if (n < ATTEMPTS) await new Promise((r) => setTimeout(r, 500 * n));
  }
  return { url, status, tries, ...verdict(url, status) };
}

async function pool(items, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, run));
  return results;
}

async function main() {
  const list = await pages();
  const links = await collect(list);
  const results = await pool([...links.keys()].sort(), check);

  const failed = results.filter((r) => r.result === 'fail');
  const skipped = results.filter((r) => r.result === 'skip');
  const ok = results.filter((r) => r.result === 'ok');

  for (const r of results) {
    const mark = r.result === 'ok' ? 'OK  ' : r.result === 'skip' ? 'SKIP' : 'FAIL';
    console.log(`${mark} ${String(r.status).padEnd(5)} ${r.url}`);
    if (r.why) console.log(`     ${r.why}`);
    if (r.result === 'fail') {
      console.log(`     after ${r.tries} ${r.tries === 1 ? 'try' : 'tries'}, used on: ${[...links.get(r.url)].join(', ')}`);
      if (r.allowedHost) {
        console.log('     allow-listed host, but this status is not its bot block - the link is broken.');
      }
    }
  }

  console.log(
    `\n${results.length} external links in ${list.length} pages: ` +
      `${ok.length} answered, ${skipped.length} skipped as bot blocks, ${failed.length} failed.`,
  );

  if (failed.length) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
