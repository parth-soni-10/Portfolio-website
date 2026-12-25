import assert from "node:assert/strict";
import { test } from "node:test";

import { onRequestGet as contributions } from "../functions/api/contributions.js";
import { onRequestGet as medium } from "../functions/api/medium.js";
import { onRequestGet as traffic } from "../functions/api/traffic.js";

async function withUpstream({ fetchImpl, match = async () => null }, fn) {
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
  try {
    return await fn({ get putCalls() { return putCalls; } });
  } finally {
    if (previousFetch) Object.defineProperty(globalThis, "fetch", previousFetch);
    else delete globalThis.fetch;
    if (previousCaches) Object.defineProperty(globalThis, "caches", previousCaches);
    else delete globalThis.caches;
  }
}

for (const [name, handler] of [["contributions", contributions], ["medium", medium], ["traffic", traffic]]) {
  test(`${name} reapplies noindex to an entry cached before the header contract`, async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "caches");
    const cached = new Response('{"cached":true}', {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=43200" },
    });
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      value: { default: { match: async () => cached.clone() } },
    });
    try {
      const response = await handler({ waitUntil() {} });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-robots-tag"), "noindex");
      assert.equal(response.headers.get("cache-control"), "public, max-age=43200");
      assert.deepEqual(await response.json(), { cached: true });
    } finally {
      if (previous) Object.defineProperty(globalThis, "caches", previous);
      else delete globalThis.caches;
    }
  });
}

