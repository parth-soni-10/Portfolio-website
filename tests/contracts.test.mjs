import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { test } from "node:test";

import contracts from "../site-contracts.js";
import aggregate from "../dash-aggregate.js";
import feed from "../medium-feed.js";
import { buildAll } from "../tools/build-projects.mjs";

/**
 * Three agreements that used to live only in convention are named in
 * site-contracts.js: the shims' browser globals and exports, the embedded
 * dashboard snapshot keys, and the #projects panel class names the generator
 * reads. Both sides read that file, and these tests pin each side to it so a
 * rename cannot break the build silently.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));

function browserContext(extra = {}) {
  const sandbox = { ...extra };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  return sandbox;
}

test("site-contracts.js publishes the same frozen contract in the browser and in Node", () => {
  const sandbox = browserContext();
  vm.runInContext(read("site-contracts.js"), sandbox, { filename: "site-contracts.js" });
  assert.ok(sandbox.SiteContracts, "browser global SiteContracts exists");
  assert.deepEqual(plain(sandbox.SiteContracts), plain(contracts));
  assert.ok(Object.isFrozen(contracts));
  assert.ok(Object.isFrozen(contracts.shims));
  assert.ok(Object.isFrozen(contracts.fallback));
  assert.ok(Object.isFrozen(contracts.panelClasses));
});

test("every module.exports shim publishes exactly the names site-contracts.js lists", () => {
  const nodeApis = { "dash-aggregate.js": aggregate, "medium-feed.js": feed };
  for (const [file, contract] of Object.entries(contracts.shims)) {
    const api = nodeApis[file];
    assert.ok(api, `${file} loads in Node`);
    assert.deepEqual(
      Object.keys(api).sort(),
      [...contract.exports].sort(),
      `${file}: module.exports matches the contract`,
    );

    const sandbox = browserContext();
    vm.runInContext(read("site-contracts.js"), sandbox, { filename: "site-contracts.js" });
    vm.runInContext(read(file), sandbox, { filename: file });
    const browserApi = sandbox[contract.global];
    assert.ok(browserApi, `${file}: publishes window.${contract.global}`);
    assert.deepEqual(
      Object.keys(browserApi).sort(),
      [...contract.exports].sort(),
      `${file}: ${contract.global} matches the contract`,
    );
  }
});

test("both sides of each shim read the contract, not the names it owns", () => {
  /* The home page no longer carries the below-fold kits as parser-time tags:
     script.js loads them in dependency order as soon as it runs, with home.js
     last, so the load event waits for them. The order is read from that loader
     list. */
  const controller = read("script.js");
  const listMatch = controller.match(/const KITS = \[([\s\S]*?)\];/);
  assert.ok(listMatch, "script.js holds the kit loader list");
  const order = [...listMatch[1].matchAll(/'([^']+)'/g)].map((match) => match[1].replace(/^\//, ""));
  const at = (name) => order.indexOf(name);
  assert.ok(at("site-contracts.js") >= 0, "the home page loads site-contracts.js");
  assert.ok(at("site-contracts.js") < at("dash-aggregate.js"), "the contract loads before dash-aggregate.js");
  assert.ok(at("site-contracts.js") < at("medium-feed.js"), "the contract loads before medium-feed.js");
  assert.ok(at("dash-aggregate.js") < at("home.js"), "dash-aggregate.js loads before home.js");
  assert.ok(at("medium-feed.js") < at("home.js"), "medium-feed.js loads before home.js");
  assert.equal(at("home.js"), order.length - 1, "home.js runs last, after every kit");
  assert.ok(controller.includes("Start now, while the page loads"), "the kits load without blocking the first paint, before the load event ends");

  const script = read("script.js") + "\n" + read("home.js");
  assert.ok(!/window\.(DashAggregate|MediumFeed)\b/.test(script), "script.js and home.js do not name the browser globals themselves");
  assert.ok(script.includes("window.SiteContracts"), "the page behaviour reads the contract");

  const consumers = {
    "dash-aggregate.js": {
      "home.js": ["buildLive", "MONTH_NAMES"],
      "tools/refresh-charts.mjs": ["buildLive", "MONTH_NAMES"],
      "tools/snapshot-dashboard-fallback.mjs": ["buildLive"],
    },
    "medium-feed.js": {
      "home.js": ["FEED_URL", "latestPosts"],
      "functions/api/medium.js": ["FEED_SOURCE", "parseFeed"],
      "tools/snapshot-medium-fallback.mjs": ["FEED_SOURCE", "parseFeed", "latestPosts"],
    },
  };
  for (const [file, readers] of Object.entries(consumers)) {
    for (const [reader, names] of Object.entries(readers)) {
      for (const name of names) {
        assert.ok(
          contracts.shims[file].exports.includes(name),
          `${reader} reads ${name} from ${file}, which site-contracts.js does not list`,
        );
      }
    }
  }
});

