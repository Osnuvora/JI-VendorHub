import "server-only";

import { cache } from "react";

import { db } from "@/lib/db";

/**
 * The database clock, read once per request. The database decides deadlines,
 * so pages use the same clock for "open / closed" state and as the reference
 * time for browser countdowns — an app server or PC clock that is a few
 * minutes off cannot make the UI disagree with what the server enforces.
 */
export const getDbNow = cache(async (): Promise<Date> => {
  try {
    const [{ now }] = await db.$queryRaw<{ now: Date }[]>`SELECT (now() AT TIME ZONE 'UTC') AS now`;
    return now;
  } catch (error) {
    console.error("[clock] falling back to the app server clock", error);
    return new Date();
  }
});
