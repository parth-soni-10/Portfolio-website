#!/usr/bin/env node
/**
 * Refresh the daily traffic file the home page charts read.
 *
 *   node tools/refresh-traffic.mjs [--check]
 *
 * Reads Cloudflare Web Analytics through the account-level GraphQL Analytics
 * API: the RUM page-load dataset (`rumPageloadEventsAdaptiveGroups`) grouped
 * by day and site tag, for the last seven full UTC days plus today. The site
 * tags come from the RUM site list endpoint on every run - none is typed here.
 * The home page only reads `data/traffic.json`; the API token and account id
 * are read from the environment, so they never reach the browser or a
 * committed file.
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
        limit: 500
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

export function todayIso(now = new Date()) {
  return isoDay(now);
}

/**
 * Whether the committed file still needs today's (UTC) refresh. The file
 * records the UTC date it was built for in `updatedOn`, so this is the same
 * clock the fetch uses. A missing or malformed file needs a refresh; a file
 * whose `updatedOn` is today does not. Pure: the workflow and the tests call
 * the same decision.
 */
export function needsRefreshToday(currentText, today = todayIso()) {
  if (typeof currentText !== 'string' || !currentText.trim()) {
    return { needs: true, updatedOn: null, today };
  }
  let updatedOn = null;
  try {
    updatedOn = JSON.parse(currentText)?.updatedOn;
  } catch {
    updatedOn = null;
  }
  if (typeof updatedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(updatedOn)) {
    return { needs: true, updatedOn: null, today };
  }
  return { needs: updatedOn !== today, updatedOn, today };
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
 * always make the same object. Every missing day is a real zero (Cloudflare
 * returned no row for it), and a site with no rows at all is named in
 * `sitesWithoutData` instead of being given a made-up figure.
 */
export function buildTraffic({ today, sites, rows }) {
  const days = windowDays(today);
  const dayKeys = new Set(days);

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

  const byDay = new Map(days.map((date) => [date, { date, pageViews: 0, visits: 0 }]));
  const ivByDay = new Map(days.map((date) => [date, { date, pageViews: 0, visits: 0 }]));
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
    site.pageViews += pageViews;
    site.visits += visits;
    site.hasData = true;
    if (tag === irish.siteTag) {
      const iv = ivByDay.get(date);
      iv.pageViews += pageViews;
      iv.visits += visits;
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
        variables: { accountTag: account, from: days[0], to: days[days.length - 1], siteTags: tags },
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

  return buildTraffic({ today, sites, rows });
}

/**
 * Fetch, compare with the committed file and (unless `--check`) write it.
 * Nothing is written on a failed read, and an unchanged read writes nothing.
 */
export async function refreshTraffic({
  token,
  account,
  fetchImpl = fetch,
  now = new Date(),
  check = false,
  file = FILE,
  read = (target) => readFile(target, 'utf8'),
  write = (target, text) => writeFile(target, text),
} = {}) {
  const traffic = await fetchTraffic({ token, account, fetchImpl, now });
  const next = JSON.stringify(traffic, null, 2) + '\n';
  let current = null;
  try {
    current = await read(file);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  if (current === next) return { changed: false, stale: false, traffic };
  if (check) return { changed: false, stale: true, traffic };
  await write(file, next);
  return { changed: true, stale: false, traffic };
}

function summaryOf(traffic) {
  const all = traffic.allSites.totals;
  const iv = traffic.irishVisa.totals;
  return `${num(all.pageViews)} page views and ${num(all.visits)} visits across ${traffic.sites.length} sites, ` +
    `Irish Visa Tracker ${num(iv.pageViews)} page views and ${num(iv.visits)} visits, ${traffic.from} to ${traffic.to}`;
}

async function main() {
  // The scheduled job runs every 30 minutes and asks first whether the file
  // already carries today's UTC date. This needs no credentials and no fetch.
  if (process.argv.includes('--needs-refresh')) {
    let current = '';
    try {
      current = await readFile(FILE, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    const due = needsRefreshToday(current);
    console.error(due.needs
      ? `data/traffic.json needs today's refresh: updatedOn is ${due.updatedOn ?? 'missing'}, today (UTC) is ${due.today}.`
      : `data/traffic.json already carries today's refresh date: updatedOn is ${due.updatedOn} (UTC).`);
    console.log(`needs=${due.needs}`);
    console.log(`updated_on=${due.updatedOn ?? 'missing'}`);
    console.log(`today=${due.today}`);
    return 0;
  }

  const token = process.env.CLOUDFLARE_API_TOKEN;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !account) {
    console.error('✗ CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set');
    return 1;
  }
  const check = process.argv.includes('--check');
  try {
    const result = await refreshTraffic({ token, account, check });
    const summary = summaryOf(result.traffic);
    if (result.stale) {
      console.error(`✗ data/traffic.json is stale — Cloudflare now reads: ${summary}`);
      return 1;
    }
    if (result.changed) {
      console.log(`✓ rewrote data/traffic.json: ${summary}`);
    } else {
      console.log(`✓ data/traffic.json is current: ${summary}`);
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
