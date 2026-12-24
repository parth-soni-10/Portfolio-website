import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  buildTraffic,
  fetchTraffic,
  hostnameOf,
  nameOf,
  needsRefreshToday,
  windowDays,
  WINDOW_DAYS,
  IRISH_VISA_HOST,
} from "../tools/refresh-traffic.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const DAYS = windowDays("2026-12-22");
const IRISH = "02b43b03c45f4ceab8c50b2cd3779ff5";
const PORTFOLIO = "75120ac1b22647b7a901981a3eba00e8";
const GAMEHOURS = "084d7087c6e04e4d889903c3b64702c3";

const sites = [
  { siteTag: IRISH, host: "(irishvisaupdatetracker.pages.dev)$" },
  { siteTag: PORTFOLIO, host: "(parth-portfolio-wb.pages.dev)$" },
  { siteTag: GAMEHOURS, host: "(gamehours.pages.dev)$" },
];

const rows = [
  { dimensions: { date: "2026-12-15", siteTag: PORTFOLIO }, count: 10, sum: { visits: 8 } },
  { dimensions: { date: "2026-12-21", siteTag: IRISH }, count: 100, sum: { visits: 50 } },
  { dimensions: { date: "2026-12-22", siteTag: IRISH }, count: 200, sum: { visits: 120 } },
  { dimensions: { date: "2026-12-22", siteTag: PORTFOLIO }, count: 5, sum: { visits: 0 } },
];

const sums = (days) => days.reduce(
  (total, day) => ({ pageViews: total.pageViews + day.pageViews, visits: total.visits + day.visits }),
  { pageViews: 0, visits: 0 },
);

test("traffic: the window is the last seven full UTC days plus today", () => {
  assert.equal(WINDOW_DAYS, 8);
  assert.deepEqual(DAYS, [
    "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18",
    "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22",
  ]);
  assert.deepEqual(windowDays("2027-01-02"), [
    "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29",
    "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02",
  ]);
  assert.throws(() => windowDays("2026-02-30"), /not a real date/);
  assert.throws(() => windowDays("22-12-2026"), /not an ISO date/);
});

test("traffic: the site list's host pattern is read, never a guessed tag", () => {
  assert.equal(hostnameOf("(contenttrackerdashboard.pages.dev)$"), "contenttrackerdashboard.pages.dev");
  assert.equal(hostnameOf("terralensearth.pages.dev"), "terralensearth.pages.dev");
  assert.equal(nameOf("irishvisaupdatetracker.pages.dev"), "Irish Visa Tracker");
  assert.equal(nameOf("unknown.pages.dev"), "unknown.pages.dev");
  assert.equal(IRISH_VISA_HOST, "irishvisaupdatetracker.pages.dev");
});

test("traffic: buildTraffic sums every site per day and the Irish Visa tag alone", () => {
  const built = buildTraffic({ today: "2026-12-22", sites, rows });

  assert.equal(built.updatedOn, "2026-12-22");
  assert.equal(built.from, "2026-12-15");
  assert.equal(built.to, "2026-12-22");
  assert.deepEqual(built.allSites.days.map((day) => day.date), DAYS);
  assert.deepEqual(built.allSites.days[0], { date: "2026-12-15", pageViews: 10, visits: 8 });
  assert.deepEqual(built.allSites.days[6], { date: "2026-12-21", pageViews: 100, visits: 50 });
  assert.deepEqual(built.allSites.days[7], { date: "2026-12-22", pageViews: 205, visits: 120 });
  assert.deepEqual(built.allSites.days[5], { date: "2026-12-20", pageViews: 0, visits: 0 }, "a day with no row is a real zero");
  assert.deepEqual(built.allSites.totals, sums(built.allSites.days));
  assert.deepEqual(built.allSites.totals, { pageViews: 315, visits: 178 });

  assert.deepEqual(built.irishVisa.days.map((day) => day.date), DAYS);
  assert.equal(built.irishVisa.name, "Irish Visa Tracker");
  assert.equal(built.irishVisa.host, IRISH_VISA_HOST);
  assert.equal(built.irishVisa.hasData, true);
  assert.deepEqual(built.irishVisa.days[6], { date: "2026-12-21", pageViews: 100, visits: 50 });
  assert.deepEqual(built.irishVisa.days[7], { date: "2026-12-22", pageViews: 200, visits: 120 });
  assert.deepEqual(built.irishVisa.days[0], { date: "2026-12-15", pageViews: 0, visits: 0 });
  assert.deepEqual(built.irishVisa.totals, { pageViews: 300, visits: 170 });

  assert.equal(built.allSites.sitesWithData, 2);
  assert.deepEqual(built.allSites.sitesWithoutData, [{ name: "Game Hours", host: "gamehours.pages.dev" }]);
  const gameHours = built.sites.find((site) => site.name === "Game Hours");
  assert.deepEqual(gameHours, { name: "Game Hours", host: "gamehours.pages.dev", pageViews: 0, visits: 0, hasData: false });
  assert.equal(built.sites.find((site) => site.name === "Irish Visa Tracker").pageViews, 300);
  assert.ok(!JSON.stringify(built).includes("siteTag"), "the file carries no tags or tokens");
});

