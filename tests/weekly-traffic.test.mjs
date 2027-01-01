import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  buildWeeklyTraffic,
  addDays,
  mondayOf,
  weekWindow,
  WEEKDAYS,
  WEEK_FILE,
  hostnameOf,
  nameOf,
  IRISH_VISA_HOST,
} from "../tools/refresh-traffic.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

const IRISH = "02b43b03c45f4ceab8c50b2cd3779ff5";
const PORTFOLIO = "75120ac1b22647b7a901981a3eba00e8";
const GAMEHOURS = "084d7087c6e04e4d889903c3b64702c3";

const sites = [
  { siteTag: IRISH, host: "(irishvisaupdatetracker.pages.dev)$" },
  { siteTag: PORTFOLIO, host: "(parth-portfolio-wb.pages.dev)$" },
  { siteTag: GAMEHOURS, host: "(gamehours.pages.dev)$" },
];

test("weekly: weeks run Monday to Sunday UTC and the window starts on the previous Monday", () => {
  assert.deepEqual(WEEKDAYS, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.equal(mondayOf("2026-12-23"), "2026-12-21");
  assert.equal(mondayOf("2026-12-21"), "2026-12-21");
  assert.equal(mondayOf("2026-12-27"), "2026-12-21");
  assert.equal(mondayOf("2027-01-01"), "2026-12-28");
  assert.equal(addDays("2026-12-21", 6), "2026-12-27");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.deepEqual(weekWindow("2026-12-23"), {
    thisMonday: "2026-12-21",
    thisSunday: "2026-12-27",
    lastMonday: "2026-12-14",
    lastSunday: "2026-12-20",
    from: "2026-12-14",
    to: "2026-12-23",
    partial: true,
    daysElapsed: 3,
  });
  assert.equal(weekWindow("2026-12-27").partial, false, "Sunday closes the week");
  assert.equal(weekWindow("2026-12-27").daysElapsed, 7);
  assert.equal(weekWindow("2026-12-21").daysElapsed, 1);
  assert.equal(weekWindow("2026-12-21").partial, true);
  assert.throws(() => mondayOf("2026-02-30"), /not a real date/);
  assert.throws(() => addDays("23-12-2026", 1), /not an ISO date/);
  assert.equal(hostnameOf("(contenttrackerdashboard.pages.dev)$"), "contenttrackerdashboard.pages.dev");
  assert.equal(nameOf(IRISH_VISA_HOST), "Irish Visa Tracker");
  assert.equal(nameOf("unknown.pages.dev"), "unknown.pages.dev");
});

test("weekly: weekday bucketing crosses the week and year boundary, and one site is kept apart from all sites", () => {
  // Friday 1 January 2027: last week is 21-27 December 2026, this week is
  // 28 December 2026 to 3 January 2027, and Friday is day 5 of 7.
  const rows = [
    { dimensions: { date: "2026-12-27", siteTag: IRISH }, count: 10, sum: { visits: 5 } },
    { dimensions: { date: "2026-12-28", siteTag: IRISH }, count: 20, sum: { visits: 10 } },
    { dimensions: { date: "2026-12-28", siteTag: PORTFOLIO }, count: 5, sum: { visits: 5 } },
    { dimensions: { date: "2026-12-31", siteTag: PORTFOLIO }, count: 7, sum: { visits: 2 } },
    { dimensions: { date: "2027-01-01", siteTag: IRISH }, count: 30, sum: { visits: 3 } },
  ];
  const built = buildWeeklyTraffic({ today: "2027-01-01", sites, rows });

  assert.equal(built.updatedOn, "2027-01-01");
  assert.equal(built.timeZone, "UTC");
  assert.equal(built.from, "2026-12-21");
  assert.equal(built.to, "2027-01-01");
  assert.deepEqual(built.thisWeek, { start: "2026-12-28", end: "2027-01-03", partial: true, daysElapsed: 5 });
  assert.deepEqual(built.lastWeek, { start: "2026-12-21", end: "2026-12-27", partial: false, daysElapsed: 7 });

  const wd = built.allSites.weekdays;
  assert.deepEqual(wd.map((day) => day.weekday), WEEKDAYS);
  assert.deepEqual(wd[0], {
    weekday: "Mon", lastDate: "2026-12-21", thisDate: "2026-12-28", pending: false,
    lastHasData: false, thisHasData: true,
    last: { pageViews: 0, visits: 0 }, this: { pageViews: 25, visits: 15 },
  }, "Monday the 28th is this week, not last week; no row on the 21st means no data");
  assert.deepEqual(wd[3], {
    weekday: "Thu", lastDate: "2026-12-24", thisDate: "2026-12-31", pending: false,
    lastHasData: false, thisHasData: true,
    last: { pageViews: 0, visits: 0 }, this: { pageViews: 7, visits: 2 },
  }, "31 December belongs to the week that starts on 28 December");
  assert.deepEqual(wd[4].this, { pageViews: 30, visits: 3 });
  assert.deepEqual(wd[5], {
    weekday: "Sat", lastDate: "2026-12-26", thisDate: "2027-01-02", pending: true,
    lastHasData: false, thisHasData: false,
    last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 },
  }, "a weekday that has not happened yet is pending, not a past zero");
  assert.deepEqual(wd[6], {
    weekday: "Sun", lastDate: "2026-12-27", thisDate: "2027-01-03", pending: true,
    lastHasData: true, thisHasData: false,
    last: { pageViews: 10, visits: 5 }, this: { pageViews: 0, visits: 0 },
  }, "Sunday the 27th is last week's Sunday");
  assert.deepEqual(built.allSites.thisWeek, { pageViews: 62, visits: 20 });
  assert.deepEqual(built.allSites.lastWeek, { pageViews: 10, visits: 5 });
  assert.equal(built.allSites.hasData, true);

  assert.equal(built.irishVisa.name, "Irish Visa Tracker");
  assert.equal(built.irishVisa.host, IRISH_VISA_HOST);
  assert.equal(built.irishVisa.hasData, true);
  assert.deepEqual(built.irishVisa.weekdays[0].this, { pageViews: 20, visits: 10 });
  assert.deepEqual(built.irishVisa.weekdays[0].last, { pageViews: 0, visits: 0 }, "Portfolio's Monday is not the tracker's");
  assert.deepEqual(built.irishVisa.weekdays[4].this, { pageViews: 30, visits: 3 });
  assert.deepEqual(built.irishVisa.thisWeek, { pageViews: 50, visits: 13 });
  assert.deepEqual(built.irishVisa.lastWeek, { pageViews: 10, visits: 5 });

  assert.equal(built.allSites.sitesWithData, 2);
  assert.deepEqual(built.allSites.sitesWithoutData, [{ name: "Game Hours", host: "gamehours.pages.dev" }]);
  const portfolio = built.sites.find((site) => site.name === "Portfolio");
  assert.deepEqual(portfolio.thisWeek, { pageViews: 12, visits: 7 });
  assert.deepEqual(portfolio.lastWeek, { pageViews: 0, visits: 0 });
  assert.equal(built.sites.find((site) => site.name === "Game Hours").hasData, false);
  assert.ok(!JSON.stringify(built).includes("siteTag"), "the file carries no tags or tokens");
});

