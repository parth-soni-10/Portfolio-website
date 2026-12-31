import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import dayChart from "../traffic-chart.js";
import weekChart from "../weekly-chart.js";
import { buildTraffic, buildWeeklyTraffic } from "../tools/refresh-traffic.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => readFileSync(join(root, name), "utf8");

// The expected sentences below are built from the committed data file the page
// reads, never from numbers typed here: a real refresh rewrites the dates and
// figures, so the tests must follow the file. Formatting matches the chart's
// own output rules.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dateOf = (s) => new Date(`${s}T00:00:00Z`);
const shortDay = (s) => `${dateOf(s).getUTCDate()} ${MONTHS[dateOf(s).getUTCMonth()]}`;
const longDay = (s) => `${dateOf(s).getUTCDate()} ${MONTHS_FULL[dateOf(s).getUTCMonth()]} ${dateOf(s).getUTCFullYear()}`;
const shortWithWeekday = (s) => `${WEEKDAYS[dateOf(s).getUTCDay()]} ${shortDay(s)}`;
const num = (n) => Number(n).toLocaleString("en-US");
const signed = (value) => (value > 0 ? `+${num(value)}` : `\u2212${num(Math.abs(value))}`);

const expectedDayRange = (days) => {
  const first = dateOf(days[0].date);
  const last = dateOf(days[days.length - 1].date);
  if (first.getUTCMonth() === last.getUTCMonth() && first.getUTCFullYear() === last.getUTCFullYear()) {
    const day = first.getUTCDate() === last.getUTCDate() ? `${last.getUTCDate()}` : `${first.getUTCDate()}\u2013${last.getUTCDate()}`;
    return `${day} ${MONTHS_FULL[last.getUTCMonth()]} ${last.getUTCFullYear()} UTC`;
  }
  if (first.getUTCFullYear() === last.getUTCFullYear()) {
    return `${shortDay(days[0].date)} \u2013 ${shortDay(days[days.length - 1].date)} ${last.getUTCFullYear()} UTC`;
  }
  return `${shortDay(days[0].date)} ${first.getUTCFullYear()} \u2013 ${shortDay(days[days.length - 1].date)} ${last.getUTCFullYear()} UTC`;
};

const dayChange = (current, previous, label, prevName) => {
  const diff = current - previous;
  return diff === 0 ? `no change in ${label} vs ${prevName}` : `${signed(diff)} ${label} vs ${prevName}`;
};

const expectedDaySentence = (pair, data) => {
  const day = pair.day;
  const previous = pair.previous;
  const name = `${shortWithWeekday(day.date)}${data && data.to === day.date ? " (part-day)" : ""}`;
  const prevName = previous ? shortWithWeekday(previous.date) : null;
  if (!day.hasData) {
    if (!previous) return `${name}: no data from Cloudflare.`;
    if (!previous.hasData) return `${name}: no data from Cloudflare. The day before (${prevName}) has no data either.`;
    return `${name}: no data from Cloudflare. The day before (${prevName}): ${num(previous.pageViews)} page views and ${num(previous.visits)} visits.`;
  }
  const own = `${num(day.pageViews)} page views and ${num(day.visits)} visits`;
  if (!previous) return `${name}: ${own}. No earlier day in this data to compare with.`;
  if (!previous.hasData) return `${name}: ${own}. The day before (${prevName}): no data from Cloudflare.`;
  const pv = dayChange(day.pageViews, previous.pageViews, "page views", prevName);
  const visits = dayChange(day.visits, previous.visits, "visits", prevName);
  return `${name}: ${own} (${pv}; ${visits}). Day before (${prevName}): ${num(previous.pageViews)} page views and ${num(previous.visits)} visits.`;
};

