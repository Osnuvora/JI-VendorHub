"use server";

import { refresh } from "next/cache";

import { assertVendor } from "@/lib/auth/dal";
import { formatDateTime } from "@/lib/datetime";
import { bidFormSchema, type BidFormInput } from "@/lib/validations/bid";
import { idField } from "@/lib/validations/common";
import { ActionError, parseInput, runAction } from "@/server/action-utils";
import { DEADLINE_PASSED_MESSAGE, submitBid } from "@/server/bids/submission";
import { ensureDueTendersClosed } from "@/server/tenders/closure";
import type { ActionResult } from "@/types";

/**
 * Submit or revise the caller's own bid. Accepts only the bid fields; the
 * vendor identity, tender rules, deadline and timestamps are all derived on
 * the server.
 */
export async function submitBidAction(tenderId: string, input: BidFormInput): Promise<ActionResult> {
  return runAction(async () => {
    const vendor = await assertVendor();
    const id = parseInput(idField, tenderId);
    const values = parseInput(bidFormSchema, input);

    try {
      const result = await submitBid({ userId: vendor.id, vendorProfileId: vendor.vendorProfileId }, id, values);
      refresh();
      return {
        ok: true,
        message: result.revised
          ? `Bid updated — version ${result.versionNumber} received at ${formatDateTime(result.submittedAt)} PKT.`
          : `Bid submitted — received at ${formatDateTime(result.submittedAt)} PKT.`,
      };
    } catch (error) {
      if (error instanceof ActionError && error.message === DEADLINE_PASSED_MESSAGE) {
        await ensureDueTendersClosed();
      }
      throw error;
    }
  });
}