test("the FALLBACK keys come from site-contracts.js on both sides", () => {
  const keys = Object.values(contracts.fallback);
  const script = read("script.js") + "\n" + read("home.js");
  const block = script.match(/\/\* SNAPSHOT:START \*\/([\s\S]*?)\/\* SNAPSHOT:END \*\//);
  assert.ok(block, "home.js carries the SNAPSHOT block");
  const sandbox = browserContext();
  vm.runInContext(`${block[1]}\nglobalThis.__fallbackKeys = Object.keys(FALLBACK);`, sandbox);
  assert.deepEqual(plain(sandbox.__fallbackKeys), keys, "the committed FALLBACK object has exactly the contract keys");

  const built = aggregate.buildLive([
    { Name: "Example", Year: "2025", Screentime: "60", Type: "Movie", Month: "January", "Details/Genre": "Drama" },
  ]);
  assert.deepEqual(
    Object.keys(built),
    keys.filter((key) => key !== contracts.fallback.taken),
    "buildLive() returns exactly the non-taken FALLBACK keys",
  );

  assert.ok(script.includes("DASH_CONTRACT.fallback"), "script.js reads the keys from the contract");
  const tool = read("tools/snapshot-dashboard-fallback.mjs");
  assert.ok(tool.includes("import contracts from '../site-contracts.js'"), "the snapshot tool imports the contract");
  assert.ok(tool.includes("contracts.fallback"), "the snapshot tool reads the keys from the contract");
});

test("the panel classes the generator reads are named in site-contracts.js and present in index.html", async () => {
  const C = contracts.panelClasses;
  const home = read("index.html");
  const start = home.indexOf(`<div class="${C.panels}"`);
  const end = home.indexOf(`<p class="${C.hint}">`, start);
  assert.ok(start >= 0 && end > start, "#projects has the contract's panels and hint markers");
  const body = home.slice(start, end);
  const hasClass = (html, name) => new RegExp(`class="[^"]*\\b${name}\\b`).test(html);
  for (const [field, name] of Object.entries(C)) {
    if (field === "countLabel" || field === "countNum" || field === "hint") {
      assert.ok(hasClass(home, name), `index.html carries .${name}`);
    } else {
      assert.ok(hasClass(body, name), `#projects carries .${name}`);
    }
  }

  const { projects, pages } = await buildAll();
  assert.equal(projects.length, 11);
  for (const project of projects) {
    assert.ok(project.media, `${project.slug}: media read through the contract`);
    assert.ok(project.tags.length, `${project.slug}: tags read through the contract`);
    assert.ok(project.links.length, `${project.slug}: links read through the contract`);
    assert.ok(project.description, `${project.slug}: description read through the contract`);
    const html = pages.get(`projects/${project.slug}/index.html`);
    if (project.links.some((link) => link.href !== `/projects/${project.slug}/`)) {
      assert.ok(html.includes(`class="${C.link}"`), `${project.slug}: generated page uses the contract link class`);
    }
    assert.ok(html.includes(`class="${C.tag}"`), `${project.slug}: generated page uses the contract tag class`);
    assert.ok(html.includes(`class="${C.num}"`), `${project.slug}: generated page uses the contract number class`);
  }
});
