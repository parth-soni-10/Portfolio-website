import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

/**
 * The mobile first-paint contract.
 *
 * The header logo is the LCP element on a phone, so nothing that serves a
 * section below the fold may sit in the first paint's path: the two blocking
 * files that did (gooey-nav.css and motion-init.js) are inlined under CSP
 * hashes, style.css stays the one blocking stylesheet, and the below-fold kits
 * plus home.js are loaded by script.js only after the load event.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const sha256 = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
const cspOf = (text) => text.match(/Content-Security-Policy(?:\s+content=)?"?\s*([^"\n]+)/);

test("gooey-nav.css and motion-init.js are inlined under CSP hashes in both policies", () => {
  const html = read("index.html");
  const headers = read("_headers");
  const style = html.match(/<style>([\s\S]*?)<\/style>/);
  assert.ok(style, "index.html carries the inlined gooey-nav stylesheet");
  assert.equal(style[1], read("gooey-nav.css"), "the inline stylesheet is gooey-nav.css verbatim");
  const script = html.match(/<!-- Inlined under its CSP hash: the theme[\s\S]*?-->\s*<script>([\s\S]*?)<\/script>/);
  assert.ok(script, "index.html carries the inlined motion-init script");
  assert.equal(script[1], read("motion-init.js"), "the inline script is motion-init.js verbatim");

  const styleHash = sha256(read("gooey-nav.css"));
  const scriptHash = sha256(read("motion-init.js"));
  const metaCsp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const headerCsp = headers.match(/Content-Security-Policy:\s*([^\n]+)/)[1].trim();
  for (const [label, policy] of [["meta", metaCsp], ["headers", headerCsp]]) {
    assert.ok(policy.includes(`style-src 'self' ${styleHash};`), `${label}: style-src allows the inline gooey stylesheet by hash`);
    assert.ok(policy.includes(`script-src 'self' ${scriptHash} `), `${label}: script-src allows the inline motion-init script by hash`);
  }
  assert.ok(!metaCsp.includes("unsafe-inline") && !headerCsp.includes("unsafe-inline"), "the CSP stays free of unsafe-inline");
});

test("the first paint has one blocking stylesheet and no parser-blocking external script", () => {
  const html = read("index.html");
  const head = html.slice(0, html.indexOf("</head>"));
  assert.match(head, /<link rel="stylesheet" href="style\.min\.css\?v=[^"]+" \/>/, "style.css is the blocking stylesheet");
  const blockingLinks = head.split("\n")
    .filter((line) => line.trim().startsWith('<link rel="stylesheet"') && !line.includes('media="print"'))
    .map((line) => line.match(/href="([^"]+)"/)[1]);
  assert.equal(blockingLinks.length, 1, "no other stylesheet blocks the first paint");
  assert.match(blockingLinks[0], /^style\.min\.css\?v=[0-9a-f]+$/, "style.css is the only blocking stylesheet");
  const scriptLines = head.split("\n").filter((line) => /^\s*<script(?![^>]*application\/ld\+json)/.test(line));
  assert.equal(scriptLines.length, 1, "the head has exactly one executable script, the inline motion-init");
  assert.ok(!scriptLines[0].includes(" src="), "the inline motion-init has no src");
  assert.equal(html.match(/<link rel="stylesheet" href="gooey-nav\.css"/), null, "gooey-nav.css is no longer an external blocking link");
  const bottom = html.slice(html.indexOf("</main>"));
  const external = [...bottom.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(external.length, 1, "only the page controller stays as a script tag");
  assert.match(external[0], /^script\.min\.js\?v=[0-9a-f]+$/, "the page controller is the only external script");
});

test("the below-fold kits and home.js load without blocking first paint, in dependency order", () => {
  const controller = read("script.js");
  const listMatch = controller.match(/const KITS = \[([\s\S]*?)\];/);
  assert.ok(listMatch, "script.js carries the kit loader list");
  const kits = [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(kits.every((src) => src.startsWith("/")), "every loader entry is root-absolute");
  for (const src of kits) {
    assert.doesNotThrow(() => read(src.slice(1)), `${src} exists in the repository`);
  }
  const html = read("index.html");
  for (const src of kits) {
    assert.ok(!html.includes(`src="${src.slice(1)}"`), `${src.slice(1)} is not an index.html script tag`);
  }
  assert.equal(kits[kits.length - 1], "/home.js", "home.js is loaded last, after every kit");
  assert.ok(kits.indexOf("/site-contracts.js") < kits.indexOf("/dash-aggregate.js"));
  assert.ok(kits.indexOf("/dash-aggregate.js") < kits.indexOf("/home.js"));
  assert.ok(kits.indexOf("/medium-feed.js") < kits.indexOf("/home.js"));

  assert.equal(kits[0], "/gooey-nav.js", "the header kit loads with the other kits, after the markup is parsed");
  assert.match(controller, /Start now, while the page loads/, "the loader starts as soon as the controller runs");
  assert.doesNotMatch(controller, /setTimeout\(start, 4000\)/, "it no longer waits for a scroll or a timer: a print before scrolling needs the dashboard built");
  assert.doesNotMatch(controller, /waitForIntent/, "the scroll/tap intent gate is gone");
  assert.match(controller, /script\.async = false/, "inserted scripts keep their order");
  assert.match(controller, /querySelectorAll\('link\[data-async-css\]'\)/, "the loader switches the async stylesheets on");
  assert.match(controller, /sheet\.media = 'all'/, "the async stylesheets become live");
  assert.ok(!read("motion-init.js").includes("flipAsyncCss"), "motion-init no longer flips stylesheets before first paint");
});

test("the async component stylesheets are print media with a noscript copy, and project pages load no home code", () => {
  const html = read("index.html");
  const asyncLinks = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)" media="print" data-async-css \/>/g)].map((m) => m[1]);
  assert.ok(asyncLinks.length >= 10, "the below-fold component stylesheets are async");
  assert.ok(!asyncLinks.some((href) => href.startsWith("gooey-nav.css")), "gooey-nav.css is not async");
  for (const href of asyncLinks) {
    assert.ok(html.includes(`<noscript><link rel="stylesheet" href="${href}" /></noscript>`), `${href} keeps its noscript copy`);
  }

  const script = read("script.js");
  const home = read("home.js");
  assert.ok(script.includes("OPENING SPLASH") && script.includes("MOBILE MENU") && script.includes("SYMBIOTE THEME SWITCH"), "script.js keeps the first-screen behaviour");
  assert.ok(!script.includes("ANALYTICS DASHBOARD DEMO") && !script.includes("CONNECT CARD"), "script.js no longer carries the below-fold modules");
  for (const block of ["POLISH MOTION", "CONNECT CARD", "ANALYTICS DASHBOARD DEMO", "WRITING ON MEDIUM", "PROJECTS SPOTLIGHT INDEX", "MOTION SWITCH", "SCROLL ISLAND"]) {
    assert.ok(home.includes(block), `home.js carries ${block}`);
  }

  const projectPages = readdirSync(join(root, "projects"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `projects/${entry.name}/index.html`);
  assert.ok(projectPages.length >= 11);
  for (const page of projectPages) {
    const p = read(page);
    assert.ok(!p.includes("home.js"), `${page} does not load home.js`);
    assert.ok(!p.includes("site-contracts.js"), `${page} does not load the home kits`);
    assert.match(p, /<script src="\/script\.min\.js(?:\?v=[0-9a-f]+)?"><\/script>/, `${page} keeps the shared controller`);
    assert.ok(!/<script src="\/motion-init\.js"><\/script>/.test(p) || p.includes("style.min.css"), `${page} keeps its head script`);
  }
});
