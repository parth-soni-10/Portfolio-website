/* ---------------------------------------------------------------------------
 * GET /api/traffic - weekly Cloudflare Web Analytics traffic, fetched and
 * cached by this site.
 *
 * The home page's weekly charts used to have no live source of their own: the
 * only traffic read was the daily snapshot that tools/refresh-traffic.mjs
 * writes with a GitHub Actions secret. This Function owns the weekly read:
 * it asks Cloudflare's account-level GraphQL Analytics API for the RUM page
 * loads (`rumPageloadEventsAdaptiveGroups`, grouped by day and site tag),
 * sums them into Monday-to-Sunday UTC weeks and answers the page on this
 * site's own origin. The API token and account id are Pages secrets
 * (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) read from `context.env`;
 * they never reach the browser, a log line or a committed file.
 *
 * The site tags are read from the RUM site list on every cold read - none is
 * typed here. A list without the Irish Visa Tracker, a row outside the
 * window, an unknown site tag or a negative number fails the whole read, so a
 * partial answer can never be passed off as the real one. Missing credentials
 * answer 503 and an upstream failure answers 502; both are no-store and the
 * page shows an honest error state instead of invented numbers.
 *
 * Eight weeks are shown (the current week plus seven full weeks). One more
 * week is fetched so the first charted week also has a previous week to
 * compare against. The current week is marked `partial` with the number of
 * days received so far.
 *
 * Cached in the colo cache for CACHE_SECONDS. A Function's own response is not
 * edge-cached by the platform, so the entry is put there explicitly, the same
 * pattern as functions/api/medium.js and functions/api/contributions.js.
 * ------------------------------------------------------------------------ */
const API = 'https://api.cloudflare.com/client/v4';
const GRAPHQL = `${API}/graphql`;
const UA = { 'user-agent': 'parth-portfolio-wb/1.0 (+weekly traffic function)' };

/** How long one colo cache entry is reused, in seconds. */
export const CACHE_SECONDS = 1800;

/** Give a slow or silent upstream 8 seconds, then use the 502 path. */
export const FETCH_TIMEOUT_MS = 8000;

/** How many Monday-to-Sunday weeks the charts show, including this week. */
export const WEEKS_SHOWN = 8;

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

const CACHE_KEY = 'https://weekly-traffic.internal/api/traffic';

const isoDay = (date) => date.toISOString().slice(0, 10);
const DAY_MS = 86400000;

export function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`not an ISO date: ${value}`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || isoDay(date) !== value) {
    throw new Error(`not a real date: ${value}`);
  }
  return date;
}

export function addDays(value, days) {
  const date = isoDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
}

/** The Monday of the Monday-to-Sunday UTC week that contains `value`. */
export function mondayOf(value) {
  const date = isoDate(value);
  const back = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - back);
  return isoDay(date);
}

/**
 * The days to fetch: one full week before the first charted week, through
 * today. `firstMonday` is the first charted week, `previousMonday` the week
 * before it, `currentMonday` the week that contains today.
 */
