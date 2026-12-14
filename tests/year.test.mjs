import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { YEAR, MONTHS } from "../tools/site-meta.mjs";

/**
 * One place knows the year: YEAR in tools/site-meta.mjs. The generated project
 * pages take their footer from it, and this test holds the hand-written pages
 * to it too, so no footer can quietly keep last year.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const projectPages = readdirSync(join(root, "projects"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `projects/${entry.name}/index.html`);
const pages = ["index.html", "privacy.html", "404.html", "analysis/index.html", "proof/index.html", ...projectPages];

test("every published footer says the one shared year", () => {
  assert.match(String(YEAR), /^\d{4}$/);
  let footers = 0;
  for (const page of pages) {
    const html = read(page);
    for (const match of html.matchAll(/&copy;\s*(\d{4})\b/g)) {
      footers += 1;
      assert.equal(match[1], String(YEAR), `${page} footer says ${match[1]}, not ${YEAR}`);
    }
  }
  assert.ok(footers >= pages.length - 3, `checked ${footers} footers`);

  const home = read("index.html");
  for (const match of home.matchAll(new RegExp(`Updated\\s+(${MONTHS.join("|")})\\s+(\\d{4})`, "g"))) {
    assert.equal(match[2], String(YEAR), `index.html says "Updated ${match[1]} ${match[2]}"`);
  }
});

test("the resume source footer also uses the shared year", () => {
  const resume = read("tools/resume.html");
  const months = MONTHS.join("|");
  for (const match of resume.matchAll(new RegExp(`(?:Current|Updated)\\s+(?:${months})\\s+(\\d{4})`, "g"))) {
    assert.equal(match[1], String(YEAR), `tools/resume.html says ${match[1]}`);
  }
});