test("traffic: a list without the Irish Visa site, or a bad row, refuses instead of guessing", () => {
  const noIrish = sites.filter((site) => site.siteTag !== IRISH);
  assert.throws(
    () => buildTraffic({ today: "2026-12-22", sites: noIrish, rows: [] }),
    /no irishvisaupdatetracker\.pages\.dev site — refusing to guess its tag/,
  );
  assert.throws(
    () => buildTraffic({ today: "2026-12-22", sites, rows: [{ dimensions: { date: "2026-12-01", siteTag: IRISH }, count: 1, sum: { visits: 1 } }] }),
    /outside the window/,
  );
  assert.throws(
    () => buildTraffic({ today: "2026-12-22", sites, rows: [{ dimensions: { date: "2026-12-22", siteTag: "f".repeat(32) }, count: 1, sum: { visits: 1 } }] }),
    /unknown site tag/,
  );
  assert.throws(
    () => buildTraffic({ today: "2026-12-22", sites, rows: [{ dimensions: { date: "2026-12-22", siteTag: IRISH }, count: -1, sum: { visits: 1 } }] }),
    /not a non-negative number/,
  );
  assert.throws(
    () => buildTraffic({ today: "2026-12-22", sites, rows: [{ dimensions: { date: "2026-12-22", siteTag: IRISH }, count: 1, sum: {} }] }),
    /not a non-negative number/,
  );
  assert.throws(() => buildTraffic({ today: "2026-12-22", sites: [], rows: [] }), /no sites/);
});

function siteListResponse(result) {
  return { ok: true, status: 200, json: async () => ({ success: true, result }) };
}

function graphqlResponse(rows) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ data: { viewer: { accounts: [{ rumPageloadEventsAdaptiveGroups: rows }] } } }),
  };
}

test("traffic: fetchTraffic reads the RUM site list first, then the GraphQL page loads", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse([
        { site_tag: IRISH, site_token: "secret-site-token", host: "(irishvisaupdatetracker.pages.dev)$", snippet: "…" },
        { site_tag: PORTFOLIO, site_token: "another-secret", host: "(parth-portfolio-wb.pages.dev)$", snippet: "…" },
      ]);
    }
    if (String(url) === "https://api.cloudflare.com/client/v4/graphql") {
      return graphqlResponse([{ count: 5, sum: { visits: 4 }, dimensions: { date: "2026-12-22", siteTag: IRISH } }]);
    }
    throw new Error(`unexpected URL in test: ${url}`);
  };

  const built = await fetchTraffic({
    token: "test-token",
    account: "aa3d5156a2c1f5099f6c1521a54d6aec",
    fetchImpl,
    now: new Date("2026-12-22T15:45:00Z"),
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://api.cloudflare.com/client/v4/accounts/aa3d5156a2c1f5099f6c1521a54d6aec/rum/site_info/list");
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-token");
  assert.equal(calls[1].url, "https://api.cloudflare.com/client/v4/graphql");
  const body = JSON.parse(calls[1].options.body);
  assert.match(body.query, /rumPageloadEventsAdaptiveGroups/);
  assert.match(body.query, /siteTag_in/);
  assert.match(body.query, /limit:\s*500/, "one page of rows is enough for 8 days across the sites");
  assert.deepEqual(body.variables, {
    accountTag: "aa3d5156a2c1f5099f6c1521a54d6aec",
    from: "2026-12-15",
    to: "2026-12-22",
    siteTags: [IRISH, PORTFOLIO],
  });
  assert.equal(built.updatedOn, "2026-12-22");
  assert.equal(built.allSites.totals.pageViews, 5);
  assert.equal(built.irishVisa.totals.pageViews, 5);
  assert.ok(!JSON.stringify(built).includes("secret"), "the site token never reaches the output");
});

