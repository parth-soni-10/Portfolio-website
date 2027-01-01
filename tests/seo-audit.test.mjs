import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { buildAll } from "../tools/build-projects.mjs";
import { onRequest } from "../functions/_middleware.js";
import { onRequest as policyRedirect } from "../functions/projects/ucd-policybot.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const SITE = "https://parth-portfolio-wb.pages.dev";
const { projects } = await buildAll();

function metadata(html, name) {
  return html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]+)"`))?.[1];
}

function jsonLd(html) {
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, "JSON-LD block is present");
  return JSON.parse(block[1]);
}

function visibleWords(html) {
  return (html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .match(/[\w’'-]+/g) || []).length;
}

test("home and privacy descriptions fit a search snippet", () => {
  for (const file of ["index.html", "privacy.html"]) {
    const description = metadata(read(file), "description");
    assert.ok(description.length >= 120 && description.length <= 159, `${file}: ${description.length} characters`);
    assert.ok(/[.!?]$/.test(description), `${file} description is a complete sentence`);
  }
});

test("the entity schema names a real headshot, education, credentials and logo", () => {
  const graph = jsonLd(read("index.html"))["@graph"];
  const person = graph.find((node) => node["@type"] === "Person");
  const organization = graph.find((node) => node["@type"] === "Organization");
  assert.equal(person.email, "soni.soni.parth@gmail.com");
  assert.equal(person.alumniOf.length, 2);
  assert.equal(person.hasCredential.length, 5);
  for (const skill of ["Excel", "Snowflake"]) {
    assert.ok(person.knowsAbout.includes(skill), `Person knowsAbout lists ${skill}`);
  }
  assert.equal(person.image.width, 400);
  assert.equal(person.image.height, 400);
  assert.equal(organization.logo.width, 512);
  assert.equal(organization.logo.height, 512);
  for (const file of ["parth-soni.jpg", "icon-512.png", "parth-soni-resume.pdf"]) {
    assert.ok(statSync(join(root, file)).size > 1000, `${file} is a real published asset`);
  }
});

test("the crawlable icon set and manifest reference only published files", () => {
  assert.deepEqual([...readFileSync(join(root, "favicon.ico")).subarray(0, 4)], [0, 0, 1, 0]);
  const manifest = JSON.parse(read("site.webmanifest"));
  assert.equal(manifest.lang, "en-IE");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512"));
  for (const icon of manifest.icons) assert.ok(existsSync(join(root, icon.src.split("?")[0].slice(1))), icon.src);
  for (const file of ["index.html", "privacy.html", "404.html"]) {
    const html = read(file);
    assert.match(html, /href="\/favicon\.svg(?:\?v=[0-9a-f]+)?"/);
    assert.match(html, /href="\/favicon\.ico(?:\?v=[0-9a-f]+)?"/);
    assert.match(html, /href="\/site\.webmanifest(?:\?v=[0-9a-f]+)?"/);
    assert.doesNotMatch(html, /rel="icon" href="data:/);
  }
});

test("every project page has complete search copy, social metadata and real case-study depth", async () => {
  const descriptions = new Set();
  for (const project of projects) {
    const html = read(`projects/${project.slug}/index.html`);
    const description = metadata(html, "description");
    descriptions.add(description);
    assert.ok(description.length >= 120 && description.length <= 159, `${project.slug}: ${description.length}`);
    assert.ok(/[.!?]$/.test(description), `${project.slug} ends on a complete sentence`);
    assert.equal(metadata(html, "og:locale"), "en_IE");
    assert.equal(metadata(html, "og:image:width"), "1200");
    assert.equal(metadata(html, "og:image:height"), "630");
    assert.ok(metadata(html, "article:published_time"));
    assert.ok(metadata(html, "article:modified_time"));
    assert.match(html, /<html lang="en-IE">/);
    assert.match(html, /href="\/site\.webmanifest(?:\?v=[0-9a-f]+)?"/);
    assert.equal((html.match(/<section class="pp-case"/g) || []).length, 6);
    assert.ok(visibleWords(html) > 220, `${project.slug} is not a thin project page`);
    const image = new URL(metadata(html, "og:image")).pathname;
    assert.ok(existsSync(join(root, image.slice(1))), `${project.slug} social image ${image} exists`);
  }
  assert.equal(descriptions.size, projects.length);
});

test("project structured data links each work and breadcrumb to the site entity graph", () => {
  for (const project of projects) {
    const url = `${SITE}/projects/${project.slug}/`;
    const graph = jsonLd(read(`projects/${project.slug}/index.html`))["@graph"];
    const work = graph.find((node) => node["@id"] === `${url}#work`);
    const page = graph.find((node) => node["@type"] === "WebPage");
    const breadcrumb = graph.find((node) => node["@type"] === "BreadcrumbList");
    assert.ok(work, `${project.slug} has a work node`);
    assert.deepEqual(work.author, { "@id": `${SITE}/#parth-soni` });
    assert.deepEqual(work.isPartOf, { "@id": `${SITE}/#website` });
    assert.deepEqual(work.mainEntityOfPage, { "@id": `${url}#webpage` });
    assert.deepEqual(page.breadcrumb, { "@id": `${url}#breadcrumb` });
    assert.equal(breadcrumb.itemListElement.length, 3);
    assert.equal(breadcrumb.itemListElement[2].item, url);
  }
});

test("every sitemap URL carries a real lastmod date and llms.txt describes the Markdown contract accurately", () => {
  const today = new Date().toISOString().slice(0, 10);
  for (const block of read("sitemap.xml").match(/<url>[\s\S]*?<\/url>/g) ?? []) {
    const lastmod = block.match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/);
    assert.ok(lastmod, "a sitemap entry has no lastmod: " + block);
    assert.ok(lastmod[1] <= today, "a sitemap lastmod is in the future: " + lastmod[1]);
  }
  const llms = read("llms.txt").replace(/\r\n/g, "\n");
  assert.ok(llms.includes("Project pages are\nHTML only"));
  assert.ok(llms.includes("seven-dataset Excel and Python"));
  assert.ok(llms.includes(`[CV PDF](${SITE}/cv.pdf)`));
  assert.equal([...llms.matchAll(/https:\/\/parth-portfolio-wb\.pages\.dev\/projects\/[^)]+\//g)].length, 11);
});

test("sitemap.xml parses as XML", () => {
  assert.doesNotThrow(
    () =>
      execFileSync(
        "python3",
        ["-c", "import sys, xml.etree.ElementTree as ET; ET.parse(sys.argv[1])", join(root, "sitemap.xml")],
        { stdio: "pipe" },
      ),
    "sitemap.xml is well-formed XML",
  );
});

test("every sitemap lastmod equals the page file's last commit date", () => {
  const sitemap = read("sitemap.xml");
  const blocks = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)];
  assert.equal(blocks.length, 16, "the sitemap lists all 16 URLs");
  for (const [, block] of blocks) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
    assert.ok(loc && lastmod, `complete sitemap entry: ${block}`);
    const path = new URL(loc).pathname;
    const file =
      path === "/"
        ? "index.html"
        : path.endsWith("/")
          ? `${path.slice(1)}index.html`
          : path.endsWith(".pdf")
            ? path.slice(1)
            : `${path.slice(1)}.html`;
    const committed = execFileSync("git", ["log", "-1", "--format=%cs", "--", file], {
      cwd: root,
      encoding: "utf8",
    }).trim();
    assert.ok(committed, `${file} has a last commit date`);
    assert.equal(lastmod, committed, `${loc}: lastmod ${lastmod} is the last commit date of ${file}`);
  }
});

test("the hero, availability pane, LinkedIn pane and footer use the four target roles and remote or on-site", () => {
  const home = read("index.html");
  const clean = (text) => text.replace(/\s+/g, " ").trim();
  const hero = clean(home.match(/<p class="hero-sub">([\s\S]*?)<\/p>/)?.[1] ?? "");
  assert.equal(
    hero,
    "From raw CSV files to clear dashboards. Open to Data Analyst, Business Analyst, BI Developer and Insights Analyst roles in Dublin, remote or on-site.",
  );
  const linkedin = clean(
    home.match(/id="pane-linkedin"[\s\S]*?<p class="connect-pane-desc">([\s\S]*?)<\/p>/)?.[1] ?? "",
  );
  assert.ok(
    linkedin.includes("Open to Data Analyst, Business Analyst, BI Developer and Insights Analyst roles, remote or on-site."),
    "the LinkedIn pane names the four roles and remote or on-site",
  );
  const availability = clean(
    home.match(/id="pane-availability"[\s\S]*?<p class="connect-pane-desc">([\s\S]*?)<\/p>/)?.[1] ?? "",
  );
  for (const role of ["Data Analyst", "Business Analyst", "BI Developer", "Insights Analyst"]) {
    assert.ok(availability.includes(role), `the availability pane names ${role}`);
  }
  assert.ok(availability.includes("remote or on-site"), "the availability pane says remote or on-site");
  const footer = clean(home.match(/<p class="footer-sub">([\s\S]*?)<\/p>/)?.[1] ?? "");
  assert.ok(footer.includes("Open to Data Analyst, Business Analyst, BI Developer and Insights Analyst roles."));
  assert.ok(footer.includes("remote or on-site"));
  for (const stale of ["boardroom-ready", "available globally", "remote OK", "worldwide"]) {
    assert.ok(!home.includes(stale), `the home page no longer says "${stale}"`);
  }
});

test("each home project link names its project", () => {
  const home = read("index.html");
  assert.ok(!home.includes(">Project page &rarr;</a>"), "no home project link still says Project page");
  for (const project of projects) {
    const anchor = home.match(
      new RegExp(`<a class="spot-link" href="/projects/${project.slug}/">([^<]+)</a>`),
    );
    assert.ok(anchor, `${project.slug}: the home card links its case study`);
    assert.ok(anchor[1].startsWith(`${project.title} `), `${project.slug}: link text "${anchor[1]}" names ${project.title}`);
    assert.ok(anchor[1].endsWith("case study &rarr;"), `${project.slug}: link text names the case study`);
  }
});

test("the Pink Eye card ends on its learning-project limit and Content Tracking says eight views", () => {
  const home = read("index.html");
  assert.ok(home.includes("for real-time camera input, as a learning project, not a diagnosis."));
  assert.ok(!home.includes("self-screen and take timely action"));
  for (const [where, text] of [
    ["llms.txt", read("llms.txt")],
    ["functions/_agent-docs.js", read("functions/_agent-docs.js")],
  ]) {
    assert.ok(text.includes("across eight views"), `${where} says eight views`);
    assert.ok(!text.includes("across six pages"), `${where} has no six-page claim`);
  }
});

test("duplicate and utility surfaces have explicit noindex and assets have the intended cache rules", () => {
  const headers = read("_headers").replace(/\r\n/g, "\n");
  for (const path of ["/index.md", "/privacy.md", "/api/*", "/404", "/404.html"]) {
    assert.match(headers, new RegExp(`${path.replace(/[.*]/g, "\\$&")}\\s*\\n\\s*X-Robots-Tag: noindex`));
  }
  for (const pattern of ["/*.webp", "/*.jpg", "/*.css", "/*.js", "/*.pdf"]) {
    assert.ok(headers.includes(`${pattern}\n  Cache-Control:`), `${pattern} has a cache rule`);
  }
});

async function middlewareRequest(path, { host = "parth-portfolio-wb.pages.dev", accept = "text/html", nextStatus = 200 } = {}) {
  return onRequest({
    request: new Request(`https://${host}${path}`, { headers: { Accept: accept } }),
    next: async () => new Response("<!doctype html><h1>asset</h1>", {
      status: nextStatus,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
  });
}

test("the removed PolicyBot URL sends a permanent redirect to the projects section", async () => {
  const response = await policyRedirect({ request: new Request(`${SITE}/projects/ucd-policybot`) });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), `${SITE}/#projects`);
});

test("Markdown aliases and negotiated Markdown are noindex while the canonical HTML stays indexable", async () => {
  for (const path of ["/index.md", "/privacy.md"]) {
    assert.equal((await middlewareRequest(path)).headers.get("x-robots-tag"), "noindex");
  }
  assert.equal((await middlewareRequest("/", { accept: "text/markdown" })).headers.get("x-robots-tag"), "noindex");
  assert.equal((await middlewareRequest("/")).headers.get("x-robots-tag"), null);
});

test("the direct error document returns 404/noindex and www redirects to the apex", async () => {
  for (const path of ["/404", "/404.html"]) {
    const response = await middlewareRequest(path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
  }
  const redirect = await middlewareRequest("/privacy?q=1", { host: "www.parth-portfolio-wb.pages.dev" });
  assert.equal(redirect.status, 301);
  assert.equal(redirect.headers.get("location"), `${SITE}/privacy?q=1`);
  const customRedirect = await middlewareRequest("/privacy?q=1", { host: "www.portfolio.example" });
  assert.equal(customRedirect.status, 301);
  assert.equal(customRedirect.headers.get("location"), "https://portfolio.example/privacy?q=1");
  const otherHost = await middlewareRequest("/privacy", { host: "www2.portfolio.example" });
  assert.equal(otherHost.status, 200, "only a www. host redirects");
});