const spanText = (week) => {
  const a = dateOf(week.start);
  const b = dateOf(week.end);
  if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()) {
    return `${a.getUTCDate()}\u2013${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }
  if (a.getUTCFullYear() === b.getUTCFullYear()) {
    return `${a.getUTCDate()} ${MONTHS_FULL[a.getUTCMonth()]} \u2013 ${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  }
  return `${a.getUTCDate()} ${MONTHS_FULL[a.getUTCMonth()]} ${a.getUTCFullYear()} \u2013 ${b.getUTCDate()} ${MONTHS_FULL[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
};

const expectedWeekRange = (data) => `Last week ${spanText(data.lastWeek)} \u00b7 This week ${spanText(data.thisWeek)}${data.thisWeek.partial ? " (part-day)" : ""}`;

const weekChange = (current, previous, label) => {
  const diff = current - previous;
  return diff === 0 ? `no change in ${label} vs last week` : `${signed(diff)} ${label} vs last week`;
};

const expectedWeekSentence = (day, data) => {
  const lastText = day.lastHasData
    ? `${num(day.last.pageViews)} page views and ${num(day.last.visits)} visits`
    : "no data from Cloudflare";
  const lastLabel = `Last ${day.weekday} ${shortDay(day.lastDate)}: ${lastText}.`;
  if (day.pending) {
    return `${day.weekday} ${shortDay(day.thisDate)}: not yet \u2014 the data runs to ${longDay(data.updatedOn)} UTC. ${lastLabel}`;
  }
  if (!day.thisHasData) {
    return `${day.weekday} ${shortDay(day.thisDate)}: no data from Cloudflare. ${lastLabel}`;
  }
  const own = `${num(day.this.pageViews)} page views and ${num(day.this.visits)} visits`;
  if (!day.lastHasData) {
    return `${day.weekday} ${shortDay(day.thisDate)}: ${own}. No last-week data for this weekday to compare with. ${lastLabel}`;
  }
  const pv = weekChange(day.this.pageViews, day.last.pageViews, "page views");
  const visits = weekChange(day.this.visits, day.last.visits, "visits");
  return `${day.weekday} ${shortDay(day.thisDate)}: ${own} (${pv}; ${visits}). ${lastLabel}`;
};

const IRISH = "02b43b03c45f4ceab8c50b2cd3779ff5";
const PORTFOLIO = "75120ac1b22647b7a901981a3eba00e8";
const sites = [
  { siteTag: IRISH, host: "(irishvisaupdatetracker.pages.dev)$" },
  { siteTag: PORTFOLIO, host: "(parth-portfolio-wb.pages.dev)$" },
];

test("day chart: each day pairs with the real day before it in the committed data", () => {
  const data = JSON.parse(read("data/traffic.json"));
  const pairs = dayChart.dayPairs(data.allSites);
  assert.equal(dayChart.validSeries(data.allSites), true);
  assert.equal(pairs.length, data.allSites.days.length);
  assert.deepEqual(pairs.map((pair) => pair.date), data.allSites.days.map((day) => day.date), "the real dates from the data file, in order");
  assert.equal(pairs[0].previous, null, "the first day has no earlier day in the data");
  pairs.slice(1).forEach((pair, i) => {
    assert.equal(pair.previous.date, data.allSites.days[i].date, `${pair.date}: the day before is the previous entry`);
  });
  const total = dayChart.summarise(data.allSites);
  assert.equal(total.pageViews, data.allSites.totals.pageViews, "the chart sums the same real page views as the file");
  assert.equal(total.visits, data.allSites.totals.visits);
  assert.equal(total.daysWithData, data.allSites.days.filter((day) => day.hasData).length);
  assert.equal(data.allSites.days[0].date, data.from, "the file starts on its own from date");
  assert.equal(data.allSites.days[data.allSites.days.length - 1].date, data.to, "the file ends on its own to date");
  assert.equal(dayChart.rangeText(data.allSites.days), expectedDayRange(data.allSites.days), "the range text names the real first and last dates in the file");
});

test("day chart: change maths against the day before", () => {
  assert.equal(dayChart.change(2280, 1700, "page views", "Mon 21 Dec"), "+580 page views vs Mon 21 Dec");
  assert.equal(dayChart.change(100, 150, "visits", "Mon 21 Dec"), "\u221250 visits vs Mon 21 Dec");
  assert.equal(dayChart.change(820, 820, "visits", "Mon 21 Dec"), "no change in visits vs Mon 21 Dec");
  assert.equal(dayChart.change(50, null, "page views", "Mon 21 Dec"), null, "no earlier day means no change to state");
  assert.equal(dayChart.changeCell(2280, 1700, "21 Dec"), "+580 vs 21 Dec");
  assert.equal(dayChart.changeCell(100, 150, "21 Dec"), "\u221250 vs 21 Dec");
  assert.equal(dayChart.changeCell(50, 50, "21 Dec"), "no change");
  assert.equal(dayChart.changeCell(50, null, "21 Dec"), "\u2014");
  assert.deepEqual(dayChart.niceScale(0), { max: 1, ticks: [0, 1] }, "an empty plot never divides by zero");
  assert.ok(dayChart.niceScale(4650).max >= 4650);
});

test("day chart: sentences use the real dates and say when there is no earlier day", () => {
  const data = JSON.parse(read("data/traffic.json"));
  const pairs = dayChart.dayPairs(data.allSites);

  // Every day's sentence is the one the real figures and dates in the file give.
  pairs.forEach((pair) => {
    assert.equal(dayChart.sentence(pair, data), expectedDaySentence(pair, data), `${pair.date}: the sentence uses the file's real date and figures`);
  });

  // The first day has no earlier day and says so, using its real date.
  const first = pairs[0];
  const firstText = dayChart.sentence(first, data);
  if (first.day.hasData) {
    assert.equal(firstText, `${shortWithWeekday(first.date)}: ${num(first.day.pageViews)} page views and ${num(first.day.visits)} visits. No earlier day in this data to compare with.`);
  } else {
    assert.ok(firstText.includes("no data from Cloudflare"), "a first day with no row says no data");
    assert.ok(!/0 page views|0 visits/.test(firstText));
  }

  // Every later day names the real day before it and that day's real figures.
  pairs.slice(1).forEach((pair) => {
    const text = dayChart.sentence(pair, data);
    const prevName = shortWithWeekday(pair.previous.date);
    if (pair.day.hasData && pair.previous.hasData) {
      const pv = dayChange(pair.day.pageViews, pair.previous.pageViews, "page views", prevName);
      const visits = dayChange(pair.day.visits, pair.previous.visits, "visits", prevName);
      assert.ok(text.includes(`vs ${prevName}`), `${pair.date}: the change names the real previous day ${prevName}`);
      assert.ok(text.includes(`(${pv}; ${visits})`), `${pair.date}: the change is the real difference from ${prevName}`);
      assert.ok(text.endsWith(`Day before (${prevName}): ${num(pair.previous.pageViews)} page views and ${num(pair.previous.visits)} visits.`), `${pair.date}: the day before carries its real figures`);
    } else if (pair.day.hasData) {
      assert.ok(text.endsWith(`The day before (${prevName}): no data from Cloudflare.`), `${pair.date}: no change against a previous day with no data`);
    } else {
      assert.ok(text.includes("no data from Cloudflare"), `${pair.date}: a missing day says no data`);
      assert.ok(!/0 page views|0 visits/.test(text), `${pair.date}: a missing day never prints zero`);
    }
  });

  // The last day is the day the file runs to, so it is marked part-day.
  const lastPair = pairs[pairs.length - 1];
  assert.equal(lastPair.date, data.to, "the last day is the file's own to date");
  if (lastPair.day.hasData) {
    assert.ok(dayChart.sentence(lastPair, data).startsWith(`${shortWithWeekday(lastPair.date)} (part-day): `), "the latest day is marked part-day");
  }
});

