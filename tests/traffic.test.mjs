import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  buildTraffic,
  dublinHourToUtc,
  fetchTraffic,
  hostnameOf,
  nameOf,
  refreshNeed,
  refreshTraffic,
  windowDays,
  WINDOW_DAYS,
  WINDOW_HOURS,
  WINDOW_KEY,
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
  assert.deepEqual(built.allSites.days[0], { date: "2026-12-15", pageViews: 10, visits: 8, hasData: true });
  assert.deepEqual(built.allSites.days[6], { date: "2026-12-21", pageViews: 100, visits: 50, hasData: true });
  assert.deepEqual(built.allSites.days[7], { date: "2026-12-22", pageViews: 205, visits: 120, hasData: true });
  assert.deepEqual(built.allSites.days[5], { date: "2026-12-20", pageViews: 0, visits: 0, hasData: false }, "a day with no row is marked no data, not a real zero");
  assert.deepEqual(built.allSites.totals, sums(built.allSites.days));
  assert.deepEqual(built.allSites.totals, { pageViews: 315, visits: 178 });

  assert.deepEqual(built.irishVisa.days.map((day) => day.date), DAYS);
  assert.equal(built.irishVisa.name, "Irish Visa Tracker");
  assert.equal(built.irishVisa.host, IRISH_VISA_HOST);
  assert.equal(built.irishVisa.hasData, true);
  assert.deepEqual(built.irishVisa.days[6], { date: "2026-12-21", pageViews: 100, visits: 50, hasData: true });
  assert.deepEqual(built.irishVisa.days[7], { date: "2026-12-22", pageViews: 200, visits: 120, hasData: true });
  assert.deepEqual(built.irishVisa.days[0], { date: "2026-12-15", pageViews: 0, visits: 0, hasData: false }, "the tracker had no row on the 15th, so it is no data");
  assert.deepEqual(built.irishVisa.totals, { pageViews: 300, visits: 170 });

  assert.equal(built.allSites.sitesWithData, 2);
  assert.deepEqual(built.allSites.sitesWithoutData, [{ name: "Game Hours", host: "gamehours.pages.dev" }]);
  const gameHours = built.sites.find((site) => site.name === "Game Hours");
  assert.deepEqual(gameHours, { name: "Game Hours", host: "gamehours.pages.dev", pageViews: 0, visits: 0, hasData: false });
  assert.equal(built.sites.find((site) => site.name === "Irish Visa Tracker").pageViews, 300);
  assert.ok(!JSON.stringify(built).includes("siteTag"), "the file carries no tags or tokens");
});

test("traffic: a day with no Cloudflare row carries hasData false, never a zero figure", () => {
  // Rows on the 15th and 22nd only: the six days between them have no row.
  const sparse = [
    { dimensions: { date: "2026-12-15", siteTag: PORTFOLIO }, count: 10, sum: { visits: 8 } },
    { dimensions: { date: "2026-12-22", siteTag: IRISH }, count: 200, sum: { visits: 120 } },
  ];
  const built = buildTraffic({ today: "2026-12-22", sites, rows: sparse });
  const all = built.allSites.days;
  assert.deepEqual(all.map((day) => day.hasData), [true, false, false, false, false, false, false, true]);
  for (const day of all.filter((d) => !d.hasData)) {
    assert.deepEqual(day, { date: day.date, pageViews: 0, visits: 0, hasData: false }, `${day.date}: no row is flagged no data`);
  }
  assert.deepEqual(built.allSites.totals, { pageViews: 210, visits: 128 }, "totals count only the days received");
  const iv = built.irishVisa.days;
  assert.deepEqual(iv.map((day) => day.hasData), [false, false, false, false, false, false, false, true], "a Portfolio row does not give the tracker data");
  assert.deepEqual(built.irishVisa.totals, { pageViews: 200, visits: 120 });
});

