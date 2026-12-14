import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { buildAll } from "../tools/build-projects.mjs";
import { HOME_MARKDOWN } from "../functions/_agent-docs.js";

/**
 * One list of projects: the #projects panels in index.html. Everything else
 * that prints the project names, links or order - the project pages, the CV,
 * the proof sheet, the sitemap, llms.txt, the agent documents and the home
 * page's structured data - must follow that same order. A second order is a
 * second list, free to drift the moment one is edited.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const SITE = "https://parth-portfolio-wb.pages.dev";
const { projects } = await buildAll();
const slugs = projects.map((project) => project.slug);
const urls = projects.map((project) => `${SITE}/projects/${project.slug}/`);

const decode = (text) =>
  String(text)
    .replace(/&amp;/g, "&")
    .replace(/&mdash;/g, "-")
    .replace(/&ndash;/g, "-")
    .replace(/&rsquo;|&#8217;/g, "’")
    .replace(/&ldquo;|&#8220;/g, "“")
    .replace(/&rdquo;|&#8221;/g, "”");

const words = (text) => decode(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sameName = (a, b) => words(a) === words(b);

function projectEntries(markdown, heading) {
  const text = markdown.replace(/\r\n/g, "\n");
  const start = text.indexOf(heading);
  assert.ok(start >= 0, `the Markdown has a "${heading}" section`);
  const rest = text.slice(start + heading.length);
  const end = rest.search(/\n## /);
  const body = end >= 0 ? rest.slice(0, end) : rest;

  const entries = [];
  for (const line of body.split("\n")) {
    const opening = line.match(/^\s{0,3}(?:-|\d+\.)\s+\[([^\]]+)\]\(([^)]+)\)/);
    if (opening) entries.push({ name: decode(opening[1]).trim(), url: opening[2] });
  }
  return entries;
}

test("the sitemap, llms.txt and the agent docs list the projects in panel order", () => {
  const sitemap = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1].trim())
    .filter((loc) => loc.startsWith(`${SITE}/projects/`));
  assert.deepEqual(sitemap, urls, "sitemap.xml project URLs and order match the panels");

  const llms = projectEntries(read("llms.txt"), "## Projects");
  assert.deepEqual(
    llms.map((entry) => entry.url),
    urls,
    "llms.txt project URLs and order match the panels",
  );

  const docs = projectEntries(HOME_MARKDOWN, "## Selected projects");
  assert.deepEqual(
    docs.map((entry) => entry.url),
    urls,
    "functions/_agent-docs.js project URLs and order match the panels",
  );
});

test("the home page's structured data lists the projects in panel order", () => {
  const block = read("index.html").match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, "index.html has a JSON-LD block");
  const list = JSON.parse(block[1])["@graph"].find((node) => node["@type"] === "ItemList");
  assert.ok(list, "index.html publishes an ItemList");
  assert.equal(list.itemListElement.length, projects.length);

  list.itemListElement.forEach(({ position, item }, index) => {
    assert.equal(position, index + 1, `the ItemList position ${position} is item ${index + 1}`);
    const panel = projects.find((project) => sameName(item.name, project.title));
    assert.ok(panel, `the ItemList names "${item.name}", which no project panel names`);
    assert.equal(
      panel.slug,
      slugs[index],
      `the ItemList puts ${panel.title} at position ${position}, not ${index + 1}`,
    );
  });
});

test("each project page's previous and next links follow panel order", () => {
  projects.forEach((project, index) => {
    const html = read(`projects/${project.slug}/index.html`);
    const nav = html.match(/<nav class="pp-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const previous = projects[(index - 1 + projects.length) % projects.length];
    const next = projects[(index + 1) % projects.length];
    assert.ok(
      nav.includes(`href="/projects/${previous.slug}/" rel="prev"`),
      `${project.slug}: previous link is ${previous.slug}`,
    );
    assert.ok(
      nav.includes(`href="/projects/${next.slug}/" rel="next"`),
      `${project.slug}: next link is ${next.slug}`,
    );
  });
});