test("day chart: an empty series is refused and a single-day series has no earlier day", () => {
  assert.equal(dayChart.validSeries({ days: [] }), false, "no days is not a drawable series");
  assert.equal(dayChart.validSeries(null), false);
  assert.deepEqual(dayChart.dayPairs({ days: [] }), []);
  assert.deepEqual(dayChart.summarise({ days: [] }), { pageViews: 0, visits: 0, days: 0, daysWithData: 0 });
  assert.equal(dayChart.rangeText([]), "");

  const single = { name: "All sites", days: [{ date: "2026-12-28", pageViews: 12, visits: 4, hasData: true }] };
  assert.equal(dayChart.validSeries(single), true, "one day is a valid chart");
  const pairs = dayChart.dayPairs(single);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].previous, null);
  assert.equal(dayChart.sentence(pairs[0], { to: "2026-12-28" }),
    "Mon 28 Dec (part-day): 12 page views and 4 visits. No earlier day in this data to compare with.");
  assert.deepEqual(dayChart.summarise(single), { pageViews: 12, visits: 4, days: 1, daysWithData: 1 });
  assert.equal(dayChart.rangeText(single.days), "28 December 2026 UTC");
});

test("day chart: no fake zero - a day with no Cloudflare row says no data, never 0", () => {
  // A real build with rows on two days only: the day between them has no row.
  const built = buildTraffic({
    today: "2026-12-22", sites,
    rows: [
      { dimensions: { date: "2026-12-21", siteTag: IRISH }, count: 30, sum: { visits: 10 } },
      { dimensions: { date: "2026-12-22", siteTag: PORTFOLIO }, count: 5, sum: { visits: 2 } },
    ],
  });
  const pairs = dayChart.dayPairs(built.allSites);
  const missing = pairs[3]; // 18 Dec
  assert.equal(missing.day.hasData, false);
  assert.deepEqual(missing.day, { date: "2026-12-18", pageViews: 0, visits: 0, hasData: false });
  const sentence = dayChart.sentence(missing, built);
  assert.equal(sentence, "Fri 18 Dec: no data from Cloudflare. The day before (Thu 17 Dec) has no data either.");
  assert.ok(!/0 page views|0 visits/.test(sentence), "a missing day never prints zero");
  assert.match(sentence, /no data/);

  // The day after a missing day has data but no change to report against it.
  const after = dayChart.sentence(pairs[4], built);
  assert.match(after, /^Sat 19 Dec: no data from Cloudflare\./);
  const missingNote = dayChart.notesFor("allSites", built, built.allSites);
  assert.match(missingNote, /Cloudflare returned no rows for .*so those days show no data, not zero\./);
  assert.match(missingNote, /Page views and visits are separate series/);

  const total = dayChart.summarise(built.allSites);
  assert.equal(total.pageViews, 35, "totals count only the days received");
  assert.equal(total.visits, 12);
  assert.equal(total.daysWithData, 2);
  assert.equal(total.days, 8);
});

