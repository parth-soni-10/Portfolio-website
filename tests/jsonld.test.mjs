import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { readProjects } from "../tools/project-panels.mjs";

/**
 * The JSON-LD invariant, decided 12 Dec 2026:
 *
 *   /privacy is the only published page without a structured-data block, and
 *   every other page keeps the one it has.
 *
 * A legal notice describes no person, no work and no trail of pages, so a block
 * there would restate the <title> and the description and mark up nothing. The
 * rest of the site does describe something - a person, a website, a project page
 * with the work on it - so its blocks stay, and this test fails if one of them
 * quietly disappears or a block turns up on /privacy.
 *
 * The page list is the sitemap's: a page a crawler is invited to is a page this
 * rule covers. 404.html (noindex) and tools/resume.html (the source for the
 * printed PDF, never published) are checked at the end as deliberately empty.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const SITE = "https://parth-portfolio-wb.pages.dev";
const BLOCK = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;

const projectSlugs = readdirSync(join(root, "projects"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

/** Page path (as the sitemap writes it) → its file, its own node type, and whether it carries a work node. */
const PAGES = {
  "/": { file: "index.html", type: "ProfilePage" },
  "/analysis/": { file: "analysis/index.html", type: "WebPage" },
  "/proof/": { file: "proof/index.html", type: "WebPage" },
  "/privacy": { file: "privacy.html", type: null },
};
for (const slug of projectSlugs) {
  PAGES[`/projects/${slug}/`] = { file: `projects/${slug}/index.html`, type: "WebPage", work: true };
}

const blocksOf = (html) => [...html.matchAll(BLOCK)].map((match) => match[1]);

function parsedBlocks(file) {
  const raw = blocksOf(read(file));
  assert.equal(raw.length, 1, `${file}: exactly one JSON-LD block`);
  return raw.map((text) => JSON.parse(text));
}

const nodesOf = (data) => {
  const nodes = Array.isArray(data["@graph"]) ? data["@graph"] : [data];
  assert.ok(nodes.length > 0, "the block is not empty");
  return nodes;
};

test("the sitemap lists exactly the pages this rule covers", () => {
  const listed = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1].replace(SITE, ""))
    // /cv.pdf is a published file, not a page: the sitemap lists it so a crawler
    // can index the PDF, and a PDF carries no structured data to check.
    .filter((path) => !path.endsWith(".pdf"));
  assert.deepEqual(listed.sort(), Object.keys(PAGES).sort());
});

test("/privacy is the only page without a JSON-LD block", () => {
  for (const [path, page] of Object.entries(PAGES)) {
    const count = blocksOf(read(page.file)).length;
    const expected = page.type === null ? 0 : 1;
    assert.equal(
      count,
      expected,
      page.type === null
        ? `${path} must carry no JSON-LD block - it is the one page that describes nothing`
        : `${path} keeps its JSON-LD block (${count} found, 1 expected)`,
    );
  }
});

test("every block parses as JSON and points at its own page", () => {
  for (const [path, page] of Object.entries(PAGES)) {
    if (page.type === null) continue;
    const url = `${SITE}${path}`;
    for (const data of parsedBlocks(page.file)) {
      assert.equal(data["@context"], "https://schema.org", `${path}: schema.org context`);
      for (const node of nodesOf(data)) {
        const types = [].concat(node["@type"] ?? []);
        assert.ok(types.length > 0 && types.every((type) => typeof type === "string"), `${path}: every node has an @type`);
        if (typeof node["@id"] === "string") {
          assert.ok(node["@id"].startsWith(`${url}#`), `${path}: ${node["@id"]} is an id on this page`);
        }
        // A url on this site is this page, or a file it publishes - never another page.
        if (typeof node.url === "string" && node.url.startsWith(SITE) && !/\.[a-z0-9]+$/i.test(node.url)) {
          assert.equal(node.url, url, `${path}: ${types.join(",")} names its own page`);
        }
      }
    }
  }
});

test("each page node names the right type, and a project page carries its work", () => {
  const panels = new Map(readProjects(read("index.html")).map((panel) => [panel.slug, panel]));
  for (const [path, page] of Object.entries(PAGES)) {
    if (page.type === null) continue;
    const url = `${SITE}${path}`;
    const nodes = parsedBlocks(page.file).flatMap(nodesOf);
    const pageNode = nodes.find((node) => [].concat(node["@type"] ?? []).includes(page.type));
    assert.ok(pageNode, `${path}: a ${page.type} node`);
    assert.equal(pageNode.url, url, `${path}: the ${page.type} names this page`);

    if (page.work) {
      const work = nodes.find((node) =>
        [].concat(node["@type"] ?? []).some((type) => type === "SoftwareApplication" || type === "CreativeWork"),
      );
      assert.ok(work, `${path}: the project itself is a node`);
      const slug = path.split("/")[2];
      const outward = panels
        .get(slug)
        .links.map((link) => link.href)
        .filter((href) => /^https:\/\//.test(href) && !href.startsWith("https://medium.com/@"));
      assert.equal(
        work.url,
        outward[0] ?? url,
        `${path}: the work names its live address (or this page when it has no outward link)`,
      );
      assert.equal(work["@id"], `${url}#work`);
    } else {
      assert.equal(pageNode.isPartOf["@id"], `${SITE}/#website`, `${path}: the page belongs to the site`);
    }
  }

  const home = parsedBlocks("index.html").flatMap(nodesOf);
  const person = home.find((node) => node["@type"] === "Person");
  const website = home.find((node) => node["@type"] === "WebSite");
  assert.equal(person["@id"], `${SITE}/#parth-soni`);
  assert.equal(website.url, `${SITE}/`);
});

test("a breadcrumb trail ends on the page it is on", () => {
  for (const [path, page] of Object.entries(PAGES)) {
    if (page.type === null) continue;
    const url = `${SITE}${path}`;
    const trail = parsedBlocks(page.file)
      .flatMap(nodesOf)
      .find((node) => node["@type"] === "BreadcrumbList");
    if (path === "/") {
      assert.equal(trail, undefined, "the home page is the root of the trail, so it has none");
      continue;
    }
    assert.ok(trail, `${path}: carries a breadcrumb trail`);
    const items = trail.itemListElement;
    assert.deepEqual(
      items.map((item) => item.position),
      items.map((_, index) => index + 1),
      `${path}: positions run 1..${items.length}`,
    );
    assert.equal(items[0].item, `${SITE}/`, `${path}: the trail starts at the home page`);
    assert.equal(items.at(-1).item, url, `${path}: the trail ends on this page`);
  }
});

test("the pages that are deliberately not indexed carry no block", () => {
  for (const file of ["404.html", "tools/resume.html"]) {
    assert.equal(blocksOf(read(file)).length, 0, `${file} carries no JSON-LD`);
  }
  assert.match(read("404.html"), /<meta name="robots" content="noindex"/, "404.html stays noindex");
});
