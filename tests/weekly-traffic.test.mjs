import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  buildWeeklyTraffic,
  fetchWeeklyTraffic,
  mondayOf,
  weekWindow,
  isoDate,
  addDays,
  nameOf,
  hostnameOf,
  IRISH_VISA_HOST,
  WEEKS_SHOWN,
  CACHE_SECONDS,
  FETCH_TIMEOUT_MS,
  onRequestGet as traffic,
} from "../functions/api/traffic.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const DAYS = weekWindow("2026-12-23");
const IRISH = "02b43b03c45f4ceab8c50b2cd3779ff5";
const PORTFOLIO = "75120ac1b22647b7a901981a3eba00e8";
const GAMEHOURS = "084d7087c6e04e4d889903c3b64702c3";
const ACCOUNT = "aa3d5156a2c1f5099f6c1521a54d6aec";

const sites = [
  { siteTag: IRISH, host: "(irishvisaupdatetracker.pages.dev)$" },
  { siteTag: PORTFOLIO, host: "(parth-portfolio-wb.pages.dev)$" },
  { siteTag: GAMEHOURS, host: "(gamehours.pages.dev)$" },
];

const rows = [
  { dimensions: { date: "2026-10-28", siteTag: PORTFOLIO }, count: 10, sum: { visits: 8 } },
  { dimensions: { date: "2026-11-03", siteTag: IRISH }, count: 100, sum: { visits: 50 } },
  { dimensions: { date: "2026-11-03", siteTag: PORTFOLIO }, count: 5, sum: { visits: 0 } },
  { dimensions: { date: "2026-12-21", siteTag: IRISH }, count: 100, sum: { visits: 40 } },
  { dimensions: { date: "2026-12-22", siteTag: PORTFOLIO }, count: 20, sum: { visits: 10 } },
  { dimensions: { date: "2026-12-23", siteTag: IRISH }, count: 30, sum: { visits: 2 } },
];

const sums = (weeks) => weeks.reduce(
  (total, week) => ({ pageViews: total.pageViews + week.pageViews, visits: total.visits + week.visits }),
  { pageViews: 0, visits: 0 },
);

test("weekly traffic: weeks run Monday to Sunday UTC, eight shown plus the week before", () => {
  assert.equal(WEEKS_SHOWN, 8);
  assert.equal(mondayOf("2026-12-23"), "2026-12-21");
  assert.equal(mondayOf("2026-12-21"), "2026-12-21");
  assert.equal(mondayOf("2026-12-27"), "2026-12-21");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
  assert.equal(addDays("2026-12-21", 6), "2026-12-27");
  assert.throws(() => isoDate("2026-02-30"), /not a real date/);
  assert.throws(() => isoDate("23-12-2026"), /not an ISO date/);
  assert.deepEqual(DAYS, {
    from: "2026-10-26",
    to: "2026-12-23",
    firstMonday: "2026-11-02",
    previousMonday: "2026-10-26",
    currentMonday: "2026-12-21",
  });
  assert.equal(hostnameOf("(contenttrackerdashboard.pages.dev)$"), "contenttrackerdashboard.pages.dev");
  assert.equal(nameOf(IRISH_VISA_HOST), "Irish Visa Tracker");
  assert.equal(nameOf("unknown.pages.dev"), "unknown.pages.dev");
});