test("day chart: a day after a missing day draws no change against the missing day", () => {
  const data = {
    updatedOn: "2026-12-24", from: "2026-12-22", to: "2026-12-24",
    allSites: {
      name: "All sites", days: [
        { date: "2026-12-22", pageViews: 30, visits: 10, hasData: true },
        { date: "2026-12-23", pageViews: 0, visits: 0, hasData: false },
        { date: "2026-12-24", pageViews: 50, visits: 20, hasData: true },
      ], totals: { pageViews: 80, visits: 30 }, sitesWithData: 1, sitesWithoutData: [],
    },
    sites: [],
  };
  const pairs = dayChart.dayPairs(data.allSites);
  assert.equal(dayChart.sentence(pairs[1], data),
    "Wed 23 Dec: no data from Cloudflare. The day before (Tue 22 Dec): 30 page views and 10 visits.");
  assert.equal(dayChart.sentence(pairs[2], data),
    "Thu 24 Dec (part-day): 50 page views and 20 visits. The day before (Wed 23 Dec): no data from Cloudflare.");
  assert.deepEqual(dayChart.summarise(data.allSites), { pageViews: 80, visits: 30, days: 3, daysWithData: 2 });
  assert.match(dayChart.notesFor("allSites", data, data.allSites), /Cloudflare returned no rows for 23 Dec, so that day shows no data, not zero\./);

  const empty = buildTraffic({ today: "2026-12-24", sites, rows: [] });
  assert.deepEqual(dayChart.summarise(empty.allSites), { pageViews: 0, visits: 0, days: 8, daysWithData: 0 });
  assert.equal(dayChart.sentence(dayChart.dayPairs(empty.allSites)[0], empty), "Thu 17 Dec: no data from Cloudflare.");
});