test("weekly: a partial current week sums only the days received, and missing days are marked no data", () => {
  // Wednesday 23 December 2026: Monday to Wednesday received, Thursday to Sunday pending.
  const rows = [
    { dimensions: { date: "2026-12-21", siteTag: IRISH }, count: 100, sum: { visits: 40 } },
    { dimensions: { date: "2026-12-22", siteTag: PORTFOLIO }, count: 20, sum: { visits: 10 } },
    { dimensions: { date: "2026-12-23", siteTag: IRISH }, count: 30, sum: { visits: 2 } },
  ];
  const built = buildWeeklyTraffic({ today: "2026-12-23", sites, rows });

  assert.deepEqual(built.thisWeek, { start: "2026-12-21", end: "2026-12-27", partial: true, daysElapsed: 3 });
  assert.equal(built.allSites.weekdays.length, 7, "every weekday is present; none is a gap");
  assert.equal(built.allSites.weekdays.filter((day) => day.pending).length, 4);
  assert.deepEqual(built.allSites.weekdays.map((day) => day.last), [
    { pageViews: 0, visits: 0 }, { pageViews: 0, visits: 0 }, { pageViews: 0, visits: 0 },
    { pageViews: 0, visits: 0 }, { pageViews: 0, visits: 0 }, { pageViews: 0, visits: 0 },
    { pageViews: 0, visits: 0 },
  ], "last week had no rows at all, so every day is a real zero");
  assert.deepEqual(built.allSites.weekdays.map((day) => day.this.pageViews), [100, 20, 30, 0, 0, 0, 0]);
  assert.deepEqual(built.allSites.weekdays.map((day) => day.thisHasData), [true, true, true, false, false, false, false], "days with no row and pending days are not given data");
  assert.deepEqual(built.allSites.weekdays.map((day) => day.lastHasData), [false, false, false, false, false, false, false], "last week had no rows at all");
  assert.deepEqual(built.allSites.thisWeek, { pageViews: 150, visits: 52 });
  assert.deepEqual(built.allSites.lastWeek, { pageViews: 0, visits: 0 });

  // One site against all sites: Portfolio's Tuesday is in the all-sites figure only.
  assert.deepEqual(built.irishVisa.weekdays.map((day) => day.this), [
    { pageViews: 100, visits: 40 }, { pageViews: 0, visits: 0 }, { pageViews: 30, visits: 2 },
    { pageViews: 0, visits: 0 }, { pageViews: 0, visits: 0 }, { pageViews: 0, visits: 0 },
    { pageViews: 0, visits: 0 },
  ]);
  assert.deepEqual(built.irishVisa.thisWeek, { pageViews: 130, visits: 42 });
  assert.deepEqual(built.irishVisa.lastWeek, { pageViews: 0, visits: 0 });

  const total = (part) => built.sites.reduce(
    (sum, site) => ({ pageViews: sum.pageViews + site[part].pageViews, visits: sum.visits + site[part].visits }),
    { pageViews: 0, visits: 0 },
  );
  assert.deepEqual(total("thisWeek"), built.allSites.thisWeek, "all sites is every site summed");
  assert.deepEqual(total("lastWeek"), built.allSites.lastWeek);
  assert.equal(built.sites.find((site) => site.name === "Irish Visa Tracker").thisWeek.pageViews, 130);
  assert.equal(built.sites.find((site) => site.name === "Portfolio").thisWeek.pageViews, 20);
  assert.equal(built.sites.find((site) => site.name === "Game Hours").hasData, false);
});

