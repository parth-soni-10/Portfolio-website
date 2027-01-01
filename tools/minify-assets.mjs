#!/usr/bin/env node
/**
 * Build the minified copies the pages serve.
 *
 *   ESBUILD_BIN=esbuild node tools/minify-assets.mjs
 *
 * Source .css and .js files stay readable for tests and tools; every page
 * loads <name>.min.css / <name>.min.js. Requires esbuild on PATH (or pointed
 * to by ESBUILD_BIN); it is a build-time tool, not a site dependency.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';

const bin = process.env.ESBUILD_BIN || 'esbuild';
const isAsset = (name) => /\.(css|js)$/.test(name) && !/\.min\.(css|js)$/.test(name);
// Inlined assets are not served as files; gooey-nav.css and motion-init.js on
// the home page stay verbatim inside index.html under their CSP hashes.
const skip = new Set(['gooey-nav.css', 'medium-snapshot.js']);
const css = readdirSync('.').filter((name) => name.endsWith('.css') && isAsset(name) && !skip.has(name));
const js = readdirSync('.').filter((name) => name.endsWith('.js') && isAsset(name) && !skip.has(name));

let count = 0;
for (const name of [...css, ...js]) {
  const out = name.replace(/\.(css|js)$/, '.min.$1');
  execFileSync(bin, [name, '--minify', `--outfile=${out}`, '--allow-overwrite'], { stdio: ['ignore', 'ignore', 'inherit'] });
  count += 1;
}
const sizes = (ext) => readdirSync('.').filter((n) => n.endsWith(ext)).reduce((n, f) => n + statSync(f).size, 0);
console.log(`minified ${count} assets: ${css.length} CSS, ${js.length} JS`);
console.log(`css raw ${sizes('.css')} B, js raw ${sizes('.js')} B`);