test("week chart: totals, change maths and the real weekday sentences", () => {
  const data = JSON.parse(read("data/traffic-weekly.json"));
  const series = data.allSites;
  assert.equal(weekChart.validSeries(series), true);

  // Week totals are the sum of the weekdays in the committed file, and the
  // file's own totals agree with that sum.
  const sumPart = (part, field) => series.weekdays.reduce((sum, day) => sum + day[part][field], 0);
  for (const field of ["pageViews", "visits"]) {
    assert.equal(series.thisWeek[field], sumPart("this", field), `this week ${field} is the weekday sum from the file`);
    assert.equal(series.lastWeek[field], sumPart("last", field), `last week ${field} is the weekday sum from the file`);
  }
  const totals = weekChart.totalsOf(series);
  assert.deepEqual(totals.thisWeek, series.thisWeek);
  assert.deepEqual(totals.lastWeek, series.lastWeek);

  // The change arithmetic itself: growth, no change, drop and no comparison.
  assert.equal(weekChart.change(220, 1700, "page views"), "\u22121,480 page views vs last week");
  assert.equal(weekChart.change(2280, 1700, "page views"), "+580 page views vs last week");
  assert.equal(weekChart.change(100, 100, "visits"), "no change in visits");
  assert.equal(weekChart.change(100, null, "visits"), null, "no last-week figure means no change to state");

  // Every weekday sentence is the one the file's own dates and figures give.
  series.weekdays.forEach((day) => {
    const text = weekChart.sentence(day, data);
    assert.equal(text, expectedWeekSentence(day, data), `${day.weekday}: the sentence uses the file's real dates and figures`);
    const lastLabel = day.lastHasData
      ? `Last ${day.weekday} ${shortDay(day.lastDate)}: ${num(day.last.pageViews)} page views and ${num(day.last.visits)} visits.`
      : `Last ${day.weekday} ${shortDay(day.lastDate)}: no data from Cloudflare.`;
    assert.ok(text.endsWith(lastLabel), `${day.weekday}: names last week's real date and figures`);
    if (day.pending) {
      assert.ok(text.startsWith(`${day.weekday} ${shortDay(day.thisDate)}: not yet \u2014 the data runs to ${longDay(data.updatedOn)} UTC. `), `${day.weekday}: a pending day says not yet and names the real data date`);
    } else if (!day.thisHasData) {
      assert.ok(text.startsWith(`${day.weekday} ${shortDay(day.thisDate)}: no data from Cloudflare. `), `${day.weekday}: a missing day says no data`);
      assert.ok(!/0 page views|0 visits/.test(text), `${day.weekday}: a missing day never prints zero`);
    } else if (!day.lastHasData) {
      assert.ok(text.startsWith(`${day.weekday} ${shortDay(day.thisDate)}: ${num(day.this.pageViews)} page views and ${num(day.this.visits)} visits. No last-week data for this weekday to compare with. `), `${day.weekday}: no last-week figure means no change to state`);
    } else {
      const pv = weekChange(day.this.pageViews, day.last.pageViews, "page views");
      const visits = weekChange(day.this.visits, day.last.visits, "visits");
      assert.ok(text.startsWith(`${day.weekday} ${shortDay(day.thisDate)}: ${num(day.this.pageViews)} page views and ${num(day.this.visits)} visits (${pv}; ${visits}). `), `${day.weekday}: the change is the real difference from last week's same weekday`);
    }
  });

  assert.equal(weekChart.rangeText(data), expectedWeekRange(data), "the range text names the real weeks in the file");
});

