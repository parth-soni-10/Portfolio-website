#!/usr/bin/env node
/**
 * Build the portfolio's project pages from the panels on the home page.
 *
 *   node tools/build-projects.mjs            write projects/<slug>/index.html
 *   node tools/build-projects.mjs --check    verify the committed pages match, exit 1 if not
 *
 * The home page already carries every project's title, status badge, image,
 * description, stack tags and links — the `#projects` panels. A project page
 * that retyped any of that would be a second copy of the same content, free to
 * drift the moment the panel changes, which is exactly the failure the
 * dashboard section was rewritten to remove. So the panels are the source and
 * these pages are generated: edit index.html, run this tool.
 *
 * The CSP is copied out of index.html rather than written here, because the
 * policy exists twice (meta + _headers) and a third hand-kept copy inside this
 * file would be a third thing to forget. `tools/check-headers.mjs` keeps the
 * first two in step; this keeps every project page on the same string.
 *
 * Slugs are keyed by the panel's own id, not by its position: the panels are
 * numbered in display order but their ids are not sequential, and a slug is a
 * URL someone may have linked to. Adding a project means adding its panel and
 * one line to SLUGS in project-copy.mjs.
 *
 * The exceptions to "everything comes from the panel" are PROJECT_META and
 * CASE_STUDIES in project-copy.mjs: every project page carries a complete search description,
 * structured data and a short case study (question, contribution, source,
 * method, evidence, limitations) that would be repetitive on the home page.
 * They are hand-written here - once, in the generator, so the page and the
 * panel still cannot disagree about the facts they share. Every number in a
 * case study is one the panel already publishes, and the precision figure is
 * attributed to its own evaluation.
 */

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { SITE } from './site-meta.mjs';
import { readProjects } from './project-panels.mjs';
import contracts from '../site-contracts.js';
import { ROOT, readIfExists } from './file-text.mjs';
import { loadChart } from './project-charts.mjs';
import { page } from './project-page.mjs';

export { loadChart };

const PANEL = contracts.panelClasses;
const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Every generated page, keyed by workspace-relative path. */
export const buildAll = async () => {
  const index = await readFile(new URL('index.html', ROOT), 'utf8');
  const csp = index.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
  const referrer = index.match(/<meta\s+name="referrer"\s+content="([^"]+)"/i)?.[1];
  if (!csp || !referrer) throw new Error('index.html has no meta CSP / referrer to copy');

  const projects = readProjects(index);

  const charts = new Map();
  for (const project of projects) charts.set(project.slug, await loadChart(project.slug));

  const pages = new Map();
  projects.forEach((project, i) => {
    const previous = projects[(i - 1 + projects.length) % projects.length];
    const next = projects[(i + 1) % projects.length];
    pages.set(
      `projects/${project.slug}/index.html`,
      page({ project, previous, next, csp, referrer, chart: charts.get(project.slug) }),
    );
  });
  return { pages, projects, csp, referrer, charts };
};

const sitemapProblems = async (projects) => {
  const sitemap = (await readIfExists('sitemap.xml')) ?? '';
  const problems = [];
  const expected = projects.map((project) => `${SITE}/projects/${project.slug}/`);
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1].trim())
    .filter((loc) => loc.startsWith(`${SITE}/projects/`));
  for (const url of expected) {
    if (!listed.includes(url)) problems.push(`sitemap.xml is missing ${new URL(url).pathname}`);
  }
  for (const url of listed) {
    if (!expected.includes(url)) problems.push(`sitemap.xml lists ${new URL(url).pathname}, which has no project panel`);
  }
  for (const url of new Set(listed.filter((value, index) => listed.indexOf(value) !== index))) {
    problems.push(`sitemap.xml lists ${new URL(url).pathname} more than once`);
  }
  const known = listed.filter((url) => expected.includes(url));
  const wanted = expected.filter((url) => listed.includes(url));
  if (known.join('\n') !== wanted.join('\n')) {
    problems.push('sitemap.xml lists the project pages in a different order from the panels in index.html');
  }
  return problems;
};

