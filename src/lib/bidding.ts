import type { TenderStatusValue } from "@/lib/constants";

/**
 * Client-safe bidding rules shared by server code and UI. The server always
 * re-checks deadlines against the database clock; these helpers only
 * describe state for display.
 */

/** A PUBLISHED tender whose deadline has passed is effectively CLOSED. */
export function effectiveTenderStatus(
  status: TenderStatusValue,
  bidDeadline: Date | null,
  now: Date = new Date(),
): TenderStatusValue {
  if (status === "PUBLISHED" && bidDeadline && bidDeadline <= now) return "CLOSED";
  return status;
}

export function isBiddingOpen(status: TenderStatusValue, bidDeadline: Date | null, now: Date = new Date()): boolean {
  return status === "PUBLISHED" && bidDeadline !== null && bidDeadline > now;
}

/** Bids are unsealed for admins once bidding has closed. */
export function areBidsUnsealed(status: TenderStatusValue, closedAt: Date | null): boolean {
  return status === "CLOSED" || status === "AWARDED" || (status === "CANCELLED" && closedAt !== null);
}

/** Vendor-facing bid state (one value per visible tender). */
export const VENDOR_BID_STATES = [
  "BID_NOT_SUBMITTED",
  "BID_SUBMITTED",
  "BID_UPDATED",
  "DEADLINE_PASSED",
  "TENDER_CANCELLED",
  "AWARDED",
  "NOT_SELECTED",
] as const;
export type VendorBidState = (typeof VENDOR_BID_STATES)[number];
export type VendorOutcome = "AWARDED" | "NOT_SELECTED" | null;

/** Days a published tender is flagged "New" for vendors. */
export const NEW_TENDER_DAYS = 3;

/** True when the tender went live within the last NEW_TENDER_DAYS. */
export function isNewlyPublished(publishedAt: Date | null, now: Date = new Date()): boolean {
  if (!publishedAt) return false;
  const age = now.getTime() - publishedAt.getTime();
  return age >= 0 && age < NEW_TENDER_DAYS * 24 * 3600 * 1000;
}

export function vendorBidState(input: {
  tenderStatus: TenderStatusValue;
  versionCount: number;
  outcome: VendorOutcome;
}): VendorBidState {
  if (input.tenderStatus === "CANCELLED") return "TENDER_CANCELLED";
  if (input.outcome) return input.outcome;
  if (input.tenderStatus === "CLOSED" || input.tenderStatus === "AWARDED") {
    if (input.versionCount === 0) return "DEADLINE_PASSED";
    return input.versionCount > 1 ? "BID_UPDATED" : "BID_SUBMITTED";
  }
  if (input.versionCount > 1) return "BID_UPDATED";
  if (input.versionCount === 1) return "BID_SUBMITTED";
  return "BID_NOT_SUBMITTED";
}

export const EVALUATION_CRITERIA = [
  { key: "priceScore", label: "Price", hint: "Competitiveness of the quoted price", required: true },
  { key: "qualityScore", label: "Material / quality", hint: "Quality of the offered material and workmanship", required: true },
  { key: "deliveryScore", label: "Delivery commitment", hint: "Delivery duration and reliability", required: true },
  { key: "performanceScore", label: "Previous performance", hint: "Optional — past work with JI District Central", required: false },
] as const;
export type EvaluationCriterionKey = (typeof EVALUATION_CRITERIA)[number]["key"];

export const SCORE_SCALE = [
  { value: 1, label: "Poor" },
  { value: 2, label: "Fair" },
  { value: 3, label: "Good" },
  { value: 4, label: "Very good" },
  { value: 5, label: "Excellent" },
] as const;

/** Average of the given scores, to one decimal place (display only, not money). */
export function averageScore(scores: (number | null)[]): string | null {
  const values = scores.filter((s): s is number => s !== null);
  if (values.length === 0) return null;
  const total = values.reduce((a, b) => a + b, 0);
  return (Math.round((total / values.length) * 10) / 10).toFixed(1);
}

export function pluralDays(n: number): string {
  return `${n} day${n === 1 ? "" : "s"}`;
}