test("week chart: no fake zero - a missing day or a pending day says no data, not zero", () => {
  const week = {
    updatedOn: "2026-12-23", timeZone: "UTC", from: "2026-12-14", to: "2026-12-23",
    thisWeek: { start: "2026-12-21", end: "2026-12-27", partial: true, daysElapsed: 3 },
    lastWeek: { start: "2026-12-14", end: "2026-12-20", partial: false, daysElapsed: 7 },
    allSites: {
      name: "All sites", hasData: true,
      thisWeek: { pageViews: 50, visits: 20 }, lastWeek: { pageViews: 0, visits: 0 },
      weekdays: [
        { weekday: "Mon", lastDate: "2026-12-14", thisDate: "2026-12-21", pending: false, lastHasData: false, thisHasData: true, last: { pageViews: 0, visits: 0 }, this: { pageViews: 50, visits: 20 } },
        { weekday: "Tue", lastDate: "2026-12-15", thisDate: "2026-12-22", pending: false, lastHasData: false, thisHasData: false, last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 } },
        { weekday: "Wed", lastDate: "2026-12-16", thisDate: "2026-12-23", pending: false, lastHasData: false, thisHasData: true, last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 } },
        { weekday: "Thu", lastDate: "2026-12-17", thisDate: "2026-12-24", pending: true, lastHasData: false, thisHasData: false, last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 } },
        { weekday: "Fri", lastDate: "2026-12-18", thisDate: "2026-12-25", pending: true, lastHasData: false, thisHasData: false, last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 } },
        { weekday: "Sat", lastDate: "2026-12-19", thisDate: "2026-12-26", pending: true, lastHasData: false, thisHasData: false, last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 } },
        { weekday: "Sun", lastDate: "2026-12-20", thisDate: "2026-12-27", pending: true, lastHasData: false, thisHasData: false, last: { pageViews: 0, visits: 0 }, this: { pageViews: 0, visits: 0 } },
      ],
    },
    sites: [],
  };
  assert.equal(weekChart.validSeries(week.allSites), true);
  const tue = weekChart.sentence(week.allSites.weekdays[1], week);
  assert.equal(tue, "Tue 22 Dec: no data from Cloudflare. Last Tue 15 Dec: no data from Cloudflare.");
  assert.ok(!/0 page views|0 visits/.test(tue), "a missing day never prints zero");
  const mon = weekChart.sentence(week.allSites.weekdays[0], week);
  assert.equal(mon, "Mon 21 Dec: 50 page views and 20 visits. No last-week data for this weekday to compare with. Last Mon 14 Dec: no data from Cloudflare.");
  const thu = weekChart.sentence(week.allSites.weekdays[3], week);
  assert.match(thu, /^Thu 24 Dec: not yet/);
  const missing = weekChart.missingDays(week.allSites);
  assert.ok(missing.includes("14 Dec (last week)"));
  assert.ok(missing.includes("15 Dec (last week)"));
  assert.ok(missing.includes("22 Dec (this week)"));
  assert.ok(!missing.some((entry) => entry.includes("24 Dec")), "a pending day is not called a missing day");
  assert.match(weekChart.notesFor("allSites", week, week.allSites), /those days show no data, not zero/);
});

