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
  assert.match(declarations(css, "body"), /overflow-wrap:\s*anywhere/,
    "the base text stack wraps long unbroken names in every slot");
  for (const selector of [".logo-box", ".medium-recent span", ".btn-medium", ".exp-count"]) {
    assert.match(declarations(css, selector), /white-space:\s*normal/,
      `${selector} no longer holds a long name on one line`);
  }
  assert.match(declarations(css, ".btn-medium"), /max-width:\s*100%/,
    "the Medium button stays inside its card when its label wraps");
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

  const back = declarations(analysis, ".pp-back");
  assert.match(back, /position:\s*relative/, "the analysis back link anchors its hit area");
  assert.match(declarations(analysis, ".pp-back::after"), /inset:\s*-12px 0/, "the back link grows past 44px tall");
  const analysisFooter = declarations(analysis, ".pp-footer-links a");
  assert.match(analysisFooter, /position:\s*relative/, "the analysis footer links anchor their hit areas");
  assert.match(declarations(analysis, ".pp-footer-links a::after"), /inset:\s*-20px 0 -3px/,
    "the footer links grow to 44px without extending the page below the footer");

  assert.match(privacy, /@media print\s*\{[\s\S]*\.legal-main a::after,\s*\.legal-footer a::after\s*\{\s*content:\s*none;\s*\}/,
    "print drops the expanded hit areas");
});

test("the menu toggle uses the shared 24-unit filled SVG icon, not a text glyph", () => {
  const home = read("index.html");
  const analysis = read("analysis/index.html");
  const generator = read("tools/project-page.mjs");
  const script = read("script.js");
  const css = read("style.css");

  for (const [name, text] of [["index.html", home], ["analysis/index.html", analysis], ["project-page.mjs", generator]]) {
    assert.match(text, /id="menuToggle"[^>]*><svg class="menu-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24">/,
      `${name}: menu button carries the inline SVG icon`);
    assert.doesNotMatch(text, /&#9776;|&#10005;|☰/, `${name}: no text glyph for the menu`);
  }
  assert.doesNotMatch(script, /&#9776;|&#10005;|☰/, "script.js swaps the same SVG icons, not glyphs");
  assert.match(script, /CLOSE_ICON = '<svg class="menu-icon"[^']*viewBox="0 0 24 24"[^']*><path d="M6\.4 5 12 10\.6 17\.6 5 19 6\.4 13\.4 12 19 17\.6 17\.6 19 12 13\.4 6\.4 19 5 17\.6 10\.6 12 5 6\.4z"\/><\/svg>'/,
    "the open state uses the same icon box and filled path style");
  assert.match(script, /!e\.composedPath\(\)\.includes\(menuToggle\)/,
    "swapping the SVG child must not turn the toggle click into an outside click");

  const icon = declarations(css, ".menu-toggle .menu-icon");
  assert.match(icon, /width:\s*18px/);
  assert.match(icon, /height:\s*18px/);
  assert.match(icon, /fill:\s*currentColor/);
  assert.match(icon, /stroke:\s*none/);
  assert.doesNotMatch(icon, /stroke-(?:width|linecap|linejoin)/, "the menu icon is filled, not stroked");

  // The theme icons beside the menu icon use the same grid, fill and box.
  const theme = declarations(css, ".theme-toggle .theme-icon");
  assert.match(theme, /width:\s*18px/);
  assert.match(theme, /height:\s*18px/);
  assert.match(theme, /fill:\s*currentColor/);
  const sun = declarations(css, ".theme-toggle .theme-icon-sun");
  assert.doesNotMatch(sun, /stroke/, "the sun icon uses the filled style, not a stroke");
});

test("every inline UI icon shares one 24-unit filled viewBox and 18px box", () => {
  const sources = ["index.html", "analysis/index.html", "tools/project-page.mjs"].map(read);
  for (const text of sources) {
    for (const match of text.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)) {
      const attrs = match[1];
      if (!/class="(?:[^"]*\bicon\b[^"]*|menu-icon)"/.test(attrs)) continue;
      assert.match(attrs, /viewBox="0 0 24 24"/, `icon viewBox: ${attrs}`);
      assert.doesNotMatch(match[2], /<circle[^>]*stroke=|<path[^>]*stroke=/, "icon parts are filled, not stroked");
    }
  }
  const css = read("style.css");
  const base = declarations(css, "svg.icon");
  assert.match(base, /width:\s*18px/);
  assert.match(base, /height:\s*18px/);
  assert.match(base, /fill:\s*currentColor/);
  assert.match(base, /stroke:\s*none/);
  assert.doesNotMatch(base, /stroke-(?:width|linecap|linejoin)/, "content icons use the filled style");
  assert.doesNotMatch(declarations(css, ".footer-link svg.icon"), /width:|height:/,
    "the footer icons keep the shared 18px box");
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

test("proof and 404 pages offer a skip link to a #main target", () => {
  const proofTemplate = read("tools/build-proof.mjs");
  const proof = read("proof/index.html");
  const notFound = read("404.html");
  for (const [name, text] of [["build-proof.mjs", proofTemplate], ["proof/index.html", proof], ["404.html", notFound]]) {
    assert.match(text, /<a class="skip-link" href="#main">Skip to content<\/a>/, `${name}: skip link`);
    assert.match(text, /<main[^>]* id="main" tabindex="-1"/, `${name}: main target`);
  }
  const proofCss = read("proof.css");
  assert.match(proofCss, /\.skip-link:focus\s*\{[^}]*top:\s*16px/, "proof skip link comes into view on focus");
  assert.match(proofCss, /@media print\s*\{[\s\S]*\.pf-screen-note,\s*\.skip-link\s*\{\s*display:\s*none;/, "proof skip link is hidden in print");
  const notFoundCss = read("404.css");
  assert.match(notFoundCss, /\.skip-link:focus\s*\{[^}]*top:\s*16px/, "404 skip link comes into view on focus");
});
