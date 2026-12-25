/* ---------------------------------------------------------------------------
 * GET /api/medium - the "Writing on Medium" list's feed, fetched by this site.
 *
 * What this replaces: the page used to read the feed through
 * api.rss2json.com, a free JSON proxy, because Medium answers a *browser*
 * request to its own feed with a Cloudflare challenge (HTTP 403) and sends no
 * Access-Control-Allow-Origin. Renting that one data path broke the section for
 * every visitor on 15 Oct 2026 - the proxy answered HTTP 500
 * `{"status":"error","message":"Internal error"}` while the feed itself was
 * returning 200 with 10 items, and nothing in the page could do about it.
 *
 * Server-side there is no CORS and no browser challenge, so this Function asks
 * Medium directly, parses the feed with the same `parseFeed()` the page and
 * tools/snapshot-medium-fallback.mjs use, and answers the page on this site's
 * own origin. The page therefore needs no third-party origin in `connect-src`,
 * and no service with no cache behind it stands between a visitor and the list.
 *
 * Cached in the colo cache for CACHE_SECONDS. A Function's own response is not
 * edge-cached by the platform, so the entry is put there explicitly (the same
 * reason RBI's router carries an edge-cache block). Ten minutes is a deliberate
 * middle: Medium's feed only changes when a post publishes, and the old proxy
 * could lag up to 30 minutes behind Medium, so this is both fresher than what it
 * replaced and no load on Medium's feed.
 *
 * Path: `functions/api/medium.js` is file-based routing - the route is exactly
 * `/api/medium`. This directory is compiled by the Pages build from the
 * repository root (not from the staged output), and `functions/` is listed in
 * .assetsignore so the sources are never uploaded as static files.
 *
 * Failure is reported, not hidden: a bad upstream read answers 502 with
 * `no-store`, and the page keeps its baked snapshot and says it is one. A 200
 * with an empty list would read as "no articles", which is a different and
 * false statement. A transient upstream answer (network error, timeout, the
 * browser-challenge 403, a rate limit or a server error) is retried twice with
 * a short backoff before that 502 path answers; a client error such as 404 is
 * not retried.
 *
 * Before answering 502, the last good list is served: every successful read
 * also stores the same items under a second cache entry kept for a week, and a
 * failed read (or a slow one that runs out of its 12 s budget) returns those
 * items with `stale: true`, `fetchedAt`, and `X-Medium-Cache: stale`. That is
 * real data from a real earlier read, never an invented list. On 25 Dec 2026
 * Medium answered every attempt with HTTP 403 for several minutes after a
 * deploy; a live check that only accepts 200 failed both runs until the block
 * lifted. The stale copy keeps the section and the check working through such
 * a window without hiding that the read was stale.
 *
 * The colo cache is per colo and can be empty (a fresh colo, or a request that
 * arrives before the first success there). So after the colo stale entry misses,
 * the Function serves the three articles baked into this deploy from
 * medium-snapshot.js - the same list index.html ships, written by
 * tools/snapshot-medium-fallback.mjs - with `snapshot: true`, `stale: true`,
 * `fetchedAt` set to its `data-taken` date and `X-Medium-Cache: snapshot`.
 * A 502 is answered only if even that module is unusable, which a unit test
 * rules out. On 25 Dec 2026 the post-deploy live check failed on a second push
 * with 403 on a colo that had no cache entry, while a request from another colo
 * answered 200 from its own fresh entry; the baked list removes that dependence
 * on which colo answered.
 * ------------------------------------------------------------------------ */
import feed from '../../medium-feed.js';
import snapshot from '../../medium-snapshot.js';

const { FEED_SOURCE, parseFeed } = feed;

/** How long one colo cache entry is reused, in seconds. */
const CACHE_SECONDS = 600;

/** Give a slow or silent feed 8 seconds per attempt, then use the 502 path. */
const FETCH_TIMEOUT_MS = 8000;

/** Total time the attempts may take, so a slow feed cannot hold the request
    for the full 3 x 8 s plus backoff (the live check waits on this route). */
const FETCH_BUDGET_MS = 12000;

/** How long the last good list is kept for a failed read, in seconds (7 days). */
const STALE_SECONDS = 7 * 24 * 60 * 60;

/** How many times the feed is asked before the endpoint reports a 502. */
const FETCH_ATTEMPTS = 3;

/** Pause before attempt 2 and attempt 3, in milliseconds. */
const RETRY_DELAYS_MS = [300, 900];

/** Upstream statuses worth another try: Medium's browser challenge (403), a
    rate limit (429) and server errors are transient on Medium's side. */
