import assert from "node:assert/strict";
import { test } from "node:test";

import { onRequestGet as contributions } from "../functions/api/contributions.js";
import { onRequestGet as medium } from "../functions/api/medium.js";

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