test("traffic: fetchTraffic fails on a missing credential, a non-200 or a GraphQL error", async () => {
  await assert.rejects(() => fetchTraffic({ token: "", account: "a".repeat(32) }), /CLOUDFLARE_API_TOKEN is not set/);
  await assert.rejects(() => fetchTraffic({ token: "t", account: "" }), /CLOUDFLARE_ACCOUNT_ID is not set/);

  const forbidden = async () => ({ ok: false, status: 403, json: async () => ({ success: false, errors: [{ message: "Authentication error" }] }) });
  await assert.rejects(
    () => fetchTraffic({ token: "t", account: "a".repeat(32), fetchImpl: forbidden, now: new Date("2026-12-22T00:00:00Z") }),
    /RUM site list answered HTTP 403/,
  );

  const graphqlError = async (url) => {
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse(sites.map((site) => ({ site_tag: site.siteTag, host: site.host })));
    }
    return { ok: true, status: 200, json: async () => ({ errors: [{ message: "not entitled" }] }) };
  };
  await assert.rejects(
    () => fetchTraffic({ token: "t", account: "a".repeat(32), fetchImpl: graphqlError, now: new Date("2026-12-22T00:00:00Z") }),
    /Cloudflare GraphQL returned errors: not entitled/,
  );
});

test("data/traffic.json is a small real-data file the charts can read", () => {
  const path = "data/traffic.json";
  assert.ok(statSync(join(root, path)).size < 8192, "the traffic file stays small");
  const data = JSON.parse(read(path));

  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(data.updatedOn));
  assert.deepEqual(windowDays(data.updatedOn), windowDays(data.to));
  assert.equal(data.from, windowDays(data.updatedOn)[0]);
  assert.equal(data.to, data.updatedOn);
  for (const key of ["allSites", "irishVisa"]) {
    const series = data[key];
    assert.ok(series && series.name, `${key}: has a name`);
    assert.equal(series.days.length, WINDOW_DAYS, `${key}: eight days`);
    assert.deepEqual(series.days.map((day) => day.date), windowDays(data.updatedOn), `${key}: the eight dates in order`);
    for (const day of series.days) {
      assert.deepEqual(Object.keys(day).sort(), ["date", "pageViews", "visits"], `${key} ${day.date}: only the fields the data has`);
      for (const field of ["pageViews", "visits"]) {
        assert.equal(typeof day[field], "number", `${key} ${day.date}: ${field} is a number`);
        assert.ok(Number.isFinite(day[field]) && day[field] >= 0, `${key} ${day.date}: ${field} is finite and not negative`);
      }
    }
    assert.deepEqual(series.totals, sums(series.days), `${key}: totals are the day sums`);
  }

  assert.equal(data.irishVisa.host, IRISH_VISA_HOST);
  assert.equal(data.irishVisa.hasData, data.irishVisa.days.some((day) => day.pageViews > 0 || day.visits > 0));
  assert.ok(Array.isArray(data.sites) && data.sites.length >= 1);
  assert.equal(data.allSites.sitesWithData, data.sites.filter((site) => site.hasData).length);
  assert.deepEqual(
    data.allSites.sitesWithoutData.map((site) => site.host),
    data.sites.filter((site) => !site.hasData).map((site) => site.host),
    "sites with no rows are named, not given invented numbers",
  );
  assert.ok(data.sites.find((site) => site.host === IRISH_VISA_HOST), "the Irish Visa Tracker is in the site list");
  const text = read(path);
  assert.ok(!/site_token|Bearer |cfut_|gho_/i.test(text), "no token or credential is in the traffic file");
  assert.ok(!/click/i.test(text), "the traffic file carries no click figure, because Cloudflare has none");
});

test("the home page reads only the static traffic file and never calls Cloudflare", () => {
  const home = read("index.html");
  const script = read("script.js");
  const chart = read("traffic-chart.js");

  assert.match(home, /data-traffic-chart="allSites"/);
  assert.match(home, /data-traffic-chart="irishVisa"/);
  assert.ok(home.includes("Traffic, day by day"));
  assert.ok(home.includes("data/traffic.json"), "the source line names the file");
  assert.ok(home.includes("fetched once a day"), "the source line says the file is refreshed once a day");
  assert.ok(home.includes("already carries today's date (UTC)"), "the source line says the job checks the file's date first");
  assert.ok(!home.includes("08:00 Dublin time"), "the source line no longer promises an 08:00 refresh");
  assert.ok(home.includes("no click count"), "the page says plainly that Cloudflare has no clicks");
  assert.match(chart, /vs yesterday/, "the chart shows the change from the previous day");
  assert.match(chart, /tr-delta/, "the table shows the change from the previous day");
  assert.match(script, /script\.src = '\/traffic-chart\.js'/);
  assert.match(script, /window\.addEventListener\('load', idle\)/);
  assert.match(chart, /fetch\(SOURCE, \{ credentials: 'same-origin', cache: 'no-store' \}\)/);
  assert.match(chart, /const SOURCE = '\/data\/traffic\.json'/);
  for (const [name, text] of [["index.html", home], ["script.js", script], ["traffic-chart.js", chart]]) {
    assert.ok(!text.includes("api.cloudflare.com"), `${name} makes no Cloudflare API call`);
    assert.ok(!text.includes("CLOUDFLARE_API_TOKEN"), `${name} never names the token`);
    assert.ok(!/cfut_/.test(text), `${name} carries no token`);
  }
  const routes = JSON.parse(read("_routes.json"));
  assert.ok(routes.exclude.includes("/data/traffic.json"), "the middleware is kept off the static traffic file");
});