test("traffic: an empty read and a single-day window keep the shape and mark no data", () => {
  const empty = buildTraffic({ today: "2026-12-22", sites, rows: [] });
  assert.equal(empty.allSites.days.length, 8, "an empty read still lists the eight dates");
  assert.ok(empty.allSites.days.every((day) => day.hasData === false), "every day is no data");
  assert.deepEqual(empty.allSites.totals, { pageViews: 0, visits: 0 });
  assert.equal(empty.irishVisa.hasData, false);

  // A single day of rows: one real day and seven no-data days.
  const one = buildTraffic({
    today: "2026-12-22", sites,
    rows: [{ dimensions: { date: "2026-12-22", siteTag: PORTFOLIO }, count: 3, sum: { visits: 2 } }],
  });
  assert.deepEqual(one.allSites.days.map((day) => day.hasData), [false, false, false, false, false, false, false, true]);
  assert.deepEqual(one.allSites.days[7], { date: "2026-12-22", pageViews: 3, visits: 2, hasData: true });
  assert.deepEqual(one.allSites.totals, { pageViews: 3, visits: 2 });
  assert.equal(one.irishVisa.days[7].hasData, false, "the tracker had no row that day");
  assert.equal(one.allSites.sitesWithData, 1, "only Portfolio had rows");
  assert.deepEqual(one.allSites.sitesWithoutData.map((site) => site.name).sort(), ["Game Hours", "Irish Visa Tracker"]);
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

  const { daily, weekly } = await fetchTraffic({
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
  assert.match(body.query, /limit:\s*1000/, "one page of rows is enough for two weeks across the sites");
  assert.deepEqual(body.variables, {
    accountTag: "aa3d5156a2c1f5099f6c1521a54d6aec",
    from: "2026-12-14",
    to: "2026-12-22",
    siteTags: [IRISH, PORTFOLIO],
  }, "one GraphQL pull covers the previous Monday through today for both files");
  assert.equal(daily.updatedOn, "2026-12-22");
  assert.equal(daily.allSites.totals.pageViews, 5);
  assert.equal(daily.irishVisa.totals.pageViews, 5);
  assert.equal(weekly.updatedOn, "2026-12-22");
  assert.equal(weekly.allSites.thisWeek.pageViews, 5);
  assert.equal(weekly.irishVisa.thisWeek.pageViews, 5);
  assert.ok(!JSON.stringify({ daily, weekly }).includes("secret"), "the site token never reaches the output");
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
      assert.deepEqual(Object.keys(day).sort(), ["date", "hasData", "pageViews", "visits"], `${key} ${day.date}: only the fields the data has`);
      assert.equal(typeof day.hasData, "boolean", `${key} ${day.date}: hasData is a boolean`);
      for (const field of ["pageViews", "visits"]) {
        assert.equal(typeof day[field], "number", `${key} ${day.date}: ${field} is a number`);
        assert.ok(Number.isFinite(day[field]) && day[field] >= 0, `${key} ${day.date}: ${field} is finite and not negative`);
      }
      if (!day.hasData) {
        assert.equal(day.pageViews, 0, `${key} ${day.date}: no row carries no page views`);
        assert.equal(day.visits, 0, `${key} ${day.date}: no row carries no visits`);
      }
    }
    assert.ok(series.days.some((day) => day.hasData), `${key}: the committed file has real days`);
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
  const css = read("style.css");

  assert.match(home, /data-traffic-chart="allSites"/);
  assert.ok(!home.includes("data-traffic-chart=\"irishVisa\""), "the second day chart is removed");
  assert.equal((home.match(/data-traffic-chart="/g) || []).length, 1, "one day-on-day chart");
  assert.ok(home.includes("Traffic, day on day"));
  assert.ok(home.includes("Each day against the day before"));
  assert.ok(home.includes("shown as no data, not zero"), "the page says a day with no data is no data, not zero");
  assert.ok(home.includes("All sites, day on day"));
  assert.ok(home.includes("Day before (lighter)"), "the legend names the lighter bars");
  assert.ok(home.includes("data/traffic.json"), "the source line names the file");
  assert.ok(home.includes("fetched twice a day"), "the source line says the file is refreshed twice a day");
  assert.ok(home.includes("07:00-09:00 and 16:00-18:00 Dublin time"), "the source line names both windows in Dublin time");
  assert.ok(home.includes("current window's stamp"), "the source line says the job checks the window stamp first");
  assert.ok(!home.includes("fetched once a day"), "the source line no longer promises one refresh a day");
  assert.ok(!home.includes("08:00 Dublin time"), "the source line no longer promises an 08:00 refresh");
  assert.ok(home.includes("no click count"), "the page says plainly that Cloudflare has no clicks");
  assert.match(chart, /hasData/, "the chart reads the per-day hasData flag");
  assert.match(chart, /no data/, "a day with no row is shown as no data");
  assert.match(chart, /not zero/, "the note says a missing day is not zero");
  assert.match(chart, /No earlier day in this data/, "the first day says it has no earlier day");
  assert.match(chart, /vs \$\{prevLabel/, "the chart shows the change against the real date of the day before");
  assert.match(chart, /tr-delta/, "the table shows the change from the previous day");
  assert.ok(!chart.includes("show zero"), "the chart no longer turns a missing day into zero");
  assert.match(script, /script\.src = '\/traffic-chart\.min\.js'/);
  assert.match(script, /window\.addEventListener\('load', idle\)/);
  assert.match(chart, /fetchJson\(SOURCE\)/, "the chart reads the file through the retrying fetch");
  assert.match(chart, /credentials: 'same-origin', cache: 'no-store'/, "the read stays same-origin and uncached");
  assert.match(chart, /REQUEST_TIMEOUT_MS = 4000/, "each attempt has a timeout");
  assert.match(chart, /RETRY_DELAYS_MS = \[300, 800\]/, "a failed attempt is retried with a short backoff");
  assert.match(chart, /Try again/, "a failed read offers a Try again button");
  assert.match(chart, /data-traffic-retry/, "the Try again control is marked for the browser checks");
  assert.match(css, /\.traffic-retry\s*\{[^}]*min-height:\s*44px/s, "the Try again button keeps the 44px tap box");
  assert.match(chart, /const SOURCE = '\/data\/traffic\.json'/);
  for (const [name, text] of [["index.html", home], ["script.js", script], ["traffic-chart.js", chart]]) {
    assert.ok(!text.includes("api.cloudflare.com"), `${name} makes no Cloudflare API call`);
    assert.ok(!text.includes("CLOUDFLARE_API_TOKEN"), `${name} never names the token`);
    assert.ok(!/cfut_/.test(text), `${name} carries no token`);
  }
  const routes = JSON.parse(read("_routes.json"));
  assert.ok(routes.exclude.includes("/data/traffic.json"), "the middleware is kept off the static traffic file");
});

test("traffic: refreshNeed uses two Dublin windows and the window stamp in data/traffic.json", () => {
  assert.equal(WINDOW_HOURS, 2);
  const stamp = (window) => JSON.stringify({ window });
  const morning = "2026-12-24T07:00 Europe/Dublin";
  const evening = "2026-12-24T16:00 Europe/Dublin";
  const yesterdayEvening = "2026-12-23T16:00 Europe/Dublin";

  // Inside the morning window, not done yet: the first check pulls.
  assert.deepEqual(refreshNeed(stamp(yesterdayEvening), new Date("2026-12-24T07:15:00Z")), {
    needs: true, window: morning, done: yesterdayEvening, reason: "inside-window", inside: true,
  });

  // Inside the same window, done: no pull.
  assert.deepEqual(refreshNeed(stamp(morning), new Date("2026-12-24T08:45:00Z")), {
    needs: false, window: morning, done: morning, reason: "done", inside: true,
  });

  // Outside both windows with the morning done: no pull.
  assert.equal(refreshNeed(stamp(morning), new Date("2026-12-24T12:00:00Z")).needs, false);
  assert.equal(refreshNeed(stamp(morning), new Date("2026-12-24T12:00:00Z")).inside, false);

  // Outside both windows after the morning window was missed: catch it up.
  assert.deepEqual(refreshNeed(stamp(yesterdayEvening), new Date("2026-12-24T12:00:00Z")), {
    needs: true, window: morning, done: yesterdayEvening, reason: "catch-up", inside: false,
  });

  // A previous day's evening window that no check served is caught up after midnight.
  assert.deepEqual(refreshNeed(stamp(morning), new Date("2026-12-25T06:30:00Z")), {
    needs: true, window: evening, done: morning, reason: "catch-up", inside: false,
  });
  // The repeat check after that catch-up does nothing.
  assert.equal(refreshNeed(stamp(evening), new Date("2026-12-25T06:45:00Z")).needs, false);

  // Inside the evening window, not done: the first check pulls.
  assert.deepEqual(refreshNeed(stamp(morning), new Date("2026-12-24T16:05:00Z")), {
    needs: true, window: evening, done: morning, reason: "inside-window", inside: true,
  });
  // Inside and after the evening window with it done: no pull.
  assert.equal(refreshNeed(stamp(evening), new Date("2026-12-24T17:59:00Z")).needs, false);
  assert.equal(refreshNeed(stamp(evening), new Date("2026-12-24T19:30:00Z")).needs, false);

  // Next morning, after the evening stamp: the new morning window is due.
  assert.deepEqual(refreshNeed(stamp(evening), new Date("2026-12-25T07:05:00Z")), {
    needs: true, window: "2026-12-25T07:00 Europe/Dublin", done: evening, reason: "inside-window", inside: true,
  });

  // Summer time: Dublin is UTC+1, so 07:00 Dublin is 06:00 UTC.
  assert.equal(dublinHourToUtc(2026, 7, 1, 7), Date.UTC(2026, 6, 1, 6, 0, 0));
  assert.equal(dublinHourToUtc(2026, 1, 15, 7), Date.UTC(2026, 0, 15, 7, 0, 0));
  assert.deepEqual(refreshNeed(stamp("2026-06-30T16:00 Europe/Dublin"), new Date("2026-07-01T06:10:00Z")), {
    needs: true, window: "2026-07-01T07:00 Europe/Dublin", done: "2026-06-30T16:00 Europe/Dublin", reason: "inside-window", inside: true,
  });
  assert.equal(refreshNeed(stamp("2026-06-30T16:00 Europe/Dublin"), new Date("2026-07-01T05:50:00Z")).needs, false, "06:50 Dublin is before the 07:00 window");

  // No stamp, bad JSON or a bad stamp: a pull is due.
  for (const text of ["", "not json", "{}", '{"window":"yesterday"}', '{"window":"2026-12-24T08:00 Europe/Dublin"}']) {
    assert.equal(refreshNeed(text, new Date("2026-12-24T07:15:00Z")).needs, true, `due for ${JSON.stringify(text)}`);
  }

  // The real data/traffic.json: a valid stamp means done inside that window; no stamp means due.
  const file = read("data/traffic.json");
  const data = JSON.parse(file);
  if (data.window !== undefined) {
    assert.match(data.window, WINDOW_KEY, "the committed file carries a valid window stamp");
    const [datePart, hourPart] = data.window.split("T");
    const [y, m, d] = datePart.split("-").map(Number);
    const start = dublinHourToUtc(y, m, d, Number(hourPart.slice(0, 2)));
    assert.equal(refreshNeed(file, new Date(start + 10 * 60 * 1000)).needs, false, "a stamped file does not pull again in the same window");
    assert.equal(refreshNeed(file, new Date(start + 3 * 3600 * 1000)).needs, false, "a stamped file does not pull again after the window closes");
  } else {
    assert.equal(refreshNeed(file, new Date("2026-12-24T07:15:00Z")).needs, true, "a real file with no window stamp is due");
  }
});

test("traffic: a whole day makes two pulls at most, writes both files once per pull, and repeat or outside checks make no request", async () => {
  let requests = 0;
  let writes = 0;
  const files = {};
  const missing = () => { const error = new Error("missing"); error.code = "ENOENT"; return error; };
  const fetchImpl = async (url) => {
    requests += 1;
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse(sites.map((site) => ({ site_tag: site.siteTag, host: site.host })));
    }
    return graphqlResponse([]);
  };
  const run = (iso) => refreshTraffic({
    token: "test-token",
    account: "a".repeat(32),
    fetchImpl,
    now: new Date(iso),
    file: "daily.json",
    weekFile: "weekly.json",
    read: async (target) => {
      if (!(target in files)) throw missing();
      return files[target];
    },
    write: async (target, text) => { writes += 1; files[target] = text; },
  });

  // 07:15: first check in the morning window -> one pull (two HTTP requests).
  const first = await run("2026-12-24T07:15:00Z");
  assert.equal(first.changed, true);
  assert.equal(first.decision.reason, "inside-window");
  assert.equal(requests, 2, "one pull = the RUM site list + one GraphQL query");
  assert.equal(writes, 2, "the one pull writes data/traffic.json and data/traffic-weekly.json");
  assert.equal(JSON.parse(files["daily.json"]).window, "2026-12-24T07:00 Europe/Dublin");
  assert.equal(JSON.parse(files["daily.json"]).updatedOn, "2026-12-24");
  assert.equal(JSON.parse(files["weekly.json"]).window, "2026-12-24T07:00 Europe/Dublin");
  assert.equal(JSON.parse(files["weekly.json"]).updatedOn, "2026-12-24");
  assert.equal(JSON.parse(files["weekly.json"]).timeZone, "UTC");

  // Later checks in the morning window and outside it: no request, no write.
  for (const iso of ["2026-12-24T07:45:00Z", "2026-12-24T08:40:00Z", "2026-12-24T12:00:00Z"]) {
    const repeat = await run(iso);
    assert.equal(repeat.skipped, true, `skipped at ${iso}`);
    assert.equal(repeat.decision.reason, "done", `done at ${iso}`);
    assert.equal(repeat.traffic, null, "nothing was fetched");
    assert.equal(repeat.weekly, null, "nothing was fetched");
  }
  assert.equal(requests, 2, "still one pull");
  assert.equal(writes, 2, "still one write of each file");

  // 16:05: first check in the evening window -> the second pull of the day.
  const second = await run("2026-12-24T16:05:00Z");
  assert.equal(second.changed, true);
  assert.equal(requests, 4, "two pulls = four HTTP requests");
  assert.equal(writes, 4, "one write of each file per pull");
  assert.equal(JSON.parse(files["daily.json"]).window, "2026-12-24T16:00 Europe/Dublin");
  assert.equal(JSON.parse(files["weekly.json"]).window, "2026-12-24T16:00 Europe/Dublin");

  for (const iso of ["2026-12-24T16:40:00Z", "2026-12-24T18:00:00Z", "2026-12-24T23:50:00Z"]) {
    assert.equal((await run(iso)).skipped, true, `skipped at ${iso}`);
  }
  assert.equal(requests, 4, "the whole day stayed at two pulls");
  assert.equal(writes, 4, "the whole day stayed at two writes of each file");

  // The next morning is a new window and pulls once.
  const nextDay = await run("2026-12-25T07:05:00Z");
  assert.equal(nextDay.changed, true);
  assert.equal(requests, 6);
});

test("traffic: refuses to overwrite good figures with an all-zero answer, and writes nothing", async () => {
  let writes = 0;
  const fetchImpl = async (url) => {
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse(sites.map((site) => ({ site_tag: site.siteTag, host: site.host })));
    }
    return graphqlResponse([]);
  };
  const good = JSON.stringify({ updatedOn: "2026-12-24", window: "2026-12-23T16:00 Europe/Dublin", allSites: { totals: { pageViews: 10214, visits: 5294 } }, irishVisa: { totals: { pageViews: 3674, visits: 1031 } }, sites: [] });
  await assert.rejects(
    () => refreshTraffic({
      token: "test-token",
      account: "a".repeat(32),
      fetchImpl,
      now: new Date("2026-12-24T07:15:00Z"),
      file: "memory",
      read: async () => good,
      write: async () => { writes += 1; },
    }),
    /refusing to replace good figures with an all-zero answer/,
  );
  assert.equal(writes, 0, "the good file is left untouched");
});

test("traffic: a morning window no check served is caught up by the next check, not lost", async () => {
  let requests = 0;
  const files = {
    "daily.json": JSON.stringify({ window: "2026-12-23T16:00 Europe/Dublin", allSites: {}, irishVisa: {}, sites: [] }),
  };
  const missing = () => { const error = new Error("missing"); error.code = "ENOENT"; return error; };
  const fetchImpl = async (url) => {
    requests += 1;
    if (String(url).endsWith("/rum/site_info/list")) {
      return siteListResponse(sites.map((site) => ({ site_tag: site.siteTag, host: site.host })));
    }
    return graphqlResponse([]);
  };
  const run = (iso) => refreshTraffic({
    token: "test-token",
    account: "a".repeat(32),
    fetchImpl,
    now: new Date(iso),
    file: "daily.json",
    weekFile: "weekly.json",
    read: async (target) => {
      if (!(target in files)) throw missing();
      return files[target];
    },
    write: async (target, text) => { files[target] = text; },
  });

  // No check ran between 07:00 and 09:00; the 12:00 check catches the morning window up.
  const catchUp = await run("2026-12-24T12:00:00Z");
  assert.equal(catchUp.changed, true);
  assert.equal(catchUp.decision.reason, "catch-up");
  assert.equal(JSON.parse(files["daily.json"]).window, "2026-12-24T07:00 Europe/Dublin");
  assert.equal(JSON.parse(files["weekly.json"]).window, "2026-12-24T07:00 Europe/Dublin");
  assert.equal(requests, 2);

  // The evening window is still its own pull, so the day has two pulls, not three.
  const evening = await run("2026-12-24T16:10:00Z");
  assert.equal(evening.changed, true);
  assert.equal(JSON.parse(files["daily.json"]).window, "2026-12-24T16:00 Europe/Dublin");
  assert.equal(JSON.parse(files["weekly.json"]).window, "2026-12-24T16:00 Europe/Dublin");
  assert.equal(requests, 4);
  assert.equal((await run("2026-12-24T17:00:00Z")).skipped, true);
  assert.equal(requests, 4);
});

test("the traffic refresh workflow runs every 30 minutes, refreshes both files twice a day by window stamp, uses repo secrets and commits as Parth Soni", () => {
  const workflow = read(".github/workflows/refresh-traffic.yml");
  assert.match(workflow, /^name: Refresh traffic$/m);
  const crons = [...workflow.matchAll(/cron:\s*["']([^"']+)["']/g)].map((match) => match[1].trim());
  assert.deepEqual(crons, ["10,40 * * * *"], "every 30 minutes, off the hour, so a late or missed run is retried soon");
  for (const cron of crons) assert.equal(cron.split(/\s+/).length, 5, "a five-field cron in UTC");
  assert.ok(!/TZ=Europe\/Dublin/.test(workflow), "no Dublin hour gate remains");
  assert.ok(!/^\s*gate:/m.test(workflow), "the gate job is removed");
  assert.ok(!/outputs\.run\b/.test(workflow), "no gate output is used");
  assert.match(workflow, /twice a day/i, "the workflow says it refreshes twice a day");
  assert.match(workflow, /node tools\/refresh-traffic\.mjs --needs-refresh/, "the job asks the tool from the real data first");
  assert.ok(!workflow.includes("tools/refresh-traffic.mjs --check"), "the job never runs the check mode against Cloudflare");
  assert.ok(workflow.includes('tee -a "$GITHUB_OUTPUT"') || workflow.includes('>> "$GITHUB_OUTPUT"'), "the decision reaches the next steps");
  assert.match(workflow, /id: due/);
  assert.match(workflow, /if: steps\.due\.outputs\.needs == 'true'/, "refresh, check and commit only when the window stamp is old");
  assert.match(workflow, /if: steps\.due\.outputs\.needs != 'true'/, "a repeat run reports that this window is already done");
  assert.match(workflow, /steps\.due\.outputs\.window/, "the skip report names the current window");
  assert.match(workflow, /steps\.due\.outputs\.done/, "the skip report names the stamp in the file");
  assert.match(workflow, /data\/traffic-weekly\.json/, "the same job refreshes the week-on-week file too");
  assert.match(workflow, /one pull writes both files/, "the weekly file costs no extra Cloudflare pull or schedule");
  assert.equal((workflow.match(/^\s*- cron:/gm) || []).length, 1, "no new schedule was added");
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
