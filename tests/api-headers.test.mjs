import assert from "node:assert/strict";
import { test } from "node:test";

import { onRequestGet as contributions } from "../functions/api/contributions.js";
import { onRequestGet as medium } from "../functions/api/medium.js";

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

for (const [name, handler] of [["contributions", contributions], ["medium", medium]]) {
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

test("both Functions give a slow upstream an 8 second abort signal and answer no-store 502", async () => {
  for (const [name, handler] of [["contributions", contributions], ["medium", medium]]) {
    await withUpstream(
      {
        fetchImpl: async (_url, options) => {
          assert.ok(options.signal instanceof AbortSignal, `${name} passes an AbortSignal to fetch`);
          throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        },
      },
      async (state) => {
        const response = await handler({ waitUntil() {} });
        assert.equal(response.status, 502, `${name}: timeout is a 502`);
        assert.equal(response.headers.get("cache-control"), "no-store", `${name}: no-store on timeout`);
        assert.equal(response.headers.get("x-robots-tag"), "noindex", `${name}: noindex on timeout`);
        assert.equal(state.putCalls, 0, `${name}: failed fetch is never cached`);
      },
    );
  }
});