test("weekly: an empty read and a single-day week keep the shape and mark no data", () => {
  const built = buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [] });
  assert.equal(built.allSites.weekdays.length, 7);
  assert.deepEqual(built.allSites.thisWeek, { pageViews: 0, visits: 0 });
  assert.deepEqual(built.allSites.lastWeek, { pageViews: 0, visits: 0 });
  assert.ok(built.allSites.weekdays.every((day) => day.lastHasData === false && day.thisHasData === false), "an empty read gives no day data, not a zero figure");
  assert.equal(built.allSites.hasData, false);
  assert.equal(built.irishVisa.hasData, false);
  assert.equal(built.allSites.sitesWithoutData.length, 3);
  assert.equal(built.allSites.sitesWithData, 0);

  // A Monday: one day into the week, one row on that day, the other six pending.
  const one = buildWeeklyTraffic({
    today: "2026-12-21", sites,
    rows: [{ dimensions: { date: "2026-12-21", siteTag: IRISH }, count: 40, sum: { visits: 9 } }],
  });
  assert.deepEqual(one.thisWeek, { start: "2026-12-21", end: "2026-12-27", partial: true, daysElapsed: 1 });
  assert.deepEqual(one.allSites.weekdays.map((day) => day.pending), [false, true, true, true, true, true, true]);
  assert.deepEqual(one.allSites.weekdays.map((day) => day.thisHasData), [true, false, false, false, false, false, false]);
  assert.equal(one.allSites.weekdays[0].lastHasData, false, "the previous Monday had no row");
  assert.deepEqual(one.allSites.weekdays[0].this, { pageViews: 40, visits: 9 });
  assert.deepEqual(one.allSites.thisWeek, { pageViews: 40, visits: 9 });
});

