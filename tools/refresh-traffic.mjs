#!/usr/bin/env node
/**
 * Refresh the two traffic data files the home page charts read.
 *
 *   node tools/refresh-traffic.mjs [--check] [--force]
 *
 * Reads Cloudflare Web Analytics through the account-level GraphQL Analytics
 * API: the RUM page-load dataset (`rumPageloadEventsAdaptiveGroups`) grouped
 * by day and site tag. One pull writes both files:
 *
 *   data/traffic.json         last seven full UTC days plus today, day by day,
 *                             each day marked with whether Cloudflare returned
 *                             a row for it (so the page shows no data, not zero)
 *   data/traffic-weekly.json  this week against last week, weekday by weekday
 *                             (Monday to Sunday UTC), all sites and Irish Visa,
 *                             each day marked the same way
 *
 * The site tags come from the RUM site list endpoint on every run - none is
 * typed here. The home page only reads the two static files; the API token
 * and account id are read from the environment, so they never reach the
 * browser or a committed file.
 *
 * --force pulls and writes even when the current refresh window is already
 * stamped. It is for seeding a newly added data file by hand; the scheduled
 * workflow never passes it, so the twice-a-day limit is unchanged.
 *
 *   CLOUDFLARE_API_TOKEN   read-only token for the account's RUM analytics
 *   CLOUDFLARE_ACCOUNT_ID  the account that owns the RUM sites
 *
 * A source that does not answer, or answers malformed data, fails the run and
 * writes nothing. `--check` reports whether the committed file matches what
 * the API returns now and writes nothing either.
 *
 * No dependencies: Node's fetch. Exit codes go through process.exitCode so a
 * keep-alive socket from a fetch is never torn down mid-close.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const HERE = new URL('..', import.meta.url);
export const FILE = new URL('data/traffic.json', HERE);
export const WEEK_FILE = new URL('data/traffic-weekly.json', HERE);
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const API = 'https://api.cloudflare.com/client/v4';
const GRAPHQL = `${API}/graphql`;
const UA = { 'user-agent': 'parth-portfolio-wb/1.0 (+traffic refresh)' };

/** The sites this account's RUM list is expected to carry, named for the page. */
export const SITE_NAMES = {
  'parth-portfolio-wb.pages.dev': 'Portfolio',
  'irishvisaupdatetracker.pages.dev': 'Irish Visa Tracker',
  'contenttrackerdashboard.pages.dev': 'Content Tracking Dashboard',
  'gamehours.pages.dev': 'Game Hours',
  'rbiweeklydashboard.pages.dev': 'RBI Weekly Dashboard',
  'terralensearth.pages.dev': 'TerraLens',
  'ucdcsnlmodulepicker.pages.dev': 'CSNL Module Picker',
};
export const IRISH_VISA_HOST = 'irishvisaupdatetracker.pages.dev';
/** The last seven full days plus today. */
export const WINDOW_DAYS = 8;

const QUERY = `query Traffic($accountTag: String!, $from: Date!, $to: Date!, $siteTags: [String!]!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rumPageloadEventsAdaptiveGroups(
        limit: 1000
        filter: { date_geq: $from, date_leq: $to, siteTag_in: $siteTags }
        orderBy: [date_ASC]
      ) {
        count
        sum { visits }
        dimensions { date siteTag }
      }
    }
  }
}`;

const num = (n) => Number(n).toLocaleString('en-US');
const isoDay = (date) => date.toISOString().slice(0, 10);
const DAY_MS = 86400000;

export function todayIso(now = new Date()) {
  return isoDay(now);
}

/** A real calendar day as a UTC Date; throws on a bad or impossible date. */
function dayOf(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`not an ISO date: ${value}`);
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || isoDay(date) !== value) throw new Error(`not a real date: ${value}`);
  return date;
}

export function addDays(day, days) {
  const date = dayOf(day);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
}

/** The Monday of the Monday-to-Sunday UTC week that contains `day`. */
export function mondayOf(day) {
  const date = dayOf(day);
  const back = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - back);
  return isoDay(date);
}

