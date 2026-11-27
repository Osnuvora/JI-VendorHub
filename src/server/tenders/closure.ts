import "server-only";

import { cache } from "react";

import { db } from "@/lib/db";
import { closeDueTenders } from "@/server/tenders/closure-core";

/**
 * Lazily close tenders whose deadline has passed. Runs at most once per
 * request; called by every page that shows tender state. Failures are
 * logged, never shown — every bidding rule re-checks the deadline anyway.
 */
export const ensureDueTendersClosed = cache(async (): Promise<void> => {
  try {
    await closeDueTenders(db);
  } catch (error) {
    console.error("[closure] failed to close due tenders", error);
  }
});
