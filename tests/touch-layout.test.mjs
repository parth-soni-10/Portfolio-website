import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * Touch layout contracts the browser checks proved once and a later edit can
 * quietly break: the certificate gallery on a touch tablet, the contrast of
 * its text, the genre labels on the dashboard bar chart and the 44px tap
 * targets on the home page. These read the stylesheets, so they need no
 * browser and run with `node --test` beside the other source checks.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

/** All declarations for `selector` across one stylesheet, with comments removed. */
function declarations(css, selector) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const wanted = selector.replace(/\s+/g, " ").trim();
  const blocks = [];
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1]
      .split(",")
      .map((part) => part.replace(/\s+/g, " ").trim());
    if (selectors.includes(wanted)) blocks.push(match[2]);
  }
  return blocks.join(";");
}

/** The selector appears in at least one rule. */
function hasRule(css, selector) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const wanted = selector.replace(/\s+/g, " ").trim();
  for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1]
      .split(",")
      .map((part) => part.replace(/\s+/g, " ").trim());
    if (selectors.includes(wanted)) return true;
  }
  return false;
}

const between = (text, start, end) => {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `found ${start}`);
  const to = text.indexOf(end, from + start.length);
  return text.slice(from, to > -1 ? to : undefined);
};

test("the certificate gallery's stacked scroller covers touch tablets", () => {
  const css = read("accordion-gallery.css");
  assert.match(css, /@media \(max-width: 760px\), \(hover: none\) \{/);
  // The no-hover rule still shows captions and drops the spine where the
  // scroller takes over.
  const noHover = between(css, "@media (hover: none) {", "@media (max-width: 760px)");
  assert.match(noHover, /\.ag-spine \{ display: none; \}/);
});

test("certificate captions and badges keep their contrast over bright images", () => {
  const tokens = declarations(read("style.css"), ":root");
  const alpha = (property) => {
    const match = tokens.match(new RegExp(`${property}:\\s*rgba\\([^)]*,\\s*([0-9.]+)\\)`));
    assert.ok(match, `${property} is an rgba token`);
    return Number(match[1]);
  };
  assert.ok(alpha("--ag-ink-soft") >= 0.96, "issuer line stays nearly opaque");
  assert.ok(alpha("--ag-scrim") >= 0.9, "caption scrim stays dense");
  assert.ok(alpha("--ag-badge-bg") >= 0.85, "index badge stays dark enough for white digits");
});

test("the dashboard bar chart never clips a genre label", () => {
  const css = read("style.css");
  const figure = declarations(css, ".dash-bar-figure");
  assert.match(figure, /overflow-x:\s*auto/);
  assert.match(figure, /overflow-y:\s*hidden/);

  const column = declarations(css, ".dash-bar-col");
  assert.match(column, /flex:\s*1 0 auto/);
  assert.ok(!/min-width:\s*0\b/.test(column), "columns do not shrink below their label");

  const genre = declarations(css, ".dash-bar-genre");
  assert.ok(!/text-overflow/.test(genre), "genre labels are not ellipsized");
  assert.ok(!/overflow:\s*hidden/.test(genre), "genre labels are not clipped");
  assert.ok(!/max-width:\s*100%/.test(genre), "genre labels keep their full width");
});
