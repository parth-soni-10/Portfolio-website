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

test("the desktop certificate spine keeps 4.5:1 over the lightest certificate", () => {
  const tokens = declarations(read("style.css"), ":root");
  const spine = declarations(read("accordion-gallery.css"), ".ag-spine");

  const rgbaToken = (property) => {
    const match = tokens.match(
      new RegExp(`${property}:\\s*rgba\\(\\s*([0-9.]+),\\s*([0-9.]+),\\s*([0-9.]+),\\s*([0-9.]+)\\s*\\)`),
    );
    assert.ok(match, `${property} is an rgba token`);
    return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a: Number(match[4]) };
  };
  const hexToken = (property) => {
    const match = tokens.match(new RegExp(`${property}:\\s*#([0-9a-fA-F]{6})\\b`));
    assert.ok(match, `${property} is a hex token`);
    const value = parseInt(match[1], 16);
    return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
  };

  const inkVariable = spine.match(/color:\s*var\((--ag-[\w-]+)/);
  assert.ok(inkVariable, ".ag-spine takes its colour from an --ag- token");
  const ink = hexToken(inkVariable[1]);
  const opacityMatch = spine.match(/(?:^|;)\s*opacity:\s*([0-9.]+)/);
  const opacity = opacityMatch ? Number(opacityMatch[1]) : 1;
  const veil = rgbaToken("--ag-veil");

  // The brightest certificate is white. A collapsed panel shows the full veil
  // over it, and the bottom scrim is ignored on purpose so this is the worst
  // point behind the spine, not the easiest.
  const over = (top, alpha, bottom) => ({
    r: alpha * top.r + (1 - alpha) * bottom.r,
    g: alpha * top.g + (1 - alpha) * bottom.g,
    b: alpha * top.b + (1 - alpha) * bottom.b,
  });
  const linear = (channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ({ r, g, b }) =>
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

  const background = over(veil, veil.a, { r: 255, g: 255, b: 255 });
  const text = over(ink, opacity, background);
  const [lighter, darker] = [luminance(text), luminance(background)].sort((a, b) => b - a);
  const ratio = (lighter + 0.05) / (darker + 0.05);

  assert.ok(
    ratio >= 4.5,
    `spine text over the lightest certificate is ${ratio.toFixed(2)}:1, below 4.5:1`,
  );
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

test("every home-page tap target keeps a 44px box", () => {
  const css = read("style.css");
  const island = read("scroll-island.css");
  const has = (sheet, selector, pattern, label) => {
    const text = declarations(sheet, selector);
    assert.ok(text, `${selector} has a rule`);
    assert.match(text, pattern, `${selector} ${label}`);
  };

  // Controls with a direct minimum box.
  has(css, "#site-header nav a", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".menu-toggle", /width:\s*44px/, "is 44px wide");
  has(css, ".menu-toggle", /height:\s*44px/, "is 44px tall");
  // Jelly Radio shrinks an idle chip to 0.97, and the open menu is scaled to
  // 0.96, so these two declare 46px to land at 44px on screen.
  has(css, ".connect-tab", /min-height:\s*46px/, "stays 44px after the chip shrink");
  has(css, ".spot-item", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".medium-recent a", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".proof-cta", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".glide-select .glide-select__trigger", /height:\s*44px/, "is 44px tall");
  has(css, ".glide-select .glide-select__trigger", /min-width:\s*44px/, "is at least 44px wide");
  has(css, ".glide-select__option", /height:\s*46px/, "lands at 44px inside the scaled menu");
  has(css, ".dash-reset", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".dash-len .stp", /--stp-btn:\s*44px/, "makes both stepper buttons 44px");
  has(css, ".dash-len .stp-value", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".dash-len .stp-value", /min-width:\s*44px/, "is at least 44px wide");
  has(css, ".footer-link", /min-height:\s*44px/, "is at least 44px tall");
  has(css, ".footer-motion .squish-switch", /padding:\s*10px 0/, "puts 44px around the 24px track");
  has(island, ".si-item", /min-height:\s*44px/, "is at least 44px tall");
  has(island, ".si-trigger", /width:\s*44px/, "is at least 44px wide");
  has(island, ".si-trigger", /height:\s*44px/, "is at least 44px tall");

  // Inline text links keep their line layout and grow their own hit box with
  // padding that an equal negative margin gives back to the flow.
  has(css, ".skip-link", /padding:\s*(?:12px|var\(--space-3\)) 18px/, "is at least 44px tall");
  has(css, ".hero-text-link", /padding:\s*(?:8px|var\(--space-2\)) 0 11px/, "grows its hit box");
  has(css, ".hero-text-link", /margin:\s*(?:-8px|calc\(var\(--space-2\) \* -1\)) 0 (?:-8px|calc\(var\(--space-2\) \* -1\))/, "gives the extra padding back to the layout");
  has(css, ".proj-analysis-link a", /padding:\s*10px 0 13px/, "grows its hit box");
  has(css, ".proj-analysis-link a", /margin:\s*-10px 0/, "gives the extra padding back to the layout");
  has(css, ".spot-link", /padding:\s*10px 0 11px/, "grows its hit box");
  has(css, ".spot-link", /margin:\s*-10px 0 -11px/, "gives the extra padding back to the layout");
  has(css, ".spot-links", /gap:\s*22px/, "keeps wrapped link hit boxes apart");
  has(css, ".footer-copy a", /padding:\s*15px 1px/, "grows its hit box");
  has(css, ".footer-copy a", /margin:\s*-15px 0/, "gives the extra padding back to the layout");
});

test("the traffic table summaries keep a 44px tap box", () => {
  const css = read("style.css");
  const summary = declarations(css, ".traffic-details summary");
  assert.ok(summary, ".traffic-details summary has a rule");
  assert.match(summary, /min-height:\s*44px/, "is at least 44px tall");
  assert.match(summary, /padding:\s*11px 0/, "grows the hit box by padding, not a bigger box around the whole row only");
  assert.match(summary, /font-size:\s*var\(--text-xs\)/, "uses the --text-xs token for the label size");
  assert.match(css, /--text-xs:\s*12\.5px;/, "the --text-xs token is 12.5px");
  assert.match(summary, /color:\s*var\(--ink-soft\)/, "keeps the soft ink colour");
});
