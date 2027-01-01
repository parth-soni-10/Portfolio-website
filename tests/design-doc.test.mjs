import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const tight = (s) => s.replace(/\s+/g, "");

function rootTokens(css) {
  const start = css.indexOf(":root {");
  const end = css.indexOf("\n}", start);
  const block = css.slice(start, end);
  const tokens = new Map();
  for (const m of block.matchAll(/--[\w-]+\s*:\s*[^;]+;/g)) {
    const [name, ...rest] = m[0].split(":");
    tokens.set(name.trim(), rest.join(":").replace(/;.*$/s, "").trim());
  }
  return tokens;
}

function darkTokenNames(css) {
  const start = css.indexOf('html[data-theme="dark"] {');
  const end = css.indexOf("\n}", start);
  const block = css.slice(start, end);
  return [...block.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
}

test("DESIGN.md exists, is a real rules file, and names every style.css :root token", () => {
  const doc = read("DESIGN.md");
  const css = read("style.css");
  assert.ok(doc.length > 2000, "DESIGN.md holds the real rules and values");
  const tokens = rootTokens(css);
  assert.ok(tokens.size > 40, `style.css :root has the real token set (found ${tokens.size})`);
  const named = (name) => doc.includes(`\`${name}\``) || new RegExp(`\`${name}:\\s`).test(doc);
  for (const [name, value] of tokens) {
    assert.ok(named(name), `DESIGN.md names ${name}`);
    assert.ok(tight(doc).includes(tight(value)), `DESIGN.md has the real value of ${name}: ${value}`);
  }
  for (const name of darkTokenNames(css)) {
    assert.ok(named(name), `DESIGN.md names the dark token ${name}`);
  }
});

test("every token DESIGN.md names exists in a real stylesheet, and no :root token is unused", () => {
  const doc = read("DESIGN.md");
  const files = [`${root}/style.css`, ...readdirSync(root).filter((f) => f.endsWith(".css") && f !== "style.css").map((f) => join(root, f))];
  const allCss = files.map((f) => readFileSync(f, "utf8")).join("\n");
  const named = [...new Set([...doc.matchAll(/`(--[\w-]+)`/g)].map((m) => m[1]))];
  assert.ok(named.length > 40, `DESIGN.md names the token set (found ${named.length})`);
  for (const name of named) {
    assert.ok(new RegExp(`${name}\\s*:`).test(allCss), `${name} is defined in a real stylesheet`);
  }

  // A :root token nothing reads is a token the code does not use.
  const css = read("style.css");
  const code = [
    css,
    read("script.js"),
    read("home.js"),
    ...readdirSync(root).filter((f) => f.endsWith(".css")).map(read),
  ].join("\n");
  for (const name of rootTokens(css).keys()) {
    const used = new RegExp(`var\\(\\s*${name}\\s*[,)]`).test(code) || read("script.js").includes(`var(${name})`);
    assert.ok(used, `${name} is used by the site, not just declared`);
  }
});

test("DESIGN.md documents the real look: fonts, accent, radii, shadows, motion and breakpoints", () => {
  const doc = read("DESIGN.md");
  const css = read("style.css");
  for (const fact of [
    ["DM Sans", "body typeface"],
    ["Inter", "data typeface"],
    ["#e85d04", "the one orange accent"],
    ["cubic-bezier(.22,1,.36,1)", "--ease-out"],
    ["clamp(44px, 6.4vw, 76px)", "hero display clamp"],
    ["1180px", "--maxw"],
    ["44px", "touch target floor"],
    ["prefers-reduced-motion", "reduced motion"],
    ["data-motion", "footer motion switch"],
    ["max-width: 1024px", "tablet breakpoint"],
    ["max-width: 640px", "phone breakpoint"],
  ]) {
    assert.ok(doc.includes(fact[0]), `DESIGN.md states ${fact[1]} (${fact[0]})`);
  }
  assert.match(css, /--radius-control:\s*8px;/);
  assert.match(css, /--radius-panel:\s*12px;/);
  assert.match(css, /--radius-card:\s*14px;/);
  assert.ok(!/--green\s*:/.test(css), "no unused colour token is left in :root");
  assert.ok(!/--amber\s*:/.test(css), "no unused colour token is left in :root");
});

test("style.css type uses the named size and weight tokens", () => {
  const css = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const sizeValues = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim());
  const literalSizes = [...new Set(sizeValues.filter((v) => !/^(?:var\(--text-[a-z0-9-]+\)|clamp\()/.test(v)))].sort();
  assert.deepEqual(literalSizes, [".92em", "22px"], "only inline code and the brief splash/menu literals stay outside the size tokens");
  const weightValues = [...css.matchAll(/font-weight:\s*([^;]+);/g)].map((m) => m[1].trim());
  const namedWeights = new Set(["regular", "medium", "semibold", "bold", "heavy"]);
  for (const value of weightValues) {
    if (/^100 (?:900|1000)$/.test(value)) continue;
    const match = value.match(/^var\(--weight-([a-z]+)\)$/);
    assert.ok(match && namedWeights.has(match[1]), `weight ${value} comes from the named scale`);
  }
  const doc = read("DESIGN.md");
  for (const name of namedWeights) assert.ok(doc.includes(`\`--weight-${name}\``), `DESIGN.md names --weight-${name}`);
});

test("style.css spacing uses named tokens for every on-scale pixel value", () => {
  const css = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const props = /(?<![-\w])(?:padding(?:-(?:top|right|bottom|left))?|margin(?:-(?:top|right|bottom|left))?|gap|row-gap|column-gap)\s*:\s*([^;]+);/g;
  const onScale = new Set([4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80, 96, 112]);
  for (const match of css.matchAll(props)) {
    for (const num of match[1].matchAll(/(?<![\w.-])-?(\d+(?:\.\d+)?)px(?![\w.])/g)) {
      assert.ok(!onScale.has(Number(num[1])), `spacing value ${num[0]} uses its named token`);
    }
  }
});