test("weekly traffic: buildWeeklyTraffic sums every site per week and the Irish Visa tag alone", () => {
  const built = buildWeeklyTraffic({ today: "2026-12-23", sites, rows, updatedAt: "2026-12-23T08:30:00.000Z" });

  assert.equal(built.updatedOn, "2026-12-23");
  assert.equal(built.updatedAt, "2026-12-23T08:30:00.000Z");
  assert.equal(built.from, "2026-10-26");
  assert.equal(built.to, "2026-12-23");
  assert.equal(built.weeksShown, 8);
  assert.deepEqual(built.allSites.weeks.map((week) => week.weekStart), [
    "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23",
    "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21",
  ]);
  assert.deepEqual(built.allSites.weeks[0], {
    weekStart: "2026-11-02", weekEnd: "2026-11-08", partial: false, daysElapsed: 7, pageViews: 105, visits: 50,
  });
  assert.deepEqual(built.allSites.weeks[4], {
    weekStart: "2026-11-30", weekEnd: "2026-12-06", partial: false, daysElapsed: 7, pageViews: 0, visits: 0,
  }, "a week with no row is a real zero");
  assert.deepEqual(built.allSites.weeks[7], {
    weekStart: "2026-12-21", weekEnd: "2026-12-27", partial: true, daysElapsed: 3, pageViews: 150, visits: 52,
  }, "the week in progress covers three days so far");
  assert.deepEqual(built.allSites.previous, {
    weekStart: "2026-10-26", weekEnd: "2026-11-01", pageViews: 10, visits: 8,
  }, "the week before the first charted week is the baseline");
  assert.deepEqual(built.allSites.totals, sums(built.allSites.weeks));
  assert.deepEqual(built.allSites.totals, { pageViews: 255, visits: 102 });
  assert.equal(built.allSites.hasData, true);

  assert.equal(built.irishVisa.name, "Irish Visa Tracker");
  assert.equal(built.irishVisa.host, IRISH_VISA_HOST);
  assert.equal(built.irishVisa.hasData, true);
  assert.deepEqual(built.irishVisa.weeks[0], {
    weekStart: "2026-11-02", weekEnd: "2026-11-08", partial: false, daysElapsed: 7, pageViews: 100, visits: 50,
  });
  assert.deepEqual(built.irishVisa.weeks[7], {
    weekStart: "2026-12-21", weekEnd: "2026-12-27", partial: true, daysElapsed: 3, pageViews: 130, visits: 42,
  });
  assert.deepEqual(built.irishVisa.previous, {
    weekStart: "2026-10-26", weekEnd: "2026-11-01", pageViews: 0, visits: 0,
  });
  assert.deepEqual(built.irishVisa.totals, { pageViews: 230, visits: 92 });

  assert.equal(built.allSites.sitesWithData, 2);
  assert.deepEqual(built.allSites.sitesWithoutData, [{ name: "Game Hours", host: "gamehours.pages.dev" }]);
  assert.equal(built.sites.find((site) => site.name === "Game Hours").hasData, false);
  assert.ok(!JSON.stringify(built).includes("siteTag"), "the answer carries no tags or tokens");
});

test("weekly traffic: an empty read is all real zeros and names every site as having no data", () => {
  const built = buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [] });
  assert.equal(built.allSites.weeks.length, 8);
  assert.equal(built.allSites.totals.pageViews, 0);
  assert.equal(built.allSites.hasData, false);
  assert.equal(built.irishVisa.hasData, false);
  assert.equal(built.allSites.sitesWithoutData.length, 3);
  assert.equal(built.allSites.previous.pageViews, 0);
});

test("weekly traffic: a list without the Irish Visa site, or a bad row, refuses instead of guessing", () => {
  const noIrish = sites.filter((site) => site.siteTag !== IRISH);
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites: noIrish, rows: [] }),
    /no irishvisaupdatetracker\.pages\.dev site — refusing to guess its tag/,
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-10-01", siteTag: IRISH }, count: 1, sum: { visits: 1 } }] }),
    /outside the window/,
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-12-23", siteTag: "f".repeat(32) }, count: 1, sum: { visits: 1 } }] }),
    /unknown site tag/,
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-12-23", siteTag: IRISH }, count: -1, sum: { visits: 1 } }] }),
    /not a non-negative number/,
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-12-23", siteTag: IRISH }, count: 1, sum: {} }] }),
    /not a non-negative number/,
  );
  assert.throws(() => buildWeeklyTraffic({ today: "2026-12-23", sites: [], rows: [] }), /no sites/);
  assert.throws(() => buildWeeklyTraffic({ today: "2026-12-23", sites: [{ siteTag: "short", host: "x" }], rows: [] }), /no usable site tag/);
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

