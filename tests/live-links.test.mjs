import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { buildAll } from "../tools/build-projects.mjs";
import { HOME_MARKDOWN } from "../functions/_agent-docs.js";

/**
 * One live address is written in five places: the #projects panels, the
 * "Things I built" block, the home page's JSON-LD, llms.txt and the agent
 * documents. Nothing makes them one list, so this test does: it reads all five
 * and fails when a project's name or address differs between them.
 *
 * "Same name" ignores punctuation only - "cents.: Personal Expense Tracker" and
 * "cents. Personal Expense Tracker" are one name, a rename is not. The built
 * block is allowed a short label ("TerraLens") when the panel title is longer,
 * because that card is a signpost, not the title.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const SITE = "https://parth-portfolio-wb.pages.dev";
const SITE_HOST = new URL(SITE).host;
const { projects } = await buildAll();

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
const namesProject = (label, title) => {
  const short = words(label);
  const full = words(title);
  return short === full || full.startsWith(`${short} `);
};
const hostOf = (url) => new URL(url).host;

/** The project's own live site, if it publishes one. GitHub and Tableau are not it. */
const ownSites = (project) => [
  ...new Set(
    project.links
      .map((link) => link.href)
      .filter((href) => href.startsWith("https://"))
      .map(hostOf)
      .filter((host) => host.endsWith(".pages.dev") && host !== SITE_HOST),
  ),
];

/**
 * The cards in #built, in page order. cents. stays a project, but its link was
 * removed from this block on 18 December 2026 at Parth's request.
 */
const BUILT_EXCLUDED = new Set(["cents-expense-tracker"]);
const builtCards = () =>
  [...read("index.html").matchAll(/<a class="built-card" href="([^"]+)"[^>]*>\s*<span class="built-name">([^<]+)<\/span>/g)].map(
    (match) => ({ href: match[1], name: decode(match[2]).trim() }),
  );

const homeJsonLd = () => {
  const block = read("index.html").match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, "index.html has a JSON-LD block");
  return JSON.parse(block[1])["@graph"];
};

/** The project entries of a Markdown project list: `- [Name](url)` or `1. [Name](url)`. */
function projectEntries(markdown, heading) {
  const text = markdown.replace(/\r\n/g, "\n");
  const start = text.indexOf(heading);
  assert.ok(start >= 0, `the Markdown has a "${heading}" section`);
  const rest = text.slice(start + heading.length);
  const end = rest.search(/\n## /);
  const body = end >= 0 ? rest.slice(0, end) : rest;

  const entries = [];
  let current = null;
  for (const line of body.split("\n")) {
    const opening = line.match(/^\s{0,3}(?:-|\d+\.)\s+\[([^\]]+)\]\(([^)]+)\)(.*)$/);
    if (opening) {
      current = { name: decode(opening[1]).trim(), url: opening[2], text: opening[3] };
      entries.push(current);
    } else if (current) {
      current.text += ` ${line.trim()}`;
    }
  }
  return entries;
}

const projectPage = (project) => `${SITE}/projects/${project.slug}/`;

test("the built block names the same live addresses as the project panels", () => {
  for (const slug of BUILT_EXCLUDED) {
    assert.ok(projects.some((project) => project.slug === slug), `${slug} stays a project panel`);
  }
  const live = projects.filter((project) => ownSites(project).length && !BUILT_EXCLUDED.has(project.slug));
  const cards = builtCards();

  assert.equal(cards.length, live.length, `${cards.length} built cards for ${live.length} live projects`);
  assert.ok(
    !cards.some((card) => hostOf(card.href) === "cents-app.pages.dev"),
    "cents. has no card in the built block",
  );

  for (const card of cards) {
    const host = hostOf(card.href);
    const panel = projects.find((project) => ownSites(project).includes(host));
    assert.ok(panel, `the built block links ${card.href}, which no project panel publishes`);
    assert.ok(
      panel.links.some((link) => link.href === card.href),
      `the built block links ${card.href}, but the ${panel.title} panel does not carry that address`,
    );
    assert.ok(namesProject(card.name, panel.title), `the built block says "${card.name}" for "${panel.title}"`);
  }

  const listed = new Set(cards.map((card) => hostOf(card.href)));
  for (const project of live) {
    for (const host of ownSites(project)) {
      assert.ok(listed.has(host), `the built block has no card for ${host} (${project.title})`);
    }
  }
});

test("the structured data, llms.txt and the agent docs give each project the panel's name and address", () => {
  const list = homeJsonLd().find((node) => node["@type"] === "ItemList");
  assert.ok(list, "the home page publishes an ItemList");
  assert.equal(list.itemListElement.length, projects.length);

  for (const { item } of list.itemListElement) {
    const panel = projects.find((project) => sameName(item.name, project.title));
    assert.ok(panel, `the JSON-LD names "${item.name}", which no project panel names`);
    assert.ok(
      panel.links.some((link) => link.href === item.url) || item.url === projectPage(panel),
      `the JSON-LD gives ${panel.title} the address ${item.url}, which the panel does not`,
    );
  }

  const surfaces = [
    ["llms.txt", projectEntries(read("llms.txt"), "## Projects")],
    ["functions/_agent-docs.js", projectEntries(HOME_MARKDOWN, "## Selected projects")],
  ];

  for (const [where, entries] of surfaces) {
    assert.equal(entries.length, projects.length, `${where} lists ${entries.length} projects`);
    for (const entry of entries) {
      const panel = projects.find((project) => sameName(entry.name, project.title));
      assert.ok(panel, `${where} names "${entry.name}", which no project panel names`);
      assert.equal(entry.url, projectPage(panel), `${where} links ${panel.title} to ${entry.url}`);

      for (const found of entry.text.match(/https:\/\/[^\s)]+/g) ?? []) {
        const url = found.replace(/[.,;:]+$/, "");
        if (url.startsWith(SITE)) continue;
        assert.ok(
          panel.links.some((link) => link.href === url),
          `${where} gives ${panel.title} the outside address ${url}, which the panel does not`,
        );
      }
    }
  }
});
