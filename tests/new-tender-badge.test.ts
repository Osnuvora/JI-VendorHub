import assert from "node:assert/strict";
import { test } from "node:test";

import { isNewlyPublished, NEW_TENDER_DAYS } from "../src/lib/bidding";

const now = new Date("2026-11-28T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3600 * 1000);

test("isNewlyPublished flags tenders published within the window", () => {
  assert.equal(isNewlyPublished(daysAgo(0.1), now), true);
  assert.equal(isNewlyPublished(daysAgo(NEW_TENDER_DAYS - 0.01), now), true);
  assert.equal(isNewlyPublished(daysAgo(NEW_TENDER_DAYS), now), false);
  assert.equal(isNewlyPublished(daysAgo(10), now), false);
  assert.equal(isNewlyPublished(null, now), false);
  // A future timestamp (clock skew) is not "new".
  assert.equal(isNewlyPublished(daysAgo(-1), now), false);
});