for (const [name, chart, label] of [["day", dayChart, "Traffic data"], ["week", weekChart, "Weekly traffic"]]) {
  test(`${name} chart: a failed first fetch is retried and the second response is used unchanged`, async () => {
    assert.ok(chart.RETRY_DELAYS_MS.length >= 2, "more than one retry");
    assert.ok(chart.RETRY_DELAYS_MS.every((ms) => ms > 0 && ms <= 2000), "a short backoff");
    assert.ok(chart.REQUEST_TIMEOUT_MS > 0 && chart.REQUEST_TIMEOUT_MS <= 10000, "a bounded timeout on each attempt");
    const calls = [];
    const waits = [];
    let seen = null;
    const data = await chart.fetchJson(chart.SOURCE, {
      fetchImpl: async (url, options) => {
        calls.push(url);
        seen = options;
        if (calls.length === 1) return { ok: false, status: 503, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ updatedOn: "2026-12-28" }) };
      },
      sleep: async (ms) => { waits.push(ms); },
    });
    assert.deepEqual(data, { updatedOn: "2026-12-28" }, "the real second response, unchanged");
    assert.deepEqual(calls, [chart.SOURCE, chart.SOURCE], "one retry after the failed first fetch");
    assert.deepEqual(waits, [chart.RETRY_DELAYS_MS[0]], "the short backoff runs between attempts");
    assert.equal(seen.credentials, "same-origin");
    assert.equal(seen.cache, "no-store");
    assert.ok(seen.signal instanceof AbortSignal, "each request carries an abort signal for the timeout");
  });

  test(`${name} chart: a hung first response times out and the retry recovers`, async () => {
    let calls = 0;
    const waits = [];
    const data = await chart.fetchJson(chart.SOURCE, {
      timeoutMs: 20,
      retryDelaysMs: [1],
      fetchImpl: (url, options) => {
        calls += 1;
        if (calls === 1) {
          return new Promise((resolve, reject) => {
            options.signal.addEventListener("abort", () => reject(new Error("aborted by timeout")));
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) });
      },
      sleep: async (ms) => { waits.push(ms); },
    });
    assert.deepEqual(data, { ok: true }, "the retry after the timeout returns the real data");
    assert.equal(calls, 2, "the hung request is aborted and tried once more");
    assert.deepEqual(waits, [1]);
  });

  test(`${name} chart: every attempt fails and the reader is told, with a Try again button`, async () => {
    let calls = 0;
    const waits = [];
    await assert.rejects(
      chart.fetchJson(chart.SOURCE, {
        fetchImpl: async () => { calls += 1; throw new Error("network down"); },
        sleep: async (ms) => { waits.push(ms); },
      }),
      /network down/,
    );
    assert.equal(calls, chart.RETRY_DELAYS_MS.length + 1, "the first try plus every retry");
    assert.deepEqual(waits, chart.RETRY_DELAYS_MS, "the full backoff between attempts");
    const source = read(name === "day" ? "traffic-chart.js" : "weekly-chart.js");
    assert.match(source, new RegExp(`${label} could not be loaded right now\\.`), "the failure message says the read failed");
    assert.match(source, /Try again/, "the failure state offers a Try again button");
    assert.match(source, /if \(retry\) \{[\s\S]*button\.addEventListener\('click', retry\)/, "the button calls the loader again");
    assert.match(source, /headline\.textContent = 'Traffic unavailable'/, "the card says it is unavailable, with no invented numbers");
  });
}

test("week chart: empty and single-day reads keep the shape and mark no data", () => {
  assert.equal(weekChart.validSeries({ weekdays: [] }), false, "no weekdays is not a drawable series");
  const empty = buildWeeklyTraffic({ today: "2026-12-23", sites, rows: [] });
  assert.deepEqual(weekChart.totalsOf(empty.allSites), { thisWeek: { pageViews: 0, visits: 0 }, lastWeek: { pageViews: 0, visits: 0 } });
  assert.ok(empty.allSites.weekdays.every((day) => day.lastHasData === false && day.thisHasData === false));
  assert.ok(weekChart.missingDays(empty.allSites).length > 0);

  const one = buildWeeklyTraffic({
    today: "2026-12-21", sites,
    rows: [{ dimensions: { date: "2026-12-21", siteTag: IRISH }, count: 40, sum: { visits: 9 } }],
  });
  assert.equal(weekChart.validSeries(one.allSites), true);
  assert.equal(one.allSites.weekdays[0].thisHasData, true);
  assert.equal(one.allSites.weekdays[1].pending, true);
  assert.equal(weekChart.sentence(one.allSites.weekdays[1], one),
    "Tue 22 Dec: not yet \u2014 the data runs to 21 December 2026 UTC. Last Tue 15 Dec: no data from Cloudflare.");
  assert.equal(weekChart.sentence(one.allSites.weekdays[0], one),
    "Mon 21 Dec: 40 page views and 9 visits. No last-week data for this weekday to compare with. Last Mon 14 Dec: no data from Cloudflare.");
});
