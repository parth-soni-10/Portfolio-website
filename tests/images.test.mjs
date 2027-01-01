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
      assert.match(src, /\.jpeg(?:\?v=[0-9a-f]+)?$/,  `${page}: the fallback is the JPEG, not ${src}`);
    }
  }
  assert.ok(seen >= 12, `every project image is checked (found ${seen})`);
});

test('every project fallback has the WebP files its markup names', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  for (const picture of pictures(html)) {
    if (!/project-[a-z0-9-]+\.jpeg/.test(picture)) continue;
    const srcs = [...picture.matchAll(/(?:srcset|src)="([^"]+)"/g)]
      .flatMap((m) => m[1].split(',').map((part) => part.trim().split(/\s+/)[0]))
      .filter((src) => /\.(webp|jpeg)$/.test(src));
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

test('project and certificate pictures offer the smaller WebP with width descriptors', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  let projects = 0;
  let certs = 0;
  for (const picture of pictures(html)) {
    if (/project-[a-z0-9-]+\.jpeg/.test(picture)) {
      projects += 1;
      assert.match(
        picture,
        /srcset="project-[a-z0-9-]+-700\.webp(?:\?v=[0-9a-f]+)? 700w, project-[a-z0-9-]+\.webp(?:\?v=[0-9a-f]+)? (?:800|1200)w"/,
        'the project picture offers its 700w and full-width WebP with width descriptors',
      );
      assert.match(
        picture,
        /sizes="\(max-width: 760px\) 300px, 630px"/,
        'the project image is 300px on phones and at most 630px on wider screens',
      );
    }
    if (/certificate-[A-Za-z0-9-]+\.jpeg/.test(picture)) {
      certs += 1;
      assert.match(
        picture,
        /srcset="certificate-[A-Za-z0-9-]+-560\.webp(?:\?v=[0-9a-f]+)? 560w, certificate-[A-Za-z0-9-]+\.webp(?:\?v=[0-9a-f]+)? 800w"/,
        'the certificate picture offers its 560w and 800w WebP with width descriptors',
      );
      assert.match(
        picture,
        /sizes="\(max-width: 760px\) 265px, 444px"/,
        'the certificate image is 265px on phones and at most 444px on wider screens',
      );
    }
  }
  assert.ok(projects >= 11, `every project picture is checked (found ${projects})`);
  assert.ok(certs >= 6, `every certificate picture is checked (found ${certs})`);
});
