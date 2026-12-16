import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { externalLinks } from "../tools/check-links.mjs";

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