test("weekly: a list without the Irish Visa site, or a bad row, refuses instead of guessing", () => {
  const noIrish = sites.filter((site) => site.siteTag !== IRISH);
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites: noIrish, rows: [] }),
    /no irishvisaupdatetracker\.pages\.dev site — refusing to guess its tag/,
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-12-13", siteTag: IRISH }, count: 1, sum: { visits: 1 } }] }),
    /outside the window/,
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-12-24", siteTag: IRISH }, count: 1, sum: { visits: 1 } }] }),
    /outside the window/,
    "a row after today is outside the window",
  );
  assert.throws(
    () => buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [{ dimensions: { date: "2026-02-30", siteTag: IRISH }, count: 1, sum: { visits: 1 } }] }),
    /not a real date/,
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

test("data/traffic-weekly.json is a small real-data file the weekly charts can read", () => {
  assert.ok(existsSync(WEEK_FILE), "the week-on-week data file is committed");
  const path = "data/traffic-weekly.json";
  assert.ok(statSync(join(root, path)).size < 16384, "the weekly traffic file stays small");
  const data = JSON.parse(read(path));
  const daily = JSON.parse(read("data/traffic.json"));

  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(data.updatedOn));
  assert.equal(data.updatedOn, daily.updatedOn, "both files come from the same pull");
  assert.equal(data.window, daily.window, "both files carry the same refresh window");
  assert.equal(data.timeZone, "UTC");
  assert.deepEqual(WEEKDAYS, data.allSites.weekdays.map((day) => day.weekday));
  assert.deepEqual(WEEKDAYS, data.irishVisa.weekdays.map((day) => day.weekday));

  const thisMonday = mondayOf(data.updatedOn);
  const lastMonday = addDays(thisMonday, -7);
  const thisSunday = addDays(thisMonday, 6);
  const lastSunday = addDays(thisMonday, -1);
  assert.equal(data.from, lastMonday);
  assert.equal(data.to, data.updatedOn);
  assert.deepEqual(data.thisWeek, {
    start: thisMonday,
    end: thisSunday,
    partial: data.updatedOn < thisSunday,
    daysElapsed: Math.round((Date.parse(`${data.updatedOn}T00:00:00Z`) - Date.parse(`${thisMonday}T00:00:00Z`)) / 86400000) + 1,
  });
  assert.deepEqual(data.lastWeek, { start: lastMonday, end: lastSunday, partial: false, daysElapsed: 7 });

  for (const key of ["allSites", "irishVisa"]) {
    const series = data[key];
    assert.ok(series && series.name, `${key}: has a name`);
    assert.equal(series.weekdays.length, 7, `${key}: seven weekdays`);
    const sumThis = { pageViews: 0, visits: 0 };
    const sumLast = { pageViews: 0, visits: 0 };
    series.weekdays.forEach((day, i) => {
      assert.deepEqual(Object.keys(day).sort(), ["last", "lastDate", "lastHasData", "pending", "this", "thisDate", "thisHasData", "weekday"], `${key} ${day.weekday}: only the fields the data has`);
      assert.equal(day.lastDate, addDays(lastMonday, i));
      assert.equal(day.thisDate, addDays(thisMonday, i));
      assert.equal(day.pending, day.thisDate > data.updatedOn, `${key} ${day.weekday}: pending only after the data date`);
      assert.equal(typeof day.lastHasData, "boolean", `${key} ${day.weekday}: lastHasData is a boolean`);
      assert.equal(typeof day.thisHasData, "boolean", `${key} ${day.weekday}: thisHasData is a boolean`);
      if (!day.lastHasData) assert.deepEqual(day.last, { pageViews: 0, visits: 0 }, `${key} ${day.weekday}: a day with no row has no figure`);
      if (!day.thisHasData) assert.deepEqual(day.this, { pageViews: 0, visits: 0 }, `${key} ${day.weekday}: a day with no row or a pending day has no figure`);
      if (day.pending) {
        assert.deepEqual(day.this, { pageViews: 0, visits: 0 }, `${key} ${day.weekday}: a pending day carries zeros, not a guess`);
        assert.equal(day.thisHasData, false, `${key} ${day.weekday}: a pending day has no data yet`);
      }
      for (const part of ["last", "this"]) {
        for (const field of ["pageViews", "visits"]) {
          const value = day[part][field];
          assert.equal(typeof value, "number", `${key} ${day.weekday}: ${part}.${field} is a number`);
          assert.ok(Number.isFinite(value) && value >= 0, `${key} ${day.weekday}: ${part}.${field} is finite and not negative`);
        }
      }
      sumThis.pageViews += day.this.pageViews;
      sumThis.visits += day.this.visits;
      sumLast.pageViews += day.last.pageViews;
      sumLast.visits += day.last.visits;
    });
    assert.deepEqual(series.thisWeek, sumThis, `${key}: this week is the weekday sum`);
    assert.deepEqual(series.lastWeek, sumLast, `${key}: last week is the weekday sum`);
  }

  assert.equal(data.irishVisa.host, IRISH_VISA_HOST);
  assert.equal(data.irishVisa.hasData, data.irishVisa.weekdays.some((day) => day.this.pageViews > 0 || day.last.pageViews > 0));
  assert.ok(Array.isArray(data.sites) && data.sites.length >= 1);
  assert.equal(data.allSites.sitesWithData, data.sites.filter((site) => site.hasData).length);
  assert.deepEqual(
    data.allSites.sitesWithoutData.map((site) => site.host),
    data.sites.filter((site) => !site.hasData).map((site) => site.host),
    "sites with no rows are named, not given invented numbers",
  );
  assert.ok(data.sites.find((site) => site.host === IRISH_VISA_HOST), "the Irish Visa Tracker is in the site list");
  const text = read(path);
  assert.ok(!/site_token|Bearer |cfut_|gho_/i.test(text), "no token or credential is in the weekly traffic file");
  assert.ok(!/click/i.test(text), "the weekly traffic file carries no click figure, because Cloudflare has none");
});

