import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * Guards from the 31 Dec 2026 UI quality pass. Each one pins a fix that the
 * browser measured on the live site (long unbroken names at 320px, small tap
 * targets on /privacy and /analysis/, the menu glyph, and raw colours in
 * analysis.css) so a later edit cannot quietly undo it.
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

test("every text slot that overflowed at 320px wraps a long unbroken name", () => {
  const css = read("style.css");
  const selectors = [
    ".hero-h1",
    ".section-h-light",
    ".big-num",
    ".exp-role",
    ".built-name",
    ".connect-pane-title",
    ".traffic-headline",
    ".sc-title",
  ];
  for (const selector of selectors) {
    const text = declarations(css, selector);
    assert.ok(text, `${selector} has a rule`);
    assert.match(text, /overflow-wrap:\s*anywhere/, `${selector} wraps a long unbroken name`);
  }
});

test("privacy and analysis links grow a 44px hit box without moving the layout", () => {
  const privacy = read("privacy.css");
  const analysis = read("analysis.css");

  const legal = declarations(privacy, ".legal-main a");
  assert.match(legal, /position:\s*relative/, "privacy prose links anchor their hit area");
  const legalHit = declarations(privacy, ".legal-main a::after");
  assert.match(legalHit, /position:\s*absolute/);
  assert.match(legalHit, /inset:\s*-11px -2px/, "22px prose link grows to 44px tall");

  const footer = declarations(privacy, ".legal-footer a");
  assert.match(footer, /position:\s*relative/, "privacy footer links anchor their hit area");
  const footerHit = declarations(privacy, ".legal-footer a::after");
  assert.match(footerHit, /inset:\s*-15px -6px/, "15px footer link grows to 45px tall");

  const omitted = declarations(analysis, ".an-omitted a");
  assert.match(omitted, /position:\s*relative/, "the analysis project-list link anchors its hit area");
  const omittedHit = declarations(analysis, ".an-omitted a::after");
  assert.match(omittedHit, /inset:\s*-13px -2px/, "18px link grows to 44px tall");

  assert.match(privacy, /@media print\s*\{[\s\S]*\.legal-main a::after,\s*\.legal-footer a::after\s*\{\s*content:\s*none;\s*\}/,
    "print drops the expanded hit areas");
});

test("the menu toggle uses the shared 24-unit SVG icon, not a text glyph", () => {
  const home = read("index.html");
  const generator = read("tools/project-page.mjs");
  const script = read("script.js");
  const css = read("style.css");

  for (const [name, text] of [["index.html", home], ["project-page.mjs", generator]]) {
    assert.match(text, /id="menuToggle"[^>]*><svg class="menu-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24">/,
      `${name}: menu button carries the inline SVG icon`);
    assert.doesNotMatch(text, /&#9776;|&#10005;/, `${name}: no text glyph for the menu`);
  }
  assert.doesNotMatch(script, /&#9776;|&#10005;/, "script.js swaps the same SVG icons, not glyphs");
  assert.match(script, /CLOSE_ICON = '<svg class="menu-icon"[^']*viewBox="0 0 24 24"[^']*><path d="M6 6l12 12M18 6L6 18"\/><\/svg>'/,
    "the open state uses the same icon box and stroke");
  assert.match(script, /!e\.composedPath\(\)\.includes\(menuToggle\)/,
    "swapping the SVG child must not turn the toggle click into an outside click");

  const icon = declarations(css, ".menu-toggle .menu-icon");
  assert.match(icon, /width:\s*18px/);
  assert.match(icon, /height:\s*18px/);
  assert.match(icon, /fill:\s*none/);
  assert.match(icon, /stroke:\s*currentColor/);
  assert.match(icon, /stroke-width:\s*2/);
  assert.match(icon, /stroke-linecap:\s*round/);

  // The theme icons the menu icon sits beside use the same grid and stroke.
  const sun = declarations(css, ".theme-toggle .theme-icon-sun");
  assert.match(sun, /stroke:\s*currentColor/);
  assert.match(sun, /stroke-width:\s*2/);
  assert.match(sun, /stroke-linecap:\s*round/);
});

test("analysis.css takes its colours from tokens, and the new token is documented", () => {
  const analysis = read("analysis.css");
  const style = read("style.css");
  const design = read("DESIGN.md");

  assert.doesNotMatch(analysis, /#[0-9a-fA-F]{3,8}\b|rgba?\(/, "no raw colour values remain in analysis.css");
  assert.match(declarations(analysis, ".an-chart .an-bar-soft"), /fill:\s*var\(--accent-bar-soft\)/);
  assert.match(declarations(analysis, ".an-link"), /border-bottom:\s*1px solid var\(--accent-line\)/);
  assert.match(style, /--accent-bar-soft:\s*#c2671e;/, "the quieter bar orange is a :root token");
  assert.match(design, /\| `--accent-bar-soft` \| `#c2671e` \| same \|/, "DESIGN.md names the token and value");
});
