import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { buildAll } from "../tools/build-projects.mjs";
import { HOME_MARKDOWN } from "../functions/_agent-docs.js";

/**
 * The counts and the project text are plain words in five files, and nothing
 * read them. "Eleven project pages" survived a project being removed; a figure
 * written in llms.txt could disagree with the panel it came from and no job
 * would say so.
 *
 * This reads the real page list - the #projects panels - and fails when a
 * published count is not that number, or when a project's name or figures have
 * drifted between the panel, llms.txt and the agent documents.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const { projects } = await buildAll();

const COUNT_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];
const word = (n) => {
  assert.ok(n >= 0 && n < COUNT_WORDS.length, `no number word for ${n}`);
  return COUNT_WORDS[n];
};
const Capital = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;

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
  let current = null;
  for (const line of body.split("\n")) {
    const opening = line.match(/^\s{0,3}(?:-|\d+\.)\s+\[([^\]]+)\]\(([^)]+)\)(.*)$/);
    if (opening) {
      current = { name: decode(opening[1]).trim(), text: opening[3] };
      entries.push(current);
    } else if (current) {
      current.text += ` ${line.trim()}`;
    }
  }
  return entries;
}

/** Every written count says the number of panels it counts. */
test("every published count is the number of projects the panels hold", () => {
  const count = projects.length;
  const home = read("index.html");

  const block = home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, "index.html has a JSON-LD block");
  const list = JSON.parse(block[1])["@graph"].find((node) => node["@type"] === "ItemList");
  assert.equal(list.numberOfItems, count, "the JSON-LD numberOfItems is the number of panels");
  assert.equal(list.itemListElement.length, count, "one ListItem per panel");

  const cards = (home.match(/class="built-card"/g) ?? []).length;
  const intro = home.match(/<p class="built-intro">([^<]+)<\/p>/)?.[1].trim();
  assert.ok(intro, "the built block keeps its intro line");
  assert.match(intro, /tools I built/, `the built block describes itself as tools I built: "${intro}"`);
  assert.equal(
    intro.split(" ")[0],
    Capital(word(cards)),
    `the built block says "${intro.split(" ")[0]}" for ${cards} live cards`,
  );

  const surfaces = [
    ["llms.txt", read("llms.txt")],
    ["functions/_agent-docs.js", HOME_MARKDOWN],
  ];
  for (const [where, text] of surfaces) {
    const said = [...text.matchAll(/([A-Z][a-z]+) project pages/g)].map((match) => match[1]);
    assert.ok(said.length, `${where} names the number of project pages`);
    for (const saidWord of said) {
      assert.equal(saidWord, Capital(word(count)), `${where} says "${saidWord} project pages" for ${count} projects`);
    }
  }

  for (const where of ["proof/index.html", "tools/build-proof.mjs"]) {
    const said = [...read(where).matchAll(/([A-Z][a-z]+) projects, one key figure each/g)].map((match) => match[1]);
    assert.ok(said.length, `${where} names the number of projects`);
    for (const saidWord of said) {
      assert.equal(saidWord, Capital(word(count)), `${where} says "${saidWord} projects" for ${count} projects`);
    }
  }
});

/** Each project keeps its name and its published figures in every surface. */
test("each project keeps its name and its figures in llms.txt and the agent docs", () => {
  const surfaces = [
    ["llms.txt", projectEntries(read("llms.txt"), "## Projects")],
    ["functions/_agent-docs.js", projectEntries(HOME_MARKDOWN, "## Selected projects")],
  ];

  for (const [where, entries] of surfaces) {
    assert.equal(entries.length, projects.length, `${where} lists ${entries.length} projects`);

    for (const entry of entries) {
      const panel = projects.find((project) => sameName(entry.name, project.title));
      assert.ok(panel, `${where} names "${entry.name}", which no project panel names`);

      // A figure is the part most likely to drift: 61,154 rows is either the
      // number on the panel or it is a claim the page does not make.
      const description = decode(panel.description).replace(/,/g, "");
      // Addresses carry digits too (parth-soni-10); a figure is in the prose.
      const prose = entry.text.replace(/https:\/\/\S+/g, " ");
      for (const found of prose.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
        const figure = found.replace(/,/g, "");
        assert.ok(
          description.includes(figure),
          `${where} gives ${panel.title} the figure ${found}, which its panel does not publish`,
        );
      }
    }
  }
});
