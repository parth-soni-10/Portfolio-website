#!/usr/bin/env node
/**
 * Update sitemap.xml <lastmod> dates from the files' own history.
 *
 *   node tools/build-sitemap.mjs            write sitemap.xml
 *   node tools/build-sitemap.mjs --check    verify the committed dates; exit 1 if stale
 *
 * Every <lastmod> is the last commit date of the page's file, never the date
 * this list was edited. A file with uncommitted changes gets today's UTC date,
 * because the refresh workflow is about to commit it on this date. A clean
 * file keeps its last commit date, so a no-change refresh writes nothing.
 */

import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITEMAP = join(ROOT, 'sitemap.xml');

function defaultGit(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function pageFile(loc) {
  const path = new URL(loc).pathname;
  if (path === '/') return 'index.html';
  if (path.endsWith('.pdf')) return path.slice(1);
  if (path.endsWith('/')) return `${path.slice(1)}index.html`;
  return `${path.slice(1)}.html`;
}

export function buildSitemapXml({
  root = ROOT,
  today = new Date().toISOString().slice(0, 10),
  git = defaultGit,
} = {}) {
  const source = readFileSync(join(root, 'sitemap.xml'), 'utf8');
  let count = 0;
  const xml = source.replace(/<url>([\s\S]*?)<\/url>/g, (block) => {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
    if (!loc) throw new Error(`sitemap.xml has a <url> without <loc>: ${block.trim()}`);
    if (!/<lastmod>[^<]*<\/lastmod>/.test(block)) throw new Error(`sitemap.xml has no lastmod for ${loc}`);
    const file = pageFile(loc);
    if (!existsSync(join(root, file))) throw new Error(`sitemap.xml lists ${loc}, but ${file} does not exist`);
    let lastmod;
    let dirty = '';
    try {
      dirty = git(['status', '--porcelain', '--', file], root).trim();
    } catch (error) {
      throw new Error(`could not read git status for ${file}: ${error.message}`);
    }
    if (dirty) {
      lastmod = today;
    } else {
      try {
        lastmod = git(['log', '-1', '--format=%cs', '--', file], root).trim();
      } catch (error) {
        throw new Error(`could not read the last commit date for ${file}: ${error.message}`);
      }
      if (!lastmod) throw new Error(`no git history for ${file}; run with full git history`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod)) throw new Error(`bad lastmod ${lastmod} for ${file}`);
    count += 1;
    return block.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${lastmod}</lastmod>`);
  });
  if (!count) throw new Error('sitemap.xml lists no URLs');
  return { xml, count };
}

const main = async () => {
  const check = process.argv.includes('--check');
  try {
    const { xml, count } = buildSitemapXml();
    const current = readFileSync(SITEMAP, 'utf8');
    if (current === xml) {
      console.log(`sitemap.xml OK (${count} URLs)`);
      return 0;
    }
    if (check) {
      console.error('sitemap.xml is out of date - run node tools/build-sitemap.mjs');
      return 1;
    }
    await writeFile(SITEMAP, xml);
    console.log(`wrote sitemap.xml (${count} URLs)`);
    return 0;
  } catch (error) {
    console.error(`sitemap.xml left alone: ${error.message}`);
    return 1;
  }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main();
}