const main = async () => {
  const check = process.argv.includes('--check');
  const { pages, projects, csp } = await buildAll();
  const problems = [];

  const stale = [];
  for (const [path, content] of pages) {
    const onDisk = await readIfExists(path);
    if (onDisk === content) continue;
    if (check) stale.push(path);
    else {
      await mkdir(new URL(path.replace(/index\.html$/, ''), ROOT), { recursive: true });
      await writeFile(new URL(path, ROOT), content);
    }
  }

  if (check) {
    for (const path of stale) problems.push(`${path} is out of date — run node tools/build-projects.mjs`);
    problems.push(...(await sitemapProblems(projects)));

    // Both published totals must agree with the panels they count, or the page
    // contradicts itself the moment a project is added or removed.
    const home = await readIfExists('index.html');
    const heading = home?.match(new RegExp(`<span class="${escapePattern(PANEL.countLabel)}">(\\d+) works<\\/span>`))?.[1];
    const footer = home?.match(new RegExp(`<div class="${escapePattern(PANEL.countNum)}" data-project-count>(\\d+)<\\/div>`))?.[1];
    if (heading !== String(projects.length)) {
      problems.push(`index.html heading says "${heading ?? '(missing)'} works" for ${projects.length} project panels`);
    }
    if (footer !== String(projects.length).padStart(2, '0')) {
      problems.push(`index.html footer says "${footer ?? '(missing)'} Projects" for ${projects.length} project panels`);
    }

    // A generated page whose CSP meta differs from index.html would enforce an
    // intersection with _headers on that path only, so re-read every page
    // rather than trusting the build we just did.
    for (const project of projects) {
      const path = `projects/${project.slug}/index.html`;
      const onDisk = await readIfExists(path);
      if (!onDisk) {
        problems.push(`${path} does not exist`);
        continue;
      }
      const pageCsp = onDisk.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
      if (pageCsp !== csp) problems.push(`${path} carries a different CSP from index.html`);
      const canonical = onDisk.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if (canonical !== `${SITE}/projects/${project.slug}/`) {
        problems.push(`${path} canonical is ${canonical ?? '(missing)'}`);
      }
      for (const src of onDisk.matchAll(/(?:href|src)="(\/[^"]+)"/g)) {
        const target = src[1].split('#')[0];
        if (target.startsWith('/projects/')) continue;
        if (target === '/') continue;
        if (!existsSync(new URL(`.${target}`, ROOT))) problems.push(`${path} links ${src[1]}, which does not exist`);
      }
    }
  }

  // A project that disappears from index.html should not leave a page behind.
  const dir = new URL('projects/', ROOT);
  if (existsSync(dir)) {
    const present = await readdir(dir, { withFileTypes: true });
    const expected = new Set(projects.map((project) => project.slug));
    for (const entry of present) {
      if (!entry.isDirectory()) continue;
      if (expected.has(entry.name)) continue;
      const message = `projects/${entry.name}/ has no panel in index.html`;
      if (check) problems.push(message);
      else {
        await rm(new URL(`${entry.name}/`, dir), { recursive: true, force: true });
        console.log(`removed ${message.slice(0, -' has no panel in index.html'.length)}`);
      }
    }
  }

  if (!check) {
    for (const [path] of pages) console.log(`wrote ${path}`);
    // A page the sitemap does not list is a page search engines are not told
    // about, so a short sitemap is a failure in write mode too, not a warning.
    problems.push(...(await sitemapProblems(projects)));
  }

  if (problems.length) {
    console.error(`\nproject pages FAILED (${problems.length} problem${problems.length === 1 ? '' : 's'})`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  if (check) console.log(`project pages OK (${pages.size} pages: ${projects.map((p) => p.slug).join(', ')})`);
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