test("the weekly charts read only the static weekly file and never call Cloudflare or /api/traffic", () => {
  const home = read("index.html");
  const script = read("script.js");
  const chart = read("weekly-chart.js");
  const css = read("style.css");

  assert.match(home, /data-weekly-chart="allSites"/);
  assert.ok(!home.includes("data-weekly-chart=\"irishVisa\""), "the second weekly chart is removed");
  assert.equal((home.match(/data-weekly-chart="/g) || []).length, 1, "one weekly chart");
  assert.equal((home.match(/<summary>Table of every weekday<\/summary>/g) || []).length, 1, "the chart keeps a table of every weekday");
  assert.ok(home.includes("Traffic, week on week"));
  assert.ok(home.includes("This week against last week, weekday by weekday (Monday to Sunday, UTC)"));
  assert.ok(home.includes("for every site in my Cloudflare Web Analytics account combined"));
  assert.ok(!home.includes("Irish Visa Tracker alone"), "the Irish Visa Tracker-only chart is gone");
  assert.ok(home.includes("The figures are not added together"));
  assert.ok(home.includes("The current week is part-day until Sunday"), "the page says the current week is part-day");
  assert.ok(home.includes("data/traffic-weekly.json"), "the source line names the file");
  assert.ok(home.includes("fetched twice a day"), "the source line says the files are refreshed twice a day");
  assert.ok(home.includes("07:00-09:00 and 16:00-18:00 Dublin time"), "the source line names both windows in Dublin time");
  assert.ok(home.includes("current window's stamp"), "the source line says the job checks the window stamp first");
  assert.ok(home.includes("The browser reads only that file"));
  assert.ok(home.includes("data-weekly-updated"), "the page has a last-updated slot");
  assert.match(chart, /const SOURCE = '\/data\/traffic-weekly\.json'/);
  assert.match(chart, /fetchJson\(SOURCE\)/, "the chart reads the file through the retrying fetch");
  assert.match(chart, /credentials: 'same-origin', cache: 'no-store'/, "the read stays same-origin and uncached");
  assert.match(chart, /REQUEST_TIMEOUT_MS = 4000/, "each attempt has a timeout");
  assert.match(chart, /RETRY_DELAYS_MS = \[300, 800\]/, "a failed attempt is retried with a short backoff");
  assert.match(chart, /Try again/, "a failed read offers a Try again button");
  assert.match(chart, /data-traffic-retry/, "the Try again control is marked for the browser checks");
  assert.match(css, /\.traffic-retry\s*\{[^}]*min-height:\s*44px/s, "the Try again button keeps the 44px tap box");
  assert.match(chart, /vs last week/, "the chart shows the change against last week");
  assert.match(chart, /tr-delta/, "the table shows the change against last week");
  assert.match(chart, /not yet/, "a weekday that has not happened yet says so");
  assert.match(chart, /lastHasData/, "the chart reads whether last week has a row for the weekday");
  assert.match(chart, /thisHasData/, "the chart reads whether this week has a row for the weekday");
  assert.match(chart, /no data/, "a day with no row is shown as no data");
  assert.match(chart, /not zero/, "the note says a missing day is not zero");
  assert.match(chart, /Last updated/);
  assert.match(chart, /thisWeek\.partial/);
  assert.match(chart, /daysElapsed/);
  assert.match(chart, /UTC/);
  assert.match(chart, /No data from Cloudflare for/, "the freshness line names any site with no data");
  assert.match(chart, /Weekly traffic could not be loaded right now/, "a failed read says so");
  assert.match(script, /script\.src = '\/weekly-chart\.min\.js'/);
  assert.match(script, /querySelector\('\[data-weekly-chart\]'\)/);
  for (const [name, text] of [["index.html", home], ["script.js", script], ["weekly-chart.js", chart]]) {
    assert.ok(!text.includes("api.cloudflare.com"), `${name} makes no direct Cloudflare API call`);
    assert.ok(!text.includes("CLOUDFLARE_API_TOKEN"), `${name} never names the token`);
    assert.ok(!text.includes("CLOUDFLARE_ACCOUNT_ID"), `${name} never names the account id`);
    assert.ok(!text.includes("/api/traffic"), `${name} never calls the removed /api/traffic Function`);
    assert.ok(!/cfut_|gho_/.test(text), `${name} carries no token`);
  }
  assert.ok(!existsSync(join(root, "functions/api/traffic.js")), "the old live traffic Function is removed");
  const routes = JSON.parse(read("_routes.json"));
  assert.ok(!routes.exclude.includes("/api/traffic"), "no Function route is registered for /api/traffic");
  assert.ok(routes.exclude.includes("/data/traffic.json") && routes.exclude.includes("/data/traffic-weekly.json"), "the middleware is kept off both static traffic files");
  assert.match(css, /\.traffic-weekly\s*\{/);
  assert.match(css, /\.traffic-key-last\s*\{/);
  assert.match(css, /\.tr-bar\.tr-last\s*\{/);
  assert.match(css, /\.tr-bar\.is-on\.tr-last\s*\{/);
  assert.match(css, /\.traffic-details summary\s*\{[^}]*min-height:\s*44px/s, "the weekly table summaries keep the 44px tap box");
});
