import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { checkInternalLinks, checkLinkedFiles } from "../tools/check-internal-links.mjs";
import { HOME_MARKDOWN } from "../functions/_agent-docs.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const SITE = "https://parth-portfolio-wb.pages.dev";

test("every internal link and asset on every published page exists", () => {
  const { pages, links, problems } = checkInternalLinks();
  assert.ok(pages.length >= 16, `checked ${pages.length} published pages`);
  assert.ok(links > 400, `checked ${links} internal links`);
  assert.deepEqual(problems, []);
});

test("every file linked from llms.txt and the agent documents exists", () => {
  const { problems } = checkLinkedFiles();
  assert.deepEqual(problems, []);
});

test("the CV is a real PDF linked from the site, and the retired resume URL still resolves", () => {
  for (const file of ["cv.pdf", "parth-soni-resume.pdf"]) {
    const path = join(root, file);
    assert.ok(statSync(path).size > 1000, `${file} is not empty`);
    assert.equal(readFileSync(path).subarray(0, 5).toString("latin1"), "%PDF-", `${file} is a PDF`);
  }
  const home = read("index.html");
  const links = [...home.matchAll(/href="(\/cv\.pdf)"/g)].map((match) => match[1]);
  assert.ok(links.length >= 3, `the home page links /cv.pdf ${links.length} times`);
  assert.ok(read("sitemap.xml").includes(`<loc>${SITE}/cv.pdf</loc>`), "the sitemap lists /cv.pdf");
  assert.ok(read("llms.txt").includes(`[CV PDF](${SITE}/cv.pdf)`), "llms.txt links the CV PDF");
  assert.ok(HOME_MARKDOWN.includes(`**CV PDF:** ${SITE}/cv.pdf`), "the Markdown home links the CV PDF");
  assert.ok(!read("llms.txt").includes("parth-soni-resume.pdf"), "llms.txt no longer links the retired resume");
  assert.ok(!HOME_MARKDOWN.includes("parth-soni-resume.pdf"), "the Markdown home no longer links the retired resume");
});
