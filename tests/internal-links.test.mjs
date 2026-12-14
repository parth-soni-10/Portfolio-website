import assert from "node:assert/strict";
import { test } from "node:test";

import { checkInternalLinks } from "../tools/check-internal-links.mjs";

test("every internal link and asset on every published page exists", () => {
  const { pages, links, problems } = checkInternalLinks();
  assert.ok(pages.length >= 16, `checked ${pages.length} published pages`);
  assert.ok(links > 400, `checked ${links} internal links`);
  assert.deepEqual(problems, []);
});
