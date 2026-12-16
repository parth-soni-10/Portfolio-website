import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { externalLinks, verdict } from "../tools/check-links.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

test("preconnect, dns-prefetch and prefetch hints are not checked as page links", () => {
  const html = `
    <link rel="preconnect" href="https://api.github.com" crossorigin />
    <link href="https://dns.example.com" rel="dns-prefetch" />
    <link rel="prefetch" href="https://example.com/next.html" />
    <a href="https://example.com/page">A real page link</a>
  `;
  assert.deepEqual(externalLinks(html), ["https://example.com/page"]);
});

test("an ordinary external link is still collected", () => {
  const html = `
    <a href="https://example.com/page">External</a>
    <link rel="stylesheet" href="https://cdn.example.com/site.css" />
    <a href="https://parth-portfolio-wb.pages.dev/cv.pdf">Same-origin CV</a>
  `;
  assert.deepEqual(externalLinks(html), [
    "https://example.com/page",
    "https://cdn.example.com/site.css",
  ]);
});

test("the home page skips its api.github.com preconnect but keeps its dashboard link", () => {
  const links = externalLinks(read("index.html"));
  assert.ok(!links.includes("https://api.github.com"), "the preconnect hint is not a page link");
  assert.ok(
    links.includes("https://contenttrackerdashboard.pages.dev/"),
    "the real dashboard link is still checked",
  );
});

test("the link checker skips bot blocks only for the statuses each host lists", () => {
  const linkedin = "https://www.linkedin.com/in/parth-soni-1a6025191/";
  assert.equal(verdict(linkedin, 999).result, "skip");
  assert.equal(verdict(linkedin, 404).result, "skip", "LinkedIn sometimes answers 404 as its bot block");
  assert.equal(verdict("https://medium.com/@soni.soni.parth", 404).result, "fail", "a 404 from Medium still fails");
  assert.equal(verdict("https://www.linkedin.com/in/missing", 410).result, "fail");
  assert.equal(verdict(linkedin, 200).result, "ok");
});