export function weekWindow(today) {
  const currentMonday = mondayOf(today);
  const firstMonday = addDays(currentMonday, -7 * (WEEKS_SHOWN - 1));
  const previousMonday = addDays(firstMonday, -7);
  return { from: previousMonday, to: today, firstMonday, previousMonday, currentMonday };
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

function totals(weeks) {
  return weeks.reduce(
    (sum, week) => ({ pageViews: sum.pageViews + week.pageViews, visits: sum.visits + week.visits }),
    { pageViews: 0, visits: 0 },
  );
}

/**
 * Shape the daily RUM rows into the weekly answer the page reads. Pure: the
 * same inputs always make the same object. A day with no row is a real zero;
 * a site with no rows at all is named in `sitesWithoutData` instead of being
 * given a made-up figure.
 */
export function buildWeeklyTraffic({ today, sites, rows, updatedAt }) {
  const { from, to, firstMonday, previousMonday, currentMonday } = weekWindow(today);
  const updatedOn = isoDate(today) && today;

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

  const weekStarts = Array.from({ length: WEEKS_SHOWN }, (_, i) => addDays(firstMonday, 7 * i));
  const zero = () => ({ pageViews: 0, visits: 0 });
  const allByWeek = new Map([previousMonday, ...weekStarts].map((start) => [start, zero()]));
  const ivByWeek = new Map([previousMonday, ...weekStarts].map((start) => [start, zero()]));
  const bySite = new Map(list.map((site) => [site.siteTag, { ...site, pageViews: 0, visits: 0, hasData: false }]));

  if (!Array.isArray(rows)) throw new Error('the GraphQL answer carried no rows');
  for (const row of rows) {
    const date = row?.dimensions?.date;
    const tag = row?.dimensions?.siteTag;
    if (isoDate(date) && (date < from || date > to)) {
      throw new Error(`the GraphQL answer carried a row outside the window: ${date}`);
    }
    const site = bySite.get(tag);
    if (!site) throw new Error(`the GraphQL answer carried an unknown site tag: ${tag}`);
    const pageViews = amount(row.count, `page views for ${site.name} on ${date}`);
    const visits = amount(row.sum?.visits, `visits for ${site.name} on ${date}`);
    const weekStart = mondayOf(date);
    const allWeek = allByWeek.get(weekStart);
    if (!allWeek) throw new Error(`the GraphQL answer carried a row outside the window: ${date}`);

    allWeek.pageViews += pageViews;
    allWeek.visits += visits;
    site.pageViews += pageViews;
    site.visits += visits;
    site.hasData = true;
    if (tag === irish.siteTag) {
      const ivWeek = ivByWeek.get(weekStart);
      ivWeek.pageViews += pageViews;
      ivWeek.visits += visits;
    }
  }

  const weeksOf = (byWeek) => weekStarts.map((weekStart) => {
    const weekEnd = addDays(weekStart, 6);
    const partial = weekEnd > to;
    const at = isoDate(weekStart);
    const end = isoDate(to);
    const totalsForWeek = byWeek.get(weekStart);
    return {
      weekStart,
      weekEnd,
      partial,
      daysElapsed: partial ? Math.round((end - at) / DAY_MS) + 1 : 7,
      pageViews: totalsForWeek.pageViews,
      visits: totalsForWeek.visits,
    };
  });

  const allWeeks = weeksOf(allByWeek);
  const ivWeeks = weeksOf(ivByWeek);
  const previousOf = (byWeek) => {
    const start = byWeek.get(previousMonday);
    return {
      weekStart: previousMonday,
      weekEnd: addDays(previousMonday, 6),
      pageViews: start.pageViews,
      visits: start.visits,
    };
  };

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
    updatedOn,
    updatedAt: updatedAt || `${today}T00:00:00.000Z`,
    from,
    to,
    currentWeekStart: currentMonday,
    weeksShown: WEEKS_SHOWN,
    allSites: {
      name: 'All sites',
      weeks: allWeeks,
      previous: previousOf(allByWeek),
      totals: totals(allWeeks),
      hasData: allWeeks.some((week) => week.pageViews > 0 || week.visits > 0),
      sitesWithData: siteList.length - without.length,
      sitesWithoutData: without,
    },
    irishVisa: {
      name: 'Irish Visa Tracker',
      host: irish.host,
      weeks: ivWeeks,
      previous: previousOf(ivByWeek),
      totals: totals(ivWeeks),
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

/** Read the RUM site list and the daily page views, then sum them by week. */
export async function fetchWeeklyTraffic({ token, account, fetchImpl = fetch, now = new Date() }) {
  if (!token) throw new Error('CLOUDFLARE_API_TOKEN is not set');
  if (!/^[a-f0-9]{32}$/.test(account || '')) throw new Error('CLOUDFLARE_ACCOUNT_ID is not set or is not an account id');

  const today = isoDay(now);
  const { from, to } = weekWindow(today);
  const auth = { Authorization: `Bearer ${token}`, ...UA };

  let listResponse;
  try {
    listResponse = await fetchImpl(`${API}/accounts/${account}/rum/site_info/list`, {
      headers: auth,
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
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
  // read into the answer, a log line or an error message.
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
        variables: { accountTag: account, from, to, siteTags: tags },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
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

  return buildWeeklyTraffic({ today, sites, rows, updatedAt: now.toISOString() });
}

function json(body, status) {
  const code = status || 200;
  return new Response(JSON.stringify(body), {
    status: code,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': code === 200 ? `public, max-age=${CACHE_SECONDS}` : 'no-store',
    },
  });
}

function withNoIndex(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export const onRequestGet = async (context) => {
  const { waitUntil, env } = context;

  const hit = await caches.default.match(CACHE_KEY);
  if (hit) return withNoIndex(hit);

  const token = env && env.CLOUDFLARE_API_TOKEN;
  const account = env && env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !/^[a-f0-9]{32}$/.test(account || '')) {
    console.error('weekly traffic: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set as Pages variables');
    return json({ error: 'traffic is not configured' }, 503);
  }

  let data;
  try {
    data = await fetchWeeklyTraffic({ token: String(token), account: String(account), now: new Date() });
  } catch (error) {
    console.error('weekly traffic fetch failed:', (error && error.message) || error);
    return json({ error: 'traffic unavailable' }, 502);
  }

  const response = json(data);
  if (waitUntil) waitUntil(caches.default.put(CACHE_KEY, response.clone()).catch(() => {}));
  return response;
};
