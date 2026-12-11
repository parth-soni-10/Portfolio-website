/**
 * Guards how the project screenshots are served.
 *
 * Every project panel and every project page shows the same screenshot through
 * a <picture>: a WebP source first (the 700px one on phones), and the JPEG as
 * the fallback for a browser that cannot take WebP. The fallback was the heavy
 * file (113 KB for CSNL, 109 KB for Herbarium), so it is worth failing a build
 * when the order flips back or when a re-made fallback grows again.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** 60 KiB: the budget for a project screenshot's JPEG fallback. */
const FALLBACK_BUDGET = 60 * 1024;

async function pages() {
  const list = ['index.html'];
  for (const entry of await readdir(path.join(ROOT, 'projects'), { withFileTypes: true })) {
    if (entry.isDirectory()) list.push(`projects/${entry.name}/index.html`);
  }
  return list;
}

const pictures = (html) => [...html.matchAll(/<picture>[\s\S]*?<\/picture>/g)].map((m) => m[0]);

test('every project picture offers WebP before its JPEG fallback', async () => {
  let seen = 0;
  for (const page of await pages()) {
    const html = await readFile(path.join(ROOT, page), 'utf8');
    for (const picture of pictures(html)) {
      if (!/project-[a-z0-9-]+\.(jpeg|png)/.test(picture)) continue;
      seen += 1;
      const webp = picture.search(/type="image\/webp"/);
      const img = picture.indexOf('<img ');
      assert.ok(webp !== -1, `${page}: project picture has a WebP source`);
      assert.ok(webp < img, `${page}: WebP source comes before the fallback <img>`);
      const src = picture.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? '';
      assert.match(src, /\.jpeg$/, `${page}: the fallback is the JPEG, not ${src}`);
    }
  }
  assert.ok(seen >= 12, `every project image is checked (found ${seen})`);
});

test('every project fallback has the WebP files its markup names', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  for (const picture of pictures(html)) {
    if (!/project-[a-z0-9-]+\.jpeg/.test(picture)) continue;
    const srcs = [...picture.matchAll(/(?:srcset|src)="([^"]+\.(?:webp|jpeg))"/g)].map(
      (m) => m[1],
    );
    for (const src of srcs) {
      await stat(path.join(ROOT, src));
    }
  }
});

test('the two re-made fallbacks stay under the 60 KiB budget', async () => {
  for (const name of ['project-csnl-module-picker.jpeg', 'project-herbarium-expense-tracker.jpeg']) {
    const { size } = await stat(path.join(ROOT, name));
    assert.ok(size <= FALLBACK_BUDGET, `${name} is ${Math.round(size / 1024)} KB, budget 60 KB`);
  }
});
