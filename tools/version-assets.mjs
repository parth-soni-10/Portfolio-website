#!/usr/bin/env node
/**
 * Give every static asset one content version and refresh its references.
 *
 *   ESBUILD_BIN=esbuild node tools/version-assets.mjs
 *
 * 1. Minify the CSS/JS (requires esbuild on PATH or ESBUILD_BIN).
 * 2. Hash the served CSS, JS, fonts, images and manifest with any ?v= query
 *    removed, so the token is stable when only the token changes.
 * 3. Write assets-version.json, stamp the version into CSS font URLs, HTML
 *    asset URLs and site.webmanifest, rebuild project/proof pages and the
 *    sitemap. _headers promises a long immutable cache for those assets.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { versionCss, versionHtml, versionText } from './asset-version.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'], env: process.env, ...opts });
const minify = () => run(process.execPath, ['tools/minify-assets.mjs']);
const runText = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: process.env });

const isVersioned = (file) =>
  /\.(?:min\.css|min\.js|woff2|png|webp|jpe?g|svg|ico|webmanifest)$/i.test(file) &&
  !/^(?:tools|functions|tests|docs|node_modules|\.pages-dist|\.git)\//.test(file);

const tracked = runText('git', ['ls-files', '--cached', '--others', '--exclude-standard']);
const files = tracked.trim().split('\n').filter((f) => f && existsSync(f) && isVersioned(f)).sort();

const textExt = /\.(?:css|js|webmanifest)$/i;
const tokenOf = (file) => {
  const raw = readFileSync(file);
  if (textExt.test(file)) {
    const norm = raw.toString('utf8').replace(/\?v=[A-Za-z0-9._-]+/g, '');
    return createHash('sha256').update(norm).digest('hex');
  }
  return createHash('sha256').update(raw).digest('hex');
};
const versionOf = () => {
  const h = createHash('sha256');
  for (const file of files) h.update(`${file}:${tokenOf(file)}\n`);
  return h.digest('hex').slice(0, 12);
};

minify();
const v = versionOf();
writeFileSync('assets-version.json', `{\n  "v": "${v}"\n}\n`);

/* Font URLs inside CSS are one step removed from the HTML, so stamp the CSS
   sources too before the final minify pass. */
const cssSources = tracked.trim().split('\n').filter((f) => f.endsWith('.css') && !/\.min\.css$/.test(f) && !f.startsWith('tools/') && existsSync(f));
for (const file of cssSources) {
  const before = readFileSync(file, 'utf8');
  const after = versionCss(before, v);
  if (after !== before) writeFileSync(file, after);
}
minify();
if (versionOf() !== v) {
  console.error('asset version changed during the run; check that no new asset was added mid-build');
  process.exit(1);
}

/* Static pages carry asset URLs directly; the generated pages get the same
   treatment from versionHtml inside their builders, which run below. */
for (const file of tracked.trim().split('\n')) {
  if (!file.endsWith('.html') || file.startsWith('tools/')) continue;
  if (!existsSync(file)) continue;
  const before = readFileSync(file, 'utf8');
  const after = versionHtml(before, v);
  if (after !== before) writeFileSync(file, after);
}
const manifestBefore = readFileSync('site.webmanifest', 'utf8');
const manifestAfter = versionText(manifestBefore, v);
if (manifestAfter !== manifestBefore) writeFileSync('site.webmanifest', manifestAfter);

run(process.execPath, ['tools/build-projects.mjs']);
run(process.execPath, ['tools/build-proof.mjs']);
run(process.execPath, ['tools/build-sitemap.mjs']);

console.log(`asset version ${v} stamped into ${files.length} assets and their references`);