test("traffic: needsRefreshToday trusts data/traffic.json's updatedOn, not the run's hour", () => {
  const file = read("data/traffic.json");
  const data = JSON.parse(file);
  assert.equal(needsRefreshToday(file, data.updatedOn).needs, false, "the same UTC date is already refreshed");
  const nextDay = windowDays(data.updatedOn)[windowDays(data.updatedOn).length - 1];
  const later = new Date(`${nextDay}T00:00:00Z`);
  later.setUTCDate(later.getUTCDate() + 1);
  const tomorrow = later.toISOString().slice(0, 10);
  assert.deepEqual(needsRefreshToday(file, tomorrow), { needs: true, updatedOn: data.updatedOn, today: tomorrow });
  assert.equal(needsRefreshToday(file, tomorrow).needs, true, "a new UTC date needs a refresh even if the run is late");
  assert.equal(needsRefreshToday("", data.updatedOn).needs, true, "a missing file needs a refresh");
  assert.equal(needsRefreshToday("not json", data.updatedOn).needs, true, "malformed JSON needs a refresh");
  assert.equal(needsRefreshToday("{}", data.updatedOn).needs, true, "a missing updatedOn needs a refresh");
  assert.equal(needsRefreshToday('{"updatedOn":"yesterday"}', data.updatedOn).needs, true, "a bad updatedOn needs a refresh");
  assert.equal(needsRefreshToday(file, data.updatedOn).updatedOn, data.updatedOn);
});

test("the traffic refresh workflow runs every 30 minutes, decides from the file's date, uses repo secrets and commits as Parth Soni", () => {
  const workflow = read(".github/workflows/refresh-traffic.yml");
  assert.match(workflow, /^name: Refresh daily traffic$/m);
  const crons = [...workflow.matchAll(/cron:\s*["']([^"']+)["']/g)].map((match) => match[1].trim());
  assert.deepEqual(crons, ["10,40 * * * *"], "every 30 minutes, off the hour, so a late or missed run is retried soon");
  for (const cron of crons) assert.equal(cron.split(/\s+/).length, 5, "a five-field cron in UTC");
  assert.ok(!/TZ=Europe\/Dublin/.test(workflow), "no Dublin hour gate remains");
  assert.ok(!/^\s*gate:/m.test(workflow), "the gate job is removed");
  assert.ok(!/outputs\.run\b/.test(workflow), "no gate output is used");
  assert.match(workflow, /node tools\/refresh-traffic\.mjs --needs-refresh/, "the job asks the tool from the real data first");
  assert.ok(workflow.includes('tee -a "$GITHUB_OUTPUT"') || workflow.includes('>> "$GITHUB_OUTPUT"'), "the decision reaches the next steps");
  assert.match(workflow, /id: due/);
  assert.match(workflow, /if: steps\.due\.outputs\.needs == 'true'/, "refresh, check and commit only when today's date is missing");
  assert.match(workflow, /if: steps\.due\.outputs\.needs != 'true'/, "a repeat run reports that today is already done");
  assert.doesNotMatch(workflow.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n"), /weekly/i, "the refresh is daily now");
  assert.match(workflow, /workflow_dispatch:\s*\{\}/, "manual runs are enabled");
  assert.match(workflow, /permissions:\s*\n\s*contents:\s*write/);
  assert.match(workflow, /CLOUDFLARE_API_TOKEN:\s*\$\{\{\s*secrets\.CLOUDFLARE_API_TOKEN\s*\}\}/);
  assert.match(workflow, /CLOUDFLARE_ACCOUNT_ID:\s*\$\{\{\s*secrets\.CLOUDFLARE_ACCOUNT_ID\s*\}\}/);
  assert.match(workflow, /node tools\/refresh-traffic\.mjs/);
  assert.match(workflow, /git config user\.name "Parth Soni"/);
  assert.match(workflow, /git config user\.email "76111886\+parth-soni-10@users\.noreply\.github\.com"/);
  assert.doesNotMatch(workflow, /github-actions\[bot\]|Freebuff/);
  assert.match(workflow, /git add -u/);
  assert.match(workflow, /git diff --cached --quiet/);
  assert.match(workflow, /node --test tests\/\*\.test\.mjs/);
  assert.ok(!/cfut_|gho_/.test(workflow), "no credential is written in the workflow");
});
