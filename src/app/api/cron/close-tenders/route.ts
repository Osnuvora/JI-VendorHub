import { timingSafeEqual } from "node:crypto";

import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { jsonError } from "@/server/http";
import { closeDueTenders } from "@/server/tenders/closure-core";

/**
 * Scheduled closure endpoint: closes every published tender whose deadline
 * has passed. Idempotent — safe to call every minute.
 *
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://host/BidSystemJI/api/cron/close-tenders
 *
 * Disabled (404) unless CRON_SECRET is configured. Tenders are also closed
 * lazily on every tender page view and bid submission, so the schedule is a
 * guarantee of timely notifications rather than a correctness requirement.
 */
function authorised(request: Request): boolean {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: Request) {
  if (!serverEnv.CRON_SECRET) return jsonError(404, "Not found.");
  if (!authorised(request)) return jsonError(401, "Unauthorised.");
  const result = await closeDueTenders(db);
  return Response.json(
    { ok: true, closed: result.closed.map((t) => t.referenceNumber) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const POST = handle;
export const GET = handle;