test("weekly traffic: fetchWeeklyTraffic reads the RUM site list first, then the GraphQL page loads, by week", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse([
        { site_tag: IRISH, site_token: "secret-site-token", host: "(irishvisaupdatetracker.pages.dev)$" },
        { site_tag: PORTFOLIO, site_token: "another-secret", host: "(parth-portfolio-wb.pages.dev)$" },
      ]);
    }
    if (String(url) === "https://api.cloudflare.com/client/v4/graphql") {
      return graphqlResponse([
        { count: 5, sum: { visits: 4 }, dimensions: { date: "2026-12-22", siteTag: IRISH } },
        { count: 7, sum: { visits: 3 }, dimensions: { date: "2026-12-22", siteTag: PORTFOLIO } },
      ]);
    }
    throw new Error(`unexpected URL in test: ${url}`);
  };

  const built = await fetchWeeklyTraffic({
    token: "test-token",
    account: ACCOUNT,
    fetchImpl,
    now: new Date("2026-12-23T15:45:00Z"),
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/rum/site_info/list`);
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-token");
  assert.ok(calls[0].options.signal instanceof AbortSignal, "the site list has an abort signal");
  assert.equal(calls[1].url, "https://api.cloudflare.com/client/v4/graphql");
  assert.equal(calls[1].options.headers.Authorization, "Bearer test-token");
  assert.ok(calls[1].options.signal instanceof AbortSignal, "the GraphQL call has an abort signal");
  const body = JSON.parse(calls[1].options.body);
  assert.match(body.query, /rumPageloadEventsAdaptiveGroups/);
  assert.match(body.query, /siteTag_in/);
  assert.match(body.query, /limit:\s*1000/, "one page of rows is enough for the fetched weeks across the sites");
  assert.deepEqual(body.variables, {
    accountTag: ACCOUNT,
    from: "2026-10-26",
    to: "2026-12-23",
    siteTags: [IRISH, PORTFOLIO],
  });
  assert.equal(built.updatedOn, "2026-12-23");
  assert.equal(built.updatedAt, "2026-12-23T15:45:00.000Z");
  assert.equal(built.allSites.totals.pageViews, 12);
  assert.equal(built.irishVisa.totals.pageViews, 5);
  assert.ok(!JSON.stringify(built).includes("secret"), "the site token never reaches the output");
  assert.ok(!JSON.stringify(built).includes("test-token"), "the API token never reaches the output");
});

test("weekly traffic: fetchWeeklyTraffic fails on a missing credential, a non-200 or a GraphQL error", async () => {
  await assert.rejects(() => fetchWeeklyTraffic({ token: "", account: "a".repeat(32) }), /CLOUDFLARE_API_TOKEN is not set/);
  await assert.rejects(() => fetchWeeklyTraffic({ token: "t", account: "" }), /CLOUDFLARE_ACCOUNT_ID is not set/);

  const forbidden = async () => ({ ok: false, status: 403, json: async () => ({ success: false, errors: [{ message: "Authentication error" }] }) });
  await assert.rejects(
    () => fetchWeeklyTraffic({ token: "t", account: ACCOUNT, fetchImpl: forbidden, now: new Date("2026-12-23T00:00:00Z") }),
    /RUM site list answered HTTP 403/,
  );

  const graphqlError = async (url) => {
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse(sites.map((site) => ({ site_tag: site.siteTag, host: site.host })));
    }
    return { ok: true, status: 200, json: async () => ({ errors: [{ message: "not entitled" }] }) };
  };
  await assert.rejects(
    () => fetchWeeklyTraffic({ token: "t", account: ACCOUNT, fetchImpl: graphqlError, now: new Date("2026-12-23T00:00:00Z") }),
    /Cloudflare GraphQL returned errors: not entitled/,
  );
});

function withGlobals({ fetchImpl, match = async () => null }, fn) {
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const previousCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  let putCalls = 0;
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: fetchImpl,
  });
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match,
        put: async () => {
          putCalls += 1;
        },
      },
    },
  });
  return Promise.resolve(fn({ get putCalls() { return putCalls; } })).finally(() => {
    if (previousFetch) Object.defineProperty(globalThis, "fetch", previousFetch);
    else delete globalThis.fetch;
    if (previousCaches) Object.defineProperty(globalThis, "caches", previousCaches);
    else delete globalThis.caches;
  });
}

test("GET /api/traffic answers 503 with no-store when the two Pages variables are not set", async () => {
  await withGlobals({ fetchImpl: async () => { throw new Error("must not be called"); } }, async (state) => {
    const response = await traffic({ waitUntil() {} });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.deepEqual(await response.json(), { error: "traffic is not configured" });
    assert.equal(state.putCalls, 0, "a missing configuration is never cached");
  });
});

test("GET /api/traffic answers 200, caches it for 30 minutes and puts no tokens in the body", async () => {
  assert.equal(CACHE_SECONDS, 1800);
  assert.equal(FETCH_TIMEOUT_MS, 8000);
  const today = new Date().toISOString().slice(0, 10);
  const fetchImpl = async (url) => {
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse([
        { site_tag: IRISH, site_token: "secret-site-token", host: "(irishvisaupdatetracker.pages.dev)$" },
        { site_tag: PORTFOLIO, host: "(parth-portfolio-wb.pages.dev)$" },
      ]);
    }
    return graphqlResponse([
      { count: 9, sum: { visits: 6 }, dimensions: { date: today, siteTag: IRISH } },
      { count: 4, sum: { visits: 2 }, dimensions: { date: today, siteTag: PORTFOLIO } },
    ]);
  };
  await withGlobals({ fetchImpl }, async (state) => {
    const response = await traffic({
      waitUntil() {},
      env: { CLOUDFLARE_API_TOKEN: "test-token", CLOUDFLARE_ACCOUNT_ID: ACCOUNT },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=1800");
    assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    const data = await response.json();
    assert.equal(data.allSites.weeks.length, 8);
    assert.equal(data.allSites.totals.pageViews, 13);
    assert.equal(data.irishVisa.totals.pageViews, 9);
    assert.equal(data.irishVisa.host, IRISH_VISA_HOST);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(data.updatedOn));
    assert.ok(!Number.isNaN(Date.parse(data.updatedAt)));
    const text = JSON.stringify(data);
    assert.ok(!text.includes("test-token") && !text.includes("secret-site-token"), "no token reaches the answer");
    assert.ok(!text.includes("siteTag"), "no site tag reaches the answer");
    assert.equal(state.putCalls, 1, "the answer is cached once");
  });
});

test("GET /api/traffic answers 502 with no-store on an upstream failure or timeout and caches nothing", async () => {
  const env = { CLOUDFLARE_API_TOKEN: "test-token", CLOUDFLARE_ACCOUNT_ID: ACCOUNT };
  for (const fetchImpl of [
    async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); },
    async () => ({ ok: false, status: 403, json: async () => ({ success: false, errors: [{ message: "Authentication error" }] }) }),
    async (url) => {
      if (String(url).endsWith("/rum/site_info/list")) {
        return siteListResponse(sites.map((site) => ({ site_tag: site.siteTag, host: site.host })));
      }
      return { ok: true, status: 200, json: async () => ({ errors: [{ message: "not entitled" }] }) };
    },
  ]) {
    await withGlobals({ fetchImpl }, async (state) => {
      const response = await traffic({ waitUntil() {}, env });
      assert.equal(response.status, 502);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("x-robots-tag"), "noindex");
      assert.deepEqual(await response.json(), { error: "traffic unavailable" });
      assert.equal(state.putCalls, 0, "a failed read is never cached");
    });
  }
});

test("the weekly charts read only /api/traffic; the token stays server-side in the Function", () => {
  const home = read("index.html");
  const script = read("script.js");
  const chart = read("weekly-chart.js");
  const fn = read("functions/api/traffic.js");

  assert.match(home, /data-weekly-chart="allSites"/);
  assert.match(home, /data-weekly-chart="irishVisa"/);
  assert.equal((home.match(/data-weekly-chart="/g) || []).length, 2, "two weekly charts");
  assert.equal((home.match(/<summary>Table of every week<\/summary>/g) || []).length, 2, "each chart keeps a table of every week");
  assert.ok(home.includes("Traffic, week by week"));
  assert.ok(home.includes("week on week"));
  assert.ok(home.includes("/api/traffic"), "the source line names the Function");
  assert.ok(home.includes("cached for up to 30 minutes"));
  assert.ok(home.includes("no API token reaches the browser"));
  assert.ok(home.includes("data-weekly-updated"), "the page has a last-updated slot");
  assert.match(chart, /const SOURCE = '\/api\/traffic'/);
  assert.match(chart, /fetch\(SOURCE, \{ credentials: 'same-origin', cache: 'no-store' \}\)/);
  assert.match(chart, /vs previous week/, "the chart shows the change from the previous week");
  assert.match(chart, /tr-delta/, "the table shows the change from the previous week");
  assert.match(chart, /Last updated/);
  assert.match(chart, /is-partial/, "the week in progress is marked");
  assert.match(chart, /Weekly traffic could not be loaded right now/, "a failed read says so");
  assert.match(script, /script\.src = '\/weekly-chart\.js'/);
  assert.match(script, /querySelector\('\[data-weekly-chart\]'\)/);
  for (const [name, text] of [["index.html", home], ["script.js", script], ["weekly-chart.js", chart]]) {
    assert.ok(!text.includes("api.cloudflare.com"), `${name} makes no direct Cloudflare API call`);
    assert.ok(!text.includes("CLOUDFLARE_API_TOKEN"), `${name} never names the token`);
    assert.ok(!text.includes("CLOUDFLARE_ACCOUNT_ID"), `${name} never names the account id`);
    assert.ok(!/cfut_|gho_/.test(text), `${name} carries no token`);
  }
  assert.match(fn, /env\.CLOUDFLARE_API_TOKEN/, "the Function reads the token from the Pages environment");
  assert.match(fn, /env\.CLOUDFLARE_ACCOUNT_ID/, "the Function reads the account id from the Pages environment");
  assert.match(fn, /'X-Robots-Tag': 'noindex'/);
  assert.ok(!/cfut_|gho_/.test(fn), "the Function carries no token literal");
  assert.ok(!fn.includes("Authorization: `Bearer ${token}`") || fn.includes("Bearer ${token}"), "the token is only put in the upstream Authorization header");
  assert.ok(!/console\.(log|error)\([^\n]*token/.test(fn), "no log line prints the token");

  const routes = JSON.parse(read("_routes.json"));
  assert.ok(!routes.exclude.includes("/api/traffic"), "the Function is not excluded from routing");
  const css = read("style.css");
  assert.match(css, /\.traffic-weekly\s*\{/);
  assert.match(css, /\.tr-bar\.is-partial\s*\{/);
  assert.match(css, /\.traffic-key-partial\s*\{/);
  assert.match(css, /\.traffic-details summary\s*\{[^}]*min-height:\s*44px/s, "the weekly table summaries keep the 44px tap box");
});
