#!/usr/bin/env node
/**
 * Does every internal link and asset on every published page exist?
 *
 * A page can ship with a stylesheet, script, image, project link or PDF that
 * no longer exists: the HTML is valid, the tests that read the source pass, and
 * the visitor meets a 404. This reads every published HTML page, resolves each
 * internal href, src, srcset and data-chart against the repository, and fails
 * when the target file is missing - or when a #fragment names an id the target
 * page does not have.
 *
 * It also reads the same-origin file links in llms.txt and the agent documents
 * (the resume PDF, the CV, the sitemap) so a linked file cannot be deleted and
 * turn a published link into a 404.
 *
 * External URLs (http, https, mailto, tel, data) are not fetched here; the
 * links job checks outside addresses and check-live checks the deployed pages.
 *
 *   node tools/check-internal-links.mjs
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { HOME_MARKDOWN, PRIVACY_MARKDOWN, MARKDOWN_ALIASES } from '../functions/_agent-docs.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Every published HTML page: the root pages, the analysis and proof pages, and each project page. */
export const publishedPages = (root = ROOT) => {
  const pages = ['index.html', 'privacy.html', '404.html', 'analysis/index.html', 'proof/index.html'];
  const projects = join(root, 'projects');
  if (existsSync(projects)) {
    for (const entry of readdirSync(projects, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory() && existsSync(join(projects, entry.name, 'index.html'))) {
        pages.push(`projects/${entry.name}/index.html`);
      }
    }
  }
  return pages.filter((page) => existsSync(join(root, page)));
};

const isExternal = (url) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

const decode = (text) =>
  text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Resolve one internal URL from `page` to a repo-relative file path, or null when nothing exists. */
function resolve(root, page, url) {
  const raw = url.split(/[?#]/)[0];
  if (!raw) return { file: page };
  let decoded;
  try {
    decoded = decodeURIComponent(decode(raw));
  } catch {
    decoded = decode(raw);
  }
  const relative = decoded.startsWith('/')
    ? decoded.slice(1)
    : posix.normalize(posix.join(posix.dirname(page), decoded));
  if (relative.startsWith('..') || relative.startsWith('/')) return null;

  const candidates = [];
  if (relative === '' || relative.endsWith('/')) {
    candidates.push(`${relative}index.html`);
  } else if (posix.extname(relative)) {
    candidates.push(relative);
  } else {
    candidates.push(relative, `${relative}.html`, `${relative}/index.html`);
  }
  for (const candidate of candidates) {
    const full = join(root, candidate);
    if (existsSync(full) && statSync(full).isFile()) return { file: candidate };
  }
  return null;
}

/** Every broken internal link across the published pages. */
export function checkInternalLinks(root = ROOT) {
  const pages = publishedPages(root);
  const problems = [];
  let links = 0;

  const stylesheets = new Set();
  for (const page of pages) {
    const html = readFileSync(join(root, page), 'utf8');
    for (const match of html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) {
      const value = decode(match[1]).trim();
      if (!isExternal(value) && !value.startsWith('#')) stylesheets.add(value.replace(/^\//, ''));
    }
    for (const match of html.matchAll(/\b(href|src|srcset|data-chart)="([^"]+)"/g)) {
      const attr = match[1];
      const value = decode(match[2]).trim();
      if (!value || value.startsWith('#')) continue;
      let urls = [value];
      if (attr === 'srcset') {
        urls = value.split(',').map((part) => part.trim().split(/\s+/)[0]).filter(Boolean);
      }
      for (const url of urls) {
        if (!url || url.startsWith('#') || isExternal(url)) continue;
        links += 1;
        // /index.md and /privacy.md are Markdown aliases served by the Pages middleware, not files.
        if (MARKDOWN_ALIASES.has(decode(url.split(/[?#]/)[0]))) continue;
        const target = resolve(root, page, url);
        if (!target) {
          problems.push(`${page}: ${attr}="${url}" does not exist`);
          continue;
        }
        const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
        if (!hash || !target.file.endsWith('.html')) continue;
        const targetHtml = readFileSync(join(root, target.file), 'utf8');
        const escaped = hash.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!new RegExp(`\\bid="${escaped}"|\\bname="${escaped}"`).test(targetHtml)) {
          problems.push(`${page}: ${attr}="${url}" names #${hash}, which ${target.file} does not have`);
        }
      }
    }
  }
  for (const sheet of stylesheets) {
    if (!existsSync(join(root, sheet))) continue;
    const css = readFileSync(join(root, sheet), 'utf8');
    for (const match of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
      const url = match[1].trim();
      if (!url || url.startsWith('#') || isExternal(url)) continue;
      links += 1;
      if (!resolve(root, sheet, url)) problems.push(`${sheet}: url(${url}) does not exist`);
    }
  }
  return { pages, links, problems };
}

/** Same-origin file links in llms.txt and the agent documents must exist in the repository. */
export function checkLinkedFiles(root = ROOT) {
  const origin = 'https://parth-portfolio-wb.pages.dev';
  const surfaces = [
    ['llms.txt', readFileSync(join(root, 'llms.txt'), 'utf8')],
    ['functions/_agent-docs.js', `${HOME_MARKDOWN}\n${PRIVACY_MARKDOWN}`],
  ];
  const problems = [];
  let links = 0;
  for (const [where, text] of surfaces) {
    for (const match of text.matchAll(/https:\/\/parth-portfolio-wb\.pages\.dev(\/[^\s)\]]*)?/g)) {
      const url = match[0].replace(/[.,;:]+$/, '');
      const path = new URL(url).pathname;
      if (MARKDOWN_ALIASES.has(path)) continue;
      links += 1;
      const last = path.split('/').pop() ?? '';
      if (last.includes('.')) {
        if (!existsSync(join(root, path.slice(1))) || !statSync(join(root, path.slice(1))).isFile()) {
          problems.push(`${where}: links ${url}, but ${path.slice(1)} does not exist`);
        }
      } else if (!resolve(root, 'index.html', path)) {
        problems.push(`${where}: links ${url}, which is not a published page`);
      }
    }
  }
  return { links, problems };
}

const main = () => {
  const { pages, links, problems } = checkInternalLinks();
  const files = checkLinkedFiles();
  const all = [...problems, ...files.problems];
  if (all.length) {
    console.error(`\ninternal link check FAILED (${all.length} problem${all.length === 1 ? '' : 's'})`);
    for (const problem of all) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `internal link check OK (${pages.length} pages, ${links} page links, ${files.links} agent file links)`,
  );
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
}
