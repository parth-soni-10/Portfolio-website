import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { readableDate } from "../tools/site-meta.mjs";

/**
 * The analysis page is a hand-written essay over five live sources, not a
 * generated page. Its figures drifted once while every generated card stayed
 * current, so this guard makes the page's read date explicit and short-lived:
 * every source note names the same read date, and that date may not be older
 * than 30 days. Refreshing the five sources means updating the page and its
 * dateModified together.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "analysis/index.html"), "utf8");
const MAX_READ_AGE_DAYS = 30;

const graph = (() => {
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, "analysis/index.html carries a JSON-LD block");
  return JSON.parse(block[1])["@graph"];
})();
const page = graph.find((node) => node["@type"] === "WebPage");
const readOn = page?.dateModified;

const textOf = (fragment) =>
  fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

test("the analysis page names its read date in every source note", () => {
  assert.match(readOn ?? "", /^\d{4}-\d{2}-\d{2}$/, "the WebPage node has a dateModified");
  const captions = [...html.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)].map((match) => textOf(match[1]));
  assert.equal(captions.length, 5, "the page has five data-backed source notes");
  const readable = readableDate(readOn);
  for (const [index, caption] of captions.entries()) {
    assert.ok(caption.includes(readable), `source note ${index + 1} names the read date ${readable}`);
  }
});

test("the analysis page's read date is no older than 30 days", () => {
  assert.match(readOn ?? "", /^\d{4}-\d{2}-\d{2}$/, "the WebPage node has a dateModified");
  const today = new Date().toISOString().slice(0, 10);
  const ageDays = Math.floor(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${readOn}T00:00:00Z`)) / 86400000,
  );
  assert.ok(ageDays >= 0, `analysis/index.html read date ${readOn} is not in the future`);
  assert.ok(
    ageDays <= MAX_READ_AGE_DAYS,
    `analysis/index.html was last read ${ageDays} days ago; re-read its five sources and update the page (max ${MAX_READ_AGE_DAYS} days)`,
  );
});