/**
 * The two Monday-to-Sunday UTC weeks the weekly charts compare: this week so
 * far and the full week before it. `from` is the first day to fetch (the
 * previous Monday), `to` is today. The current week is `partial` until Sunday
 * and `daysElapsed` counts the days received so far (1 to 7).
 */
export function weekWindow(today) {
  dayOf(today);
  const thisMonday = mondayOf(today);
  const thisSunday = addDays(thisMonday, 6);
  const lastMonday = addDays(thisMonday, -7);
  const lastSunday = addDays(thisMonday, -1);
  return {
    thisMonday,
    thisSunday,
    lastMonday,
    lastSunday,
    from: lastMonday,
    to: today,
    partial: today < thisSunday,
    daysElapsed: Math.round((dayOf(today) - dayOf(thisMonday)) / DAY_MS) + 1,
  };
}

/**
 * The two daily refresh windows, in Dublin wall-clock time. The first check
 * that runs inside a window pulls from Cloudflare and stamps the window in
 * data/traffic.json. A check that runs after a window ended still catches it
 * up, so a late or missed cron run is not lost. The stamp is a key like
 * "2026-12-24T07:00 Europe/Dublin" (the window's start).
 */
export const REFRESH_WINDOWS = [
  { id: 'morning', hour: 7 },
  { id: 'evening', hour: 16 },
];
/** Each window stays open for this many hours after its start hour. */
export const WINDOW_HOURS = 2;
export const WINDOW_KEY = /^\d{4}-\d{2}-\d{2}T(07|16):00 Europe\/Dublin$/;

const DUBLIN = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Dublin',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** Dublin wall-clock parts of an instant. */
export function dublinParts(date) {
  const parts = {};
  for (const part of DUBLIN.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}

const pad2 = (n) => String(n).padStart(2, '0');

/** UTC milliseconds of a Dublin wall-clock date at `hour`:00:00. */
export function dublinHourToUtc(year, month, day, hour) {
  const guess = Date.UTC(year, month - 1, day, hour, 0, 0);
  const offsetAt = (ms) => {
    const p = dublinParts(new Date(ms));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
  };
  let utc = guess - offsetAt(guess);
  const offsetAfter = offsetAt(utc);
  if (guess - offsetAfter !== utc) utc = guess - offsetAfter;
  return utc;
}

/** Every window start at or before `now`, oldest first (yesterday and today is enough). */
function windowsBefore(now) {
  const p = dublinParts(now);
  const base = Date.UTC(p.year, p.month - 1, p.day);
  const out = [];
  for (const delta of [-1, 0]) {
    const d = new Date(base + delta * 86400000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    for (const w of REFRESH_WINDOWS) {
      const utc = dublinHourToUtc(y, m, day, w.hour);
      if (utc <= now.getTime()) {
        out.push({ key: `${y}-${pad2(m)}-${pad2(day)}T${pad2(w.hour)}:00 Europe/Dublin`, id: w.id, utc });
      }
    }
  }
  return out.sort((a, b) => a.utc - b.utc);
}

/**
 * Whether the committed file needs a pull now. Pure: the workflow, the tool
 * and the tests call the same decision. The latest window that has started is
 * due unless data/traffic.json already carries that window's stamp (or a
 * later one). No file, no stamp, a bad stamp or an older stamp means a pull is
 * due. `reason` is 'inside-window' (first check in the open window),
 * 'catch-up' (a window that no check served while it was open) or 'done'.
 */
export function refreshNeed(currentText, now = new Date()) {
  const nowMs = now.getTime();
  const due = windowsBefore(now).pop();
  let done = null;
  try {
    const stamp = JSON.parse(currentText)?.window;
    if (typeof stamp === 'string' && WINDOW_KEY.test(stamp)) done = stamp;
  } catch {
    done = null;
  }
  const inside = nowMs >= due.utc && nowMs < due.utc + WINDOW_HOURS * 3600 * 1000;
  if (done && done >= due.key) {
    return { needs: false, window: due.key, done, reason: 'done', inside };
  }
  return { needs: true, window: due.key, done, reason: inside ? 'inside-window' : 'catch-up', inside };
}

/** The eight UTC dates ending on `today`: seven full days and today. */
export function windowDays(today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || '')) throw new Error(`not an ISO date: ${today}`);
  const start = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || isoDay(start) !== today) throw new Error(`not a real date: ${today}`);
  return Array.from({ length: WINDOW_DAYS }, (_, i) => {
    const day = new Date(start.getTime());
    day.setUTCDate(day.getUTCDate() - (WINDOW_DAYS - 1 - i));
    return isoDay(day);
  });
}

