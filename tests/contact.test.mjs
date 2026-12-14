import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { EMAIL, mailto } from "../tools/site-meta.mjs";
import { EMAIL as DOC_EMAIL } from "../functions/_agent-docs.js";

/**
 * One contact rule: EMAIL and mailto() in tools/site-meta.mjs. The generated
 * pages, the CV and the proof sheet build their mail links from it, the agent
 * documents build their address from their exported EMAIL, and script.js copies
 * the address the page already shows instead of typing it again. This test
 * fails on a second address or a mail link built another way.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const projectPages = readdirSync(join(root, "projects"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `projects/${entry.name}/index.html`);
const publishedPages = ["index.html", "privacy.html", "analysis/index.html", "proof/index.html", "404.html", ...projectPages];
const emailSurfaces = [
  ...publishedPages,
  "llms.txt",
  "functions/_agent-docs.js",
  "tools/resume.html",
  "script.js",
  "tools/build-cv.mjs",
  "tools/build-projects.mjs",
  "tools/build-proof.mjs",
];

test("every written address is the one contact address", () => {
  assert.equal(DOC_EMAIL, EMAIL);
  assert.match(EMAIL, /^[^@\s]+@[^@\s]+\.[a-z]+$/);
  for (const file of emailSurfaces) {
    const text = read(file);
    for (const found of text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []) {
      const address = found.replace(/[.,;:]+$/, "");
      assert.equal(address, EMAIL, `${file} carries ${found}, not ${EMAIL}`);
    }
  }
});

test("every mail link is built by the one builder", () => {
  const expected = mailto();
  assert.equal(expected, `mailto:${EMAIL}`);
  for (const file of emailSurfaces) {
    for (const match of read(file).matchAll(/mailto:([^"'&\s<)]+)/g)) {
      assert.equal(`mailto:${match[1]}`, expected, `${file} carries mailto:${match[1]}`);
    }
  }
  const home = read("index.html");
  assert.ok(home.includes(`${expected}"`), "the home page links to the contact address");
  assert.ok(home.includes(`>${EMAIL}</p>`), "the home page shows the contact address");
});

test("the copy button reads the address from the page, not a second copy", () => {
  const script = read("script.js");
  assert.ok(script.includes("document.querySelector('.connect-email-addr')"));
  assert.ok(!script.includes(EMAIL), "script.js does not type the address again");
});
