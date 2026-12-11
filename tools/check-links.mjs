#!/usr/bin/env node
/**
 * Checks every external link this site publishes.
 *
 * Reads every HTML surface, collects the http(s) links in `href`, asks each
 * host for the page and fails on a response that is not a success.
 *
 * Some hosts answer a scripted request with a bot block instead of a page.
 * That is the host's choice, not a dead link. Each entry below names the
 * statuses that host returns to a script and why it does so, and only those
 * statuses are skipped: a 404 from the same host still fails the check. Never
 * widen an entry to "this host is fine" - the returned status is the evidence.
 *
 * CI does not run this: it needs the network, and the workflows here do not.
 * Run it by hand after changing a link: `node tools/check-links.mjs`.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const UA =
  'Mozilla/5.0 (compatible; parth-portfolio-link-check/1.0; +https://parth-portfolio-wb.pages.dev/)';
const TIMEOUT_MS = 15000;
const CONCURRENCY = 6;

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
      codes: [999],
      why: 'LinkedIn answers 999 to scripted requests on purpose; the profile opens in a browser.',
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

async function collect(list) {
  const links = new Map();
  for (const page of list) {
    let html;
    try {
      html = await readFile(path.join(ROOT, page), 'utf8');
    } catch {
      continue;
    }
    for (const match of html.matchAll(/\bhref="(https?:\/\/[^"]+)"/g)) {
      const url = match[1].replace(/&amp;/g, '&');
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

async function check(url) {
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
    const status = response.status;
    if (status >= 200 && status < 300) return { url, status, result: 'ok' };
    const allowed = allowEntry(url);
    if (allowed && allowed.codes.includes(status)) {
      return { url, status, result: 'skip', why: allowed.why };
    }
    return { url, status, result: 'fail', allowedHost: Boolean(allowed) };
  } catch (error) {
    return { url, status: error.name === 'AbortError' ? 'timeout' : 'error', result: 'fail' };
  } finally {
    clearTimeout(timer);
  }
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
    console.log(`     used on: ${[...links.get(r.url)].join(', ')}`);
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
