import assert from "node:assert/strict";
import { readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { buildAll } from "../tools/build-projects.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const SITE = "https://parth-portfolio-wb.pages.dev";
const { projects } = await buildAll();

const chartOf = (slug) => JSON.parse(read(`data/projects/${slug}.json`));
const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/&middot;/g, "·").replace(/&[a-z]+;/g, " ");

test("every project has one small data file that answers one question", () => {
  for (const project of projects) {
    const path = `data/projects/${project.slug}.json`;
    assert.ok(existsSync(join(root, path)), `${path} exists`);
    assert.ok(statSync(join(root, path)).size < 8192, `${path} stays small`);

    const chart = JSON.parse(read(path));
    assert.equal(chart.slug, project.slug);
    assert.ok(chart.question.trim().endsWith("?"), `${project.slug}: the chart title is a question`);
    assert.ok(chart.question.length > 20 && chart.question.length < 90, `${project.slug}: question length`);
    assert.ok(typeof chart.unit === "string", `${project.slug}: has a unit`);
    assert.ok(chart.headline?.value && chart.headline?.label, `${project.slug}: has a headline figure`);
    assert.ok(chart.source && chart.source.length > 30, `${project.slug}: names its source`);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(chart.readOn), `${project.slug}: readOn is a date`);
    assert.ok(chart.readOn <= new Date().toISOString().slice(0, 10), `${project.slug}: readOn is not in the future`);

    if (chart.kind === "list") {
      // A project with no publishable figures says so instead of inventing one.
      assert.equal(chart.points.length, 0, `${project.slug}: a list has no invented points`);
      assert.ok(chart.list.length >= 2, `${project.slug}: the list names what it checks`);
      assert.ok(chart.note.length > 40, `${project.slug}: the list explains why there is no chart`);
      continue;
    }

    assert.ok(["bar", "line"].includes(chart.kind), `${project.slug}: kind is bar or line`);
    assert.ok(chart.points.length >= 2, `${project.slug}: a chart needs two readings`);
    const labels = new Set();
    for (const point of chart.points) {
      assert.equal(typeof point.value, "number", `${project.slug}: every value is a number`);
      assert.ok(Number.isFinite(point.value) && point.value >= 0, `${project.slug}: value is finite and not negative`);
      assert.ok(point.label && point.label.length < 28, `${project.slug}: every point has a short date or label`);
      assert.ok(point.display, `${project.slug}: every point has the text the page shows`);
      assert.ok(!labels.has(point.label), `${project.slug}: two points share the label ${point.label}`);
      labels.add(point.label);
    }
  }
});

test("each project page shows the chart, its table and its headline figure", () => {
  for (const project of projects) {
    const chart = chartOf(project.slug);
    const html = read(`projects/${project.slug}/index.html`);

    assert.match(html, new RegExp(`data-chart="/data/projects/${project.slug}\\.json"`), `${project.slug}: figure points at its data file`);
    assert.ok(html.includes(chart.question), `${project.slug}: the question is the chart title`);
    assert.ok(html.includes(`<b>${chart.headline.value}</b>`), `${project.slug}: the headline figure is on the page`);

    if (chart.kind === "list") {
      for (const item of chart.list) assert.ok(html.includes(`<li>${item}</li>`), `${project.slug}: ${item} is listed`);
      continue;
    }

    // The no-script view: every value the chart can show is already text.
    const rows = html.match(/<tr><th scope="row">/g) ?? [];
    assert.equal(rows.length, chart.points.length, `${project.slug}: one table row per reading`);
    for (const point of chart.points) {
      assert.ok(html.includes(`<td>${point.display}</td>`), `${project.slug}: ${point.display} is in the table`);
    }
    assert.match(html, /<div class="pc-plot" data-pc-plot><\/div>/, `${project.slug}: an empty plot the script fills`);
  }
});

test("no page loads the chart code, or a chart library, in its first paint", () => {
  const chartScript = read("project-chart.js");
  assert.ok(chartScript.length < 12000, "the chart code stays small");
  assert.ok(!/Chart\.js|chart\.js\.org|d3\.min|highcharts/i.test(chartScript), "no chart library is pulled in");

  for (const file of ["index.html", ...projects.map((p) => `projects/${p.slug}/index.html`)]) {
    const html = read(file);
    assert.doesNotMatch(html, /<script[^>]+project-chart\.js/, `${file}: the chart code is not a parser-blocking tag`);
  }
  // script.js adds it after the load event, and only on a page that has a chart.
  const script = read("script.js");
  assert.match(script, /document\.querySelector\('\[data-chart\]'\)/);
  assert.match(script, /window\.addEventListener\('load', idle\)/);
  assert.match(script, /script\.src = '\/project-chart\.js'/);
});

test("the proof sheet is one printable A4 page built from the same figures", () => {
  const sheet = read("proof/index.html");
  const sheetCss = read("proof.css");

  assert.match(sheetCss, /@page\s*\{[^}]*size:\s*A4/);
  assert.match(sheetCss, /break-inside:\s*avoid/);
  assert.match(sheetCss, /font-size:\s*10\.5pt/);
  assert.doesNotMatch(sheetCss, /font-size:\s*[0-9](\.\d+)?pt/, "no text prints smaller than 10pt");
  assert.match(sheetCss, /@media print[\s\S]*background:\s*#ffffff/, "print has no dark background");

  // The one script block is JSON-LD: data, never executed. Nothing else runs here.
  const executableScripts = sheet.match(/<script\b(?![^>]*\bapplication\/ld\+json\b)/gi) ?? [];
  assert.deepEqual(executableScripts, [], "the sheet needs no executable script");
  assert.doesNotMatch(sheet, /<style\b/i, "the sheet carries no inline style");

  for (const project of projects) {
    const chart = chartOf(project.slug);
    assert.ok(sheet.includes(`${SITE}/projects/${project.slug}/`), `proof: links ${project.slug}`);
    assert.ok(sheet.includes(`/projects/${project.slug}/`), `proof: shows the ${project.slug} path`);
    assert.ok(sheet.includes(chart.headline.value), `proof: carries the ${project.slug} figure`);
  }

  const items = sheet.match(/<article class="pf-item">/g) ?? [];
  assert.equal(items.length, projects.length, "one item per project");
  assert.ok(sheet.includes("Parth Soni"));
  assert.ok(sheet.includes("soni.soni.parth@gmail.com"));
});

test("the job-ad-scraper source is plain text and never links to itself", () => {
  const chart = chartOf("job-ad-scraper");
  const html = read("projects/job-ad-scraper/index.html");
  assert.equal(chart.sourceUrl, undefined, "a local-only tool has no source URL to link");
  assert.ok(html.includes(`Source: ${chart.source} Read `), "the source reads as plain text");
  assert.ok(!html.includes(`href="https://parth-portfolio-wb.pages.dev/projects/job-ad-scraper/" rel="noopener"`), "the source does not link back to this page");
});

test("the home page offers the proof sheet and the sitemap lists it", () => {
  const home = read("index.html");
  assert.match(home, /<a class="proof-cta" href="\/proof\/">Print one-page proof sheet/);
  assert.ok(textOf(read("sitemap.xml")).includes(`${SITE}/proof/`));
});