/** "contenttrackerdashboard.pages.dev" from "(contenttrackerdashboard.pages.dev)$". */
export function hostnameOf(pattern) {
  return String(pattern ?? '').trim().replace(/^\^/, '').replace(/\$$/, '').replace(/^\(|\)$/g, '');
}

export function nameOf(host) {
  return SITE_NAMES[host] || host;
}

function amount(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${label} is not a non-negative number`);
  }
  return value;
}

function totals(days) {
  return days.reduce(
    (sum, day) => ({ pageViews: sum.pageViews + day.pageViews, visits: sum.visits + day.visits }),
    { pageViews: 0, visits: 0 },
  );
}

/**
 * Shape the RUM rows into the small file the page reads. Pure: the same inputs
 * always make the same object. A day with no Cloudflare row keeps zero values
 * and `hasData: false`, so the page shows "no data" for it, never a zero bar.
 * A site with no rows at all is named in `sitesWithoutData` instead of being
 * given a made-up figure.
 */
/** Validate the RUM site list once for both builders. */
function validateSites(sites) {
  if (!Array.isArray(sites) || !sites.length) throw new Error('the RUM site list returned no sites');
  const list = sites.map((site) => {
    const tag = site?.siteTag;
    if (typeof tag !== 'string' || !/^[a-f0-9]{32}$/.test(tag)) throw new Error('a RUM site has no usable site tag');
    const host = hostnameOf(site.host);
    if (!host) throw new Error(`the RUM site ${tag} has no host`);
    return { siteTag: tag, host, name: nameOf(host) };
  });
  if (new Set(list.map((site) => site.siteTag)).size !== list.length) {
    throw new Error('the RUM site list repeats a site tag');
  }
  const irish = list.find((site) => site.host === IRISH_VISA_HOST);
  if (!irish) throw new Error(`the RUM site list has no ${IRISH_VISA_HOST} site — refusing to guess its tag`);
  return { list, irish };
}

export function buildTraffic({ today, sites, rows }) {
  const days = windowDays(today);
  const dayKeys = new Set(days);
  const { list, irish } = validateSites(sites);

  const byDay = new Map(days.map((date) => [date, { date, pageViews: 0, visits: 0, hasData: false }]));
  const ivByDay = new Map(days.map((date) => [date, { date, pageViews: 0, visits: 0, hasData: false }]));
  const bySite = new Map(list.map((site) => [site.siteTag, { ...site, pageViews: 0, visits: 0, hasData: false }]));

  if (!Array.isArray(rows)) throw new Error('the GraphQL answer carried no rows');
  for (const row of rows) {
    const date = row?.dimensions?.date;
    const tag = row?.dimensions?.siteTag;
    if (!dayKeys.has(date)) throw new Error(`the GraphQL answer carried a row outside the window: ${date}`);
    const site = bySite.get(tag);
    if (!site) throw new Error(`the GraphQL answer carried an unknown site tag: ${tag}`);
    const pageViews = amount(row.count, `page views for ${site.name} on ${date}`);
    const visits = amount(row.sum?.visits, `visits for ${site.name} on ${date}`);

    const day = byDay.get(date);
    day.pageViews += pageViews;
    day.visits += visits;
    day.hasData = true;
    site.pageViews += pageViews;
    site.visits += visits;
    site.hasData = true;
    if (tag === irish.siteTag) {
      const iv = ivByDay.get(date);
      iv.pageViews += pageViews;
      iv.visits += visits;
      iv.hasData = true;
    }
  }

  const dayList = days.map((date) => byDay.get(date));
  const ivDays = days.map((date) => ivByDay.get(date));
  const siteList = list
    .map((site) => {
      const built = bySite.get(site.siteTag);
      return {
        name: built.name,
        host: built.host,
        pageViews: built.pageViews,
        visits: built.visits,
        hasData: built.hasData,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const without = siteList.filter((site) => !site.hasData).map((site) => ({ name: site.name, host: site.host }));

  return {
    updatedOn: today,
    from: days[0],
    to: days[days.length - 1],
    allSites: {
      name: 'All sites',
      days: dayList,
      totals: totals(dayList),
      sitesWithData: siteList.length - without.length,
      sitesWithoutData: without,
    },
    irishVisa: {
      name: 'Irish Visa Tracker',
      host: irish.host,
      days: ivDays,
      totals: totals(ivDays),
      hasData: bySite.get(irish.siteTag).hasData,
    },
    sites: siteList,
  };
}

/**
 * Shape the same RUM rows into the week-on-week answer the weekly chart reads:
 * this week against last week, weekday by weekday (Monday to Sunday UTC), for
 * every site summed and for the Irish Visa Tracker alone. Pure. Each day part
 * carries `hasData` (`lastHasData`, `thisHasData`) so a day with no Cloudflare
 * row is shown as "no data", never as zero. A weekday this week that has not
 * happened yet is `pending` with zeros so the page can say "not yet" instead of
 * drawing a fall day as a real zero. Page views and visits stay separate
 * series. Sites with no rows at all are named in `sitesWithoutData`, never
 * given a made-up figure.
 */
export function buildWeeklyTraffic({ today, sites, rows }) {
  const win = weekWindow(today);
  const { thisMonday, thisSunday, lastMonday, lastSunday, from, to, partial, daysElapsed } = win;
  const { list, irish } = validateSites(sites);

  const zero = () => ({ pageViews: 0, visits: 0 });
  const bucket = () => ({ pageViews: 0, visits: 0, hasData: false });
  const dates = [];
  for (let day = lastMonday; day <= to; day = addDays(day, 1)) dates.push(day);
  const allByDate = new Map(dates.map((date) => [date, bucket()]));
  const ivByDate = new Map(dates.map((date) => [date, bucket()]));
  const bySite = new Map(list.map((site) => [site.siteTag, {
    ...site, all: zero(), last: zero(), this: zero(), hasData: false,
  }]));

  if (!Array.isArray(rows)) throw new Error('the GraphQL answer carried no rows');
  for (const row of rows) {
    const date = row?.dimensions?.date;
    const tag = row?.dimensions?.siteTag;
    dayOf(date);
    if (date < from || date > to) throw new Error(`the GraphQL answer carried a row outside the window: ${date}`);
    const site = bySite.get(tag);
    if (!site) throw new Error(`the GraphQL answer carried an unknown site tag: ${tag}`);
    const pageViews = amount(row.count, `page views for ${site.name} on ${date}`);
    const visits = amount(row.sum?.visits, `visits for ${site.name} on ${date}`);
    const add = (target) => { target.pageViews += pageViews; target.visits += visits; };
    const all = allByDate.get(date);
    add(all);
    all.hasData = true;
    add(date < thisMonday ? site.last : site.this);
    add(site.all);
    site.hasData = true;
    if (tag === irish.siteTag) {
      const iv = ivByDate.get(date);
      add(iv);
      iv.hasData = true;
    }
  }

  const weekdaysFor = (byDate) => WEEKDAYS.map((weekday, index) => {
    const lastDate = addDays(lastMonday, index);
    const thisDate = addDays(thisMonday, index);
    const pending = thisDate > to;
    const last = byDate.get(lastDate);
    const here = pending ? bucket() : byDate.get(thisDate);
    return {
      weekday,
      lastDate,
      thisDate,
      pending,
      lastHasData: last.hasData,
      thisHasData: !pending && here.hasData,
      last: { pageViews: last.pageViews, visits: last.visits },
      this: { pageViews: here.pageViews, visits: here.visits },
    };
  });
  const sumThis = (days) => days.reduce(
    (sum, day) => ({ pageViews: sum.pageViews + day.this.pageViews, visits: sum.visits + day.this.visits }),
    zero(),
  );
  const sumLast = (days) => days.reduce(
    (sum, day) => ({ pageViews: sum.pageViews + day.last.pageViews, visits: sum.visits + day.last.visits }),
    zero(),
  );

  const allWeekdays = weekdaysFor(allByDate);
  const ivWeekdays = weekdaysFor(ivByDate);
  const siteList = list
    .map((site) => {
      const built = bySite.get(site.siteTag);
      return {
        name: built.name,
        host: built.host,
        pageViews: built.all.pageViews,
        visits: built.all.visits,
        thisWeek: { pageViews: built.this.pageViews, visits: built.this.visits },
        lastWeek: { pageViews: built.last.pageViews, visits: built.last.visits },
        hasData: built.hasData,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const without = siteList.filter((site) => !site.hasData).map((site) => ({ name: site.name, host: site.host }));

  return {
    updatedOn: today,
    timeZone: 'UTC',
    from,
    to,
    thisWeek: { start: thisMonday, end: thisSunday, partial, daysElapsed },
    lastWeek: { start: lastMonday, end: lastSunday, partial: false, daysElapsed: 7 },
    allSites: {
      name: 'All sites',
      weekdays: allWeekdays,
      thisWeek: sumThis(allWeekdays),
      lastWeek: sumLast(allWeekdays),
      hasData: siteList.some((site) => site.hasData),
      sitesWithData: siteList.length - without.length,
      sitesWithoutData: without,
    },
    irishVisa: {
      name: 'Irish Visa Tracker',
      host: irish.host,
      weekdays: ivWeekdays,
      thisWeek: sumThis(ivWeekdays),
      lastWeek: sumLast(ivWeekdays),
      hasData: bySite.get(irish.siteTag).hasData,
    },
    sites: siteList,
  };
}

async function answerJson(response, label) {
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`${label} did not answer JSON`);
  }
  return body;
}

/** Read the RUM site list and the daily page views from Cloudflare. */
export async function fetchTraffic({ token, account, fetchImpl = fetch, now = new Date() }) {
  if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set');
  if (!/^[a-f0-9]{32}$/.test(account || '')) throw new Error('CLOUDFLARE_ACCOUNT_ID is not set or is not an account id');

  const today = todayIso(now);
  const days = windowDays(today);
  const week = weekWindow(today);
  const auth = { Authorization: `Bearer ${token}`, ...UA };

  let listResponse;
  try {
    listResponse = await fetchImpl(`${API}/accounts/${account}/rum/site_info/list`, {
      headers: auth,
      cache: 'no-store',
    });
  } catch (error) {
    throw new Error(`the RUM site list could not be fetched (${error.message})`);
  }
  if (!listResponse.ok) throw new Error(`the RUM site list answered HTTP ${listResponse.status}`);
  const listBody = await answerJson(listResponse, 'the RUM site list');
  if (!listBody?.success || !Array.isArray(listBody.result)) {
    const why = (listBody?.errors || []).map((error) => error.message).join('; ') || 'no result';
    throw new Error(`the RUM site list failed: ${why}`);
  }
  // Only the tag and host are kept: the site token in the same object is never
  // read into the file, the output or an error message.
  const sites = listBody.result.map((site) => ({ siteTag: site.site_tag, host: site.host }));
  const tags = sites.map((site) => site.siteTag);
  if (!tags.length || tags.some((tag) => typeof tag !== 'string' || !/^[a-f0-9]{32}$/.test(tag))) {
    throw new Error('the RUM site list has no usable site tags');
  }

  let pageResponse;
  try {
    pageResponse = await fetchImpl(GRAPHQL, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        query: QUERY,
        variables: { accountTag: account, from: week.from, to: today, siteTags: tags },
      }),
      cache: 'no-store',
    });
  } catch (error) {
    throw new Error(`Cloudflare GraphQL could not be fetched (${error.message})`);
  }
  if (!pageResponse.ok) throw new Error(`Cloudflare GraphQL answered HTTP ${pageResponse.status}`);
  const body = await answerJson(pageResponse, 'Cloudflare GraphQL');
  if (body?.errors?.length) {
    throw new Error(`Cloudflare GraphQL returned errors: ${body.errors.map((error) => error.message).join('; ')}`);
  }
  const rows = body?.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups;
  if (!Array.isArray(rows)) throw new Error('Cloudflare GraphQL returned no rumPageloadEventsAdaptiveGroups rows');

  // The weekly builder checks every row and the dates; the daily builder then
  // gets only its own eight-day slice of the same answer.
  const weekly = buildWeeklyTraffic({ today, sites, rows });
  const dayKeys = new Set(days);
  const daily = buildTraffic({ today, sites, rows: rows.filter((row) => dayKeys.has(row?.dimensions?.date)) });
  return { daily, weekly };
}

/**
 * Fetch, compare with the committed files and (unless `--check`) write them.
 * One Cloudflare pull feeds both data/traffic.json and data/traffic-weekly.json,
 * so the twice-a-day cadence is unchanged. The window decision runs first:
 * when the current window is already stamped in the daily file, this makes no
 * Cloudflare request and writes nothing. Nothing is written on a failed read,
 * and a file whose content did not change is not rewritten.
 */
export async function refreshTraffic({
  token,
  account,
  fetchImpl = fetch,
  now = new Date(),
  check = false,
  force = false,
  file = FILE,
  weekFile = WEEK_FILE,
  read = (target) => readFile(target, 'utf8'),
  write = (target, text) => writeFile(target, text),
} = {}) {
  const readIfAny = async (target) => {
    try {
      return await read(target);
    } catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
  };
  const current = await readIfAny(file);
  const decision = refreshNeed(current ?? '', now);
  if (!check && !force && !decision.needs) {
    return { changed: false, stale: false, skipped: true, decision, traffic: null, weekly: null };
  }
  const { daily, weekly } = await fetchTraffic({ token, account, fetchImpl, now });
  // An all-zero answer is accepted only when the daily file has no figures
  // yet. A real read on 24 Dec 2026 once returned no rows for every site while
  // the file held 10,214 page views; replacing good figures with zeros would
  // lose data, so this fails the run and writes nothing for the next check.
  const pageViewsOf = (value) => value?.allSites?.totals?.pageViews ?? 0;
  if (pageViewsOf(daily) === 0) {
    let currentPageViews = 0;
    try {
      currentPageViews = pageViewsOf(JSON.parse(current));
    } catch {
      currentPageViews = 0;
    }
    if (currentPageViews > 0) {
      throw new Error(
        `the Cloudflare answer had no page views for any site in the window, but data/traffic.json has ${currentPageViews}; ` +
        'refusing to replace good figures with an all-zero answer',
      );
    }
  }
  const currentWeek = await readIfAny(weekFile);
  const dailyData = JSON.stringify(daily, null, 2) + '\n';
  const weeklyData = JSON.stringify(weekly, null, 2) + '\n';
  const stamped = { ...daily, window: decision.window };
  const stampedWeek = { ...weekly, window: decision.window };
  const next = JSON.stringify(stamped, null, 2) + '\n';
  const nextWeek = JSON.stringify(stampedWeek, null, 2) + '\n';
  if (check) {
    const dataOnly = (text) => {
      try {
        const object = JSON.parse(text);
        delete object.window;
        return JSON.stringify(object, null, 2) + '\n';
      } catch {
        return null;
      }
    };
    const stale = dataOnly(current) !== dailyData || dataOnly(currentWeek) !== weeklyData;
    return { changed: false, stale, skipped: false, decision, traffic: stamped, weekly: stampedWeek };
  }
  let changed = false;
  if (current !== next) {
    await write(file, next);
    changed = true;
  }
  if (currentWeek !== nextWeek) {
    await write(weekFile, nextWeek);
    changed = true;
  }
  return { changed, stale: false, skipped: false, decision, traffic: stamped, weekly: stampedWeek };
}

function summaryOf(traffic) {
  const all = traffic.allSites.totals;
  const iv = traffic.irishVisa.totals;
  return `${num(all.pageViews)} page views and ${num(all.visits)} visits across ${traffic.sites.length} sites, ` +
    `Irish Visa Tracker ${num(iv.pageViews)} page views and ${num(iv.visits)} visits, ${traffic.from} to ${traffic.to}`;
}

function weeklySummaryOf(weekly) {
  const all = weekly.allSites;
  const iv = weekly.irishVisa;
  const done = weekly.thisWeek.partial ? `${weekly.thisWeek.daysElapsed} of 7 days so far` : 'complete';
  return `week on week (${weekly.thisWeek.start} to ${weekly.thisWeek.end}, ${done}): all sites ` +
    `${num(all.thisWeek.pageViews)} page views / ${num(all.thisWeek.visits)} visits vs ` +
    `${num(all.lastWeek.pageViews)} / ${num(all.lastWeek.visits)} last week, Irish Visa Tracker ` +
    `${num(iv.thisWeek.pageViews)} / ${num(iv.thisWeek.visits)} vs ${num(iv.lastWeek.pageViews)} / ${num(iv.lastWeek.visits)}`;
}

async function main() {
  // The scheduled job runs every 30 minutes and asks first whether the
  // current Dublin window is already stamped in data/traffic.json. This needs
  // no credentials, no network and no write.
  if (process.argv.includes('--needs-refresh')) {
    let current = '';
    try {
      current = await readFile(FILE, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    const due = refreshNeed(current);
    console.error(due.needs
      ? `data/traffic.json needs a pull for the ${due.window} window (${due.reason === 'inside-window' ? 'inside the window' : 'catch-up for a missed window'}).`
      : `data/traffic.json already carries the ${due.done} window; nothing to do for the ${due.window} window.`);
    console.log(`needs=${due.needs}`);
    console.log(`window=${due.window}`);
    console.log(`done=${due.done ?? 'missing'}`);
    console.log(`reason=${due.reason}`);
    return 0;
  }

  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) {
    console.error('✗ CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set');
    return 1;
  }
  const check = process.argv.includes('--check');
  const force = process.argv.includes('--force');
  try {
    const result = await refreshTraffic({ token, account, check, force });
    if (result.skipped) {
      console.log(`✓ data/traffic.json and data/traffic-weekly.json already carry the ${result.decision.window} window (${result.decision.done}); no Cloudflare request was made.`);
      return 0;
    }
    const summary = `${summaryOf(result.traffic)}; ${weeklySummaryOf(result.weekly)}`;
    if (result.stale) {
      console.error(`✗ data/traffic.json or data/traffic-weekly.json is stale — Cloudflare now reads: ${summary}`);
      return 1;
    }
    if (result.changed) {
      console.log(`✓ rewrote data/traffic.json and data/traffic-weekly.json for the ${result.decision.window} window: ${summary}`);
    } else {
      console.log(`✓ data/traffic.json and data/traffic-weekly.json are current: ${summary}`);
    }
    const missing = result.traffic.allSites.sitesWithoutData.map((site) => site.name);
    if (missing.length) console.log(`  no data in the window: ${missing.join(', ')}`);
    return 0;
  } catch (error) {
    console.error(`✗ traffic refresh failed: ${error.message}`);
    console.error('  nothing was written — data/traffic.json keeps its last good figures');
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main();
}
