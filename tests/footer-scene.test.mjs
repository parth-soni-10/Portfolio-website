/**
 * Guards the warm paper footer scene.
 *
 * The art is 1568x672. The page ships a WebP first and a PNG fallback for a
 * browser without WebP. The picture sits below the closing band and copyright
 * line, reserves its space with real width and height, and loads lazily.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url);
const read = (name) => readFileSync(new URL(name, ROOT));
const text = (name) => read(name).toString('utf8');
const KiB = 1024;

function pngSize(buf) {
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature');
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', 'PNG starts with IHDR');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function webpSize(buf) {
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', 'WebP RIFF header');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', 'WebP format tag');
  for (let p = 12; p + 8 <= buf.length;) {
    const id = buf.subarray(p, p + 4).toString('ascii');
    const data = p + 8;
    if (id === 'VP8X') {
      return {
        width: 1 + buf.readUIntLE(data + 4, 3),
        height: 1 + buf.readUIntLE(data + 7, 3),
      };
    }
    if (id === 'VP8 ') {
      assert.equal(buf.readUIntLE(data + 3, 3), 0x2a019d, 'VP8 key frame signature');
      return {
        width: buf.readUInt16LE(data + 6) & 0x3fff,
        height: buf.readUInt16LE(data + 8) & 0x3fff,
      };
    }
    if (id === 'VP8L') {
      const bits = buf.readUInt32LE(data + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    p = data + buf.readUInt32LE(p + 4) + (buf.readUInt32LE(p + 4) % 2);
  }
  throw new Error('no WebP image chunk found');
}

test('the footer scene ships WebP with a PNG fallback at 1568x672 and stays inside its byte budgets', () => {
  const webp = read('scenes/footer-scene.webp');
  const png = read('scenes/footer-scene.png');
  assert.deepEqual(webpSize(webp), { width: 1568, height: 672 });
  assert.deepEqual(pngSize(png), { width: 1568, height: 672 });
  assert.ok(statSync(new URL('scenes/footer-scene.webp', ROOT)).size <= 240 * KiB,
    `the WebP scene is ${(webp.length / KiB).toFixed(1)} KiB, budget 240 KiB`);
  assert.ok(statSync(new URL('scenes/footer-scene.png', ROOT)).size <= 1.75 * 1024 * KiB,
    `the PNG fallback is ${(png.length / KiB).toFixed(1)} KiB, budget 1.75 MiB`);
});

test('the footer scene is a lazy, sized, described picture below the closing band', () => {
  const html = text('index.html');
  const grey = html.indexOf('<div class="footer-grey">');
  const scene = html.indexOf('<figure class="footer-scene">');
  const end = html.indexOf('</footer>');
  assert.ok(grey !== -1 && scene !== -1 && end !== -1, 'the closing band, scene and footer exist');
  assert.ok(grey < scene && scene < end, 'the scene comes after the closing band and stays inside the footer');
  const figure = html.slice(scene, html.indexOf('</figure>', scene) + '</figure>'.length);
  assert.match(figure, /<picture>/, 'the scene is a picture with a fallback');
  const source = figure.search(/<source[^>]*type="image\/webp"[^>]*>/);
  const img = figure.search(/<img\b[^>]*>/);
  assert.ok(source !== -1 && img !== -1 && source < img, 'the WebP source comes before the PNG fallback');
  const markup = figure.match(/<img\b[^>]*>/)[0];
  assert.match(markup, /src="scenes\/footer-scene\.png(?:\?v=[0-9a-f]+)?"/, 'the fallback is the PNG');
  assert.match(figure, /srcset="scenes\/footer-scene\.webp(?:\?v=[0-9a-f]+)?"/, 'the source is the WebP');
  assert.match(markup, /width="1568" height="672"/, 'real width and height reserve the space before it loads');
  assert.match(markup, /loading="lazy"/, 'the scene waits until it is near the viewport');
  assert.match(markup, /decoding="async"/, 'the image decodes asynchronously');
  assert.match(markup, /fetchpriority="low"/, 'the scene is low priority');
  const alt = markup.match(/alt="([^"]*)"/)?.[1] ?? '';
  for (const part of ['analyst', 'Sony WH-CH720N', 'Miles Morales', 'SPIDER-MAN', 'W11', '44', 'Ferrari SF-26', 'Boeing 747', 'Nadal', 'Starry Night', 'tennis racket', 'plant']) {
    assert.ok(alt.includes(part), `the alt text names the ${part}`);
  }
  assert.ok(alt.length >= 120 && alt.length <= 700, `alt text is ${alt.length} characters`);
  assert.doesNotMatch(alt, /Lenovo/i, 'the laptop has no Lenovo branding');
  assert.doesNotMatch(alt, /helmet/i, 'the helmet is gone from the scene');
  assert.doesNotMatch(figure, /<figcaption/i, 'no visible caption repeats the alt text');
});

test('the footer scene uses design tokens, stays responsive and never animates', () => {
  const css = text('style.css');
  const block = css.match(/\.footer-scene\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(block, '.footer-scene has a rule');
  assert.match(block, /grid-column:\s*1 \/ -1/, 'the scene spans the footer grid');
  assert.match(block, /width:\s*100vw/, 'the picture spans the full viewport width');
  assert.match(block, /margin:\s*(?:24px|var\(--space-6\)) calc\(50% - 50vw\) 0/, 'negative inline margins pull the picture edge to edge');
  assert.match(block, /border:\s*0/, 'no border around the picture');
  assert.match(block, /border-radius:\s*0/, 'no rounded card inset around the picture');
  assert.match(block, /box-shadow:\s*none/, 'no card shadow around the picture');
  assert.match(block, /background:\s*var\(--paper-raise\)/, 'the frame uses the raised paper token');
  assert.match(css, /body\s*\{[^}]*overflow-x:\s*clip/, 'the page clips any scrollbar-width overflow from the full-bleed scene');
  const img = css.match(/\.footer-scene img\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.ok(img, '.footer-scene img has a rule');
  assert.match(img, /display:\s*block/);
  assert.match(img, /width:\s*100%/, 'the image scales with the full-width figure');
  assert.match(img, /max-width:\s*100%/, 'the image never overflows its column');
  assert.match(img, /height:\s*auto/, 'the height follows the real aspect ratio');
  assert.match(img, /aspect-ratio:\s*1568 \/ 672/, 'the box reserves the 1568x672 ratio before load');
  assert.doesNotMatch(css, /\.footer-scene[^{]*\{[^}]*(?:animation|transition)\s*:/, 'the scene is a still frame, so motion never needs to be reduced');
  const footer = css.match(/#contact\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(footer, /padding:\s*var\(--section-y\) var\(--pad\) 88px;/, 'the scene has breathing room below it and clears the fixed sections pill');
});