const RETRYABLE_STATUS = new Set([403, 429, 500, 502, 503, 504]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The entry's key. Deliberately not the request URL: the query string is not
    part of what this endpoint answers, so a cache-busting `?t=` from a client
    must not be able to force an upstream fetch. */
const CACHE_KEY = 'https://medium-feed.internal/api/medium';

/** The last good list, kept longer than the fresh entry and read only when a
    read fails. Not the request URL, for the same reason as CACHE_KEY. */
const STALE_CACHE_KEY = 'https://medium-feed.internal/api/medium/stale';

/** What Medium's own feed is asked with. A bare fetch is sometimes answered
    with the challenge page meant for browsers, so the request says what it is. */
const UPSTREAM_HEADERS = {
  'accept': 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.1',
  'user-agent': 'parth-portfolio-wb/1.0 (+https://parth-portfolio-wb.pages.dev/; medium feed reader)',
};

function json(body, status) {
  /* `status` is normally omitted, so the comparison is against `code`, not
     against whatever the caller passed: comparing the argument sent every
     success out as `no-store`, which is also the one Cache-Control value the
     Cache API refuses to store, so the entries below were never written. */
  const code = status || 200;
  return new Response(JSON.stringify(body), {
    status: code,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': code === 200
        ? `public, max-age=${CACHE_SECONDS}`
        : 'no-store',
    },
  });
}

function withNoIndex(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** The long-lived copy of a good list, kept for a failed read. */
function staleResponse(items, fetchedAt) {
  return new Response(JSON.stringify({ items, fetchedAt: fetchedAt || null }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${STALE_SECONDS}`,
    },
  });
}

/** Answer from the last good list. The body says it is stale, so neither the
    page nor a reader mistakes it for a fresh read. */
function staleJson(saved) {
  return new Response(JSON.stringify({ items: saved.items, stale: true, fetchedAt: saved.fetchedAt || null }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      'X-Medium-Cache': 'stale',
      'Cache-Control': 'public, max-age=60',
    },
  });
}

/** The list baked into this deploy, or null if the module has nothing usable. */
function snapshotFallback() {
  if (!snapshot || !Array.isArray(snapshot.items) || !snapshot.items.length) return null;
  const items = snapshot.items
    .filter((p) => p && typeof p.title === 'string' && typeof p.url === 'string')
    .map((p) => ({ title: p.title, link: p.url, pubDate: p.pub || '' }));
  if (!items.length) return null;
  return new Response(JSON.stringify({
    items,
    stale: true,
    snapshot: true,
    fetchedAt: snapshot.taken || null,
  }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      'X-Medium-Cache': 'snapshot',
      'Cache-Control': 'public, max-age=60',
    },
  });
}

/** Prefer the last good list over a 502; answer the 502 only with no fallback. */
async function failureResponse(failure) {
  try {
    const stale = await caches.default.match(STALE_CACHE_KEY);
    if (stale) {
      const saved = await stale.json();
      if (saved && Array.isArray(saved.items) && saved.items.length) {
        console.error(`medium feed failed (${failure}); serving the last good cached list`);
        return staleJson(saved);
      }
    }
  } catch {
    /* an unreadable stale entry is the same as no fallback */
  }
  const baked = snapshotFallback();
  if (baked) {
    console.error(`medium feed failed (${failure}); serving the snapshot baked into this deploy`);
    return baked;
  }
  return json({ error: failure }, 502);
}

export const onRequestGet = async (context) => {
  const { waitUntil } = context;

  const hit = await caches.default.match(CACHE_KEY);
  if (hit) {
    /* Make sure the long-lived stale copy exists even when this fresh entry
       was written by an earlier version of the Function. Without it, the
       first upstream failure after a deploy had nothing to fall back to. */
    if (waitUntil) {
      const copy = hit.clone();
      waitUntil(copy.json().then((data) => {
        if (!data || !Array.isArray(data.items) || !data.items.length) return;
        return caches.default.put(STALE_CACHE_KEY, staleResponse(data.items, null));
      }).catch(() => {}));
    }
    return withNoIndex(hit);
  }

  const startedAt = Date.now();
  let body;
  let failure = null;
  for (let attempt = 0; attempt < FETCH_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      const wait = RETRY_DELAYS_MS[attempt - 1];
      if (FETCH_BUDGET_MS - (Date.now() - startedAt) <= wait) break;
      await sleep(wait);
    }
    const left = FETCH_BUDGET_MS - (Date.now() - startedAt);
    if (left <= 0) break;
    try {
      const res = await fetch(FEED_SOURCE, {
        headers: UPSTREAM_HEADERS,
        redirect: 'follow',
        signal: AbortSignal.timeout(Math.min(FETCH_TIMEOUT_MS, left)),
      });
      if (res.ok) {
        body = await res.text();
        failure = null;
        break;
      }
      console.error(`medium feed answered HTTP ${res.status} (attempt ${attempt + 1}/${FETCH_ATTEMPTS})`);
      failure = `medium feed HTTP ${res.status}`;
      if (!RETRYABLE_STATUS.has(res.status)) break;
    } catch (error) {
      console.error(`medium feed fetch failed (attempt ${attempt + 1}/${FETCH_ATTEMPTS}):`, (error && error.stack) || error);
      failure = 'medium feed unreachable';
    }
  }
  if (failure) return failureResponse(failure);

  const items = parseFeed(body);
  if (!items.length) {
    console.error('medium feed parsed to zero items');
    return failureResponse('medium feed had no items');
  }

  const fresh = json({ items });
  const stale = staleResponse(items, new Date().toISOString());
  if (waitUntil) {
    waitUntil(Promise.all([
      caches.default.put(CACHE_KEY, fresh.clone()),
      caches.default.put(STALE_CACHE_KEY, stale),
    ]).catch(() => {}));
  }
  return fresh;
};
