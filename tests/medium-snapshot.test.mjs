import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import snapshot from "../medium-snapshot.js";
import feed from "../medium-feed.js";

const read = (rel) => readFileSync(new URL("../" + rel, import.meta.url), "utf8");

test("the Function's baked Medium snapshot matches the list index.html ships", () => {
  const html = read("index.html");
  const block = html.slice(html.indexOf("<!-- MEDIUM:START -->"), html.indexOf("<!-- MEDIUM:END -->"));
  const rows = [...block.matchAll(/<li><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a><span>([^<]*)<\/span><\/li>/g)]
    .map((m) => ({ url: m[1], title: m[2].replace(/&mdash;/g, "\u2014").replace(/&amp;/g, "&"), label: m[3] }));
  assert.equal(rows.length, 3, "index.html lists three articles");
  assert.equal(snapshot.items.length, 3, "medium-snapshot.js lists three articles");
  assert.deepEqual(snapshot.items.map((p) => ({ url: p.url, title: p.title, label: p.label })), rows);
  assert.equal(snapshot.taken, (block.match(/data-taken="([^"]+)"/) || [])[1], "both copies carry the same snapshot date");
});

test("the baked snapshot feeds latestPosts() the same three articles", () => {
  assert.equal(snapshot.items.length, 3);
  for (const p of snapshot.items) {
    assert.match(p.url, /^https:\/\/medium\.com\/@soni\.soni\.parth\//);
    assert.ok(p.title.trim().length > 10);
    assert.match(p.pub, /^\d{4}-\d{2}-\d{2} /, "each item keeps the feed's publish time so ordering is real");
    assert.match(p.label, /^[A-Z][a-z]{2} \d{4}$/);
    assert.equal(feed.monthLabel(p.pub), p.label);
  }
  const latest = feed.latestPosts(snapshot.items.map((p) => ({ title: p.title, link: p.url, pubDate: p.pub })));
  assert.equal(latest.length, 3);
  assert.deepEqual(latest.map((p) => p.url), snapshot.items.map((p) => p.url));
});
