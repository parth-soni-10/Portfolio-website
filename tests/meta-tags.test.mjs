import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  AUTHOR,
  OG_IMAGE_ALT,
  SITE,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
} from "../tools/site-meta.mjs";

/**
 * The meta tags must match the page and the web app manifest. The home page's
 * title, description and author are the source (also exported from
 * tools/site-meta.mjs); the manifest and the generated pages are held to them,
 * so the HTML, a shared link and the installed app cannot drift apart. The
 * visible copy is unchanged.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const projectPages = readdirSync(join(root, "projects"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => `projects/${entry.name}/index.html`);
const publishedPages = ["index.html", "privacy.html", "analysis/index.html", "proof/index.html", "404.html", ...projectPages];

const meta = (html, name) =>
  html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1];

function jsonLd(html) {
  const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(block, "the page carries a JSON-LD block");
  return JSON.parse(block[1])["@graph"];
}

test("the home page's title, description and author are the one source", () => {
  const home = read("index.html");
  const title = home.match(/<title>([^<]*)<\/title>/)?.[1];
  assert.equal(title, SITE_TITLE);
  assert.equal(meta(home, "description"), SITE_DESCRIPTION);
  assert.equal(meta(home, "author"), AUTHOR);
  assert.equal(meta(home, "og:title"), SITE_TITLE);
  assert.equal(meta(home, "twitter:title"), SITE_TITLE);
  assert.equal(meta(home, "og:site_name"), SITE_NAME);
  assert.equal(meta(home, "og:image:alt"), OG_IMAGE_ALT);
  assert.equal(meta(home, "twitter:image:alt"), OG_IMAGE_ALT);

  const graph = jsonLd(home);
  assert.equal(graph.find((node) => node["@type"] === "WebSite").name, SITE_TITLE);
  assert.equal(graph.find((node) => node["@type"] === "ProfilePage").name, SITE_TITLE);
});

test("the web app manifest carries the same title and description as the page", () => {
  const home = read("index.html");
  const manifest = JSON.parse(read("site.webmanifest"));
  assert.equal(manifest.name, home.match(/<title>([^<]*)<\/title>/)?.[1]);
  assert.equal(manifest.name, SITE_TITLE);
  assert.equal(manifest.description, meta(home, "description"));
  assert.equal(manifest.description, SITE_DESCRIPTION);
  assert.equal(manifest.lang, home.match(/<html lang="([^"]+)"/)?.[1]);
  assert.equal(manifest.theme_color, meta(home, "theme-color"));
  assert.equal(manifest.background_color, meta(home, "theme-color"));
  assert.equal(manifest.start_url, new URL(meta(home, "og:url")).pathname);
  assert.equal(meta(home, "og:url"), `${SITE}/`);
});

test("every published page's meta and Open Graph tags agree with the page", () => {
  for (const page of [...publishedPages, "tools/resume.html"]) {
    const html = read(page);
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
    const description = meta(html, "description");
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.ok(title && title.length > 3, `${page}: has a title`);
    if (page !== "tools/resume.html" && page !== "404.html") {
      assert.ok(description && description.length > 20, `${page}: has a description`);
      assert.ok(canonical, `${page}: has a canonical URL`);
    }
    if (meta(html, "og:title") !== undefined) {
      assert.equal(meta(html, "og:title"), meta(html, "twitter:title"), `${page}: og and twitter title agree`);
      assert.ok(meta(html, "og:description")?.length > 20, `${page}: has an og description`);
      assert.ok(meta(html, "twitter:description")?.length > 20, `${page}: has a twitter description`);
      assert.equal(meta(html, "og:url"), canonical, `${page}: og:url is the canonical URL`);
      assert.equal(meta(html, "og:site_name"), SITE_NAME, `${page}: same site name`);
      const image = meta(html, "og:image");
      const path = new URL(image, SITE).pathname;
      assert.ok(existsSync(join(root, path.slice(1))), `${page}: og:image ${path} exists`);
      assert.equal(new URL(meta(html, "og:url"), SITE).host, new URL(SITE).host, `${page}: same host`);
    }
  }

  for (const page of ["analysis/index.html", "proof/index.html", ...projectPages]) {
    const html = read(page);
    const description = meta(html, "description");
    if (meta(html, "og:description") !== undefined) {
      assert.equal(meta(html, "og:description"), description, `${page}: og description is the page description`);
      assert.equal(meta(html, "twitter:description"), description, `${page}: twitter description is the page description`);
    }
    const pageNode = jsonLd(html).find((node) => node["@type"] === "WebPage");
    assert.equal(pageNode.description, description, `${page}: structured-data description is the page description`);
  }
});

test("the proof sheet carries Open Graph and Twitter preview tags", () => {
  const html = read("proof/index.html");
  const title = "Proof sheet | Parth Soni";
  assert.equal(meta(html, "og:title"), title);
  assert.equal(meta(html, "twitter:title"), title);
  assert.equal(meta(html, "og:description"), meta(html, "description"));
  assert.equal(meta(html, "twitter:description"), meta(html, "description"));
  assert.equal(meta(html, "og:url"), `${SITE}/proof/`);
  assert.match(meta(html, "og:image"), new RegExp(`^${SITE.replace(/\./g, "\\.")}/og-card\\.png(?:\\?v=[0-9a-f]+)?$`));
  assert.equal(meta(html, "og:image:width"), "1200");
  assert.equal(meta(html, "og:image:height"), "630");
  assert.match(meta(html, "twitter:image"), new RegExp(`^${SITE.replace(/\./g, "\\.")}/og-card\\.png(?:\\?v=[0-9a-f]+)?$`));
  assert.equal(meta(html, "twitter:card"), "summary_large_image");
});