test("contributions rejects malformed or empty calendar data with a no-store 502 and caches nothing", async () => {
  for (const body of [
    "not json",
    JSON.stringify({ contributions: [] }),
    JSON.stringify({ contributions: [{ date: "not-a-date", count: 1 }] }),
    JSON.stringify({ contributions: [{ date: "2026-01-01", count: "many" }] }),
  ]) {
    await withUpstream(
      { fetchImpl: async () => new Response(body, { status: 200, headers: { "Content-Type": "application/json" } }) },
      async (state) => {
        const response = await contributions({ waitUntil() {} });
        assert.equal(response.status, 502, `bad body: ${body}`);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.equal(response.headers.get("x-robots-tag"), "noindex");
        assert.deepEqual(await response.json(), { error: "contributions returned bad data" });
        assert.equal(state.putCalls, 0, "bad data is never cached");
      },
    );
  }
});

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
<item><title>First post</title><link>https://medium.com/@soni.soni.parth/first-post</link><pubDate>Tue, 14 Oct 2026 19:09:22 GMT</pubDate></item>
</channel></rss>`;

test("medium retries a transient upstream failure and answers 200 when a later attempt succeeds", async () => {
  for (const first of [
    new Response("busy", { status: 503 }),
    new Response("challenged", { status: 403 }),
    new Response("slow down", { status: 429 }),
    new Error("connection reset"),
  ]) {
    let calls = 0;
    await withUpstream(
      {
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) {
            if (first instanceof Error) throw first;
            return first;
          }
          return new Response(FEED_XML, { status: 200, headers: { "Content-Type": "application/rss+xml" } });
        },
      },
      async (state) => {
        const response = await medium({ waitUntil() {} });
        assert.equal(calls, 2, `one retry after ${first instanceof Error ? first.message : first.status}`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "public, max-age=600");
        const data = await response.json();
        assert.equal(data.items.length, 1);
        assert.equal(data.items[0].title, "First post");
        assert.equal(state.putCalls, 2, "a recovered answer is cached fresh and kept as the stale fallback");
      },
    );
  }
});

test("medium stops retrying a non-transient upstream error and serves the baked snapshot", async () => {
  let calls = 0;
  await withUpstream(
    {
      fetchImpl: async () => {
        calls += 1;
        return new Response("gone", { status: 404 });
      },
    },
    async (state) => {
      const response = await medium({ waitUntil() {} });
      assert.equal(calls, 1, "a 404 is asked once");
      assert.equal(response.status, 200, "a failure falls back to the list baked into the deploy, not a 502");
      assert.equal(response.headers.get("x-medium-cache"), "snapshot");
      assert.equal(response.headers.get("cache-control"), "public, max-age=60");
      const data = await response.json();
      assert.equal(data.stale, true);
      assert.equal(data.snapshot, true);
      assert.ok(data.items.length >= 1);
      assert.equal(state.putCalls, 0, "a failed fetch is never cached");
    },
  );
});

test("medium serves the last good list, marked stale, when every upstream attempt fails", async () => {
  const saved = {
    items: [{ title: "Saved post", link: "https://medium.com/@soni.soni.parth/saved", pubDate: "2026-12-20 10:00:00" }],
    fetchedAt: "2026-12-20T10:00:00.000Z",
  };
  const keys = [];
  await withUpstream(
    {
      fetchImpl: async () => new Response("challenged", { status: 403 }),
      match: async (key) => {
        keys.push(String(key));
        if (String(key).endsWith("/stale")) {
          return new Response(JSON.stringify(saved), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=604800" } });
        }
        return null;
      },
    },
    async (state) => {
      const response = await medium({ waitUntil() {} });
      assert.equal(response.status, 200, "a failed read falls back to the last good list instead of a 502");
      assert.equal(response.headers.get("x-medium-cache"), "stale");
      assert.equal(response.headers.get("x-robots-tag"), "noindex");
      assert.equal(response.headers.get("cache-control"), "public, max-age=60");
      const data = await response.json();
      assert.equal(data.stale, true);
      assert.equal(data.fetchedAt, saved.fetchedAt);
      assert.deepEqual(data.items, saved.items);
      assert.ok(keys.includes("https://medium-feed.internal/api/medium/stale"), "the stale entry is looked up after the fresh entry misses");
      assert.equal(state.putCalls, 0, "the fallback is not written back as a fresh entry");
    },
  );
});

test("medium copies a fresh cache hit into the long-lived stale entry, even one written before this version", async () => {
  const items = [{ title: "Cached post", link: "https://medium.com/@soni.soni.parth/cached", pubDate: "2026-12-20 10:00:00" }];
  const puts = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        match: async (key) => {
          if (String(key).endsWith("/stale")) return null;
          return new Response(JSON.stringify({ items }), {
            status: 200,
            headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" },
          });
        },
        put: async (key, response) => { puts.push({ key: String(key), response }); },
      },
    },
  });
  try {
    const pending = [];
    const response = await medium({ waitUntil: (promise) => pending.push(promise) });
    await Promise.all(pending);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=600", "the fresh hit is still answered with its own headers");
    assert.equal(puts.length, 1, "one stale entry is written");
    assert.ok(puts[0].key.endsWith("/stale"));
    assert.match(puts[0].response.headers.get("cache-control"), /max-age=604800/);
    const saved = await puts[0].response.json();
    assert.deepEqual(saved.items, items);
    assert.equal(saved.fetchedAt, null, "the age of a migrated entry is unknown, so none is invented");
  } finally {
    if (previous) Object.defineProperty(globalThis, "caches", previous);
    else delete globalThis.caches;
  }
});

test("medium serves the baked snapshot when every attempt fails and the colo has no stale entry", async () => {
  let calls = 0;
  await withUpstream(
    {
      fetchImpl: async () => { calls += 1; return new Response("challenged", { status: 403 }); },
    },
    async (state) => {
      const response = await medium({ waitUntil() {} });
      assert.equal(calls, 3, "all three attempts are made when the upstream stays challenged");
      assert.equal(response.status, 200, "an empty colo cache no longer turns a blocked upstream into a 502");
      assert.equal(response.headers.get("x-medium-cache"), "snapshot");
      assert.equal(response.headers.get("x-robots-tag"), "noindex");
      assert.equal(response.headers.get("cache-control"), "public, max-age=60");
      const data = await response.json();
      assert.equal(data.stale, true);
      assert.equal(data.snapshot, true);
      assert.match(data.fetchedAt, /^\d{4}-\d{2}-\d{2}$/, "the snapshot date is the real data-taken date");
      assert.equal(data.items.length, 3);
      for (const it of data.items) {
        assert.ok(it.title && it.link.startsWith("https://medium.com/@soni.soni.parth/"));
        assert.match(it.pubDate, /^\d{4}-\d{2}-\d{2} /);
      }
      assert.equal(state.putCalls, 0, "the fallback is not written back as a fresh entry");
    },
  );
});

test("each API Function gives a slow upstream an 8 second abort signal and answers with its documented fallback", async () => {
  for (const [name, handler] of [["contributions", contributions], ["medium", medium], ["traffic", traffic]]) {
    await withUpstream(
      {
        fetchImpl: async (_url, options) => {
          assert.ok(options.signal instanceof AbortSignal, `${name} passes an AbortSignal to fetch`);
          throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        },
      },
      async (state) => {
        const response = await handler({
          waitUntil() {},
          env: { CLOUDFLARE_API_TOKEN: "test-token", CLOUDFLARE_ACCOUNT_ID: "a".repeat(32) },
        });
        if (name === "medium") {
          assert.equal(response.status, 200, "medium: a timeout falls back to the baked snapshot");
          assert.equal(response.headers.get("x-medium-cache"), "snapshot");
          assert.equal(response.headers.get("cache-control"), "public, max-age=60");
          assert.equal(response.headers.get("x-robots-tag"), "noindex");
        } else {
          assert.equal(response.status, 502, `${name}: timeout is a 502`);
          assert.equal(response.headers.get("cache-control"), "no-store", `${name}: no-store on timeout`);
          assert.equal(response.headers.get("x-robots-tag"), "noindex", `${name}: noindex on timeout`);
        }
        assert.equal(state.putCalls, 0, `${name}: failed fetch is never cached`);
      },
    );
  }
});
