import { z } from "zod";

import { isValidMoney, MAX_BID_AMOUNT_LABEL, normalizeMoneyInput } from "@/lib/money";
import { idField, optionalText, text } from "@/lib/validations/common";

const dayCount = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .regex(/^\d{1,3}$/, `${label} must be a whole number of days.`)
    .refine((v) => Number(v) >= 1 && Number(v) <= 365, `${label} must be between 1 and 365 days.`);

/**
 * Bid form. Values are strings so the same schema validates the client form
 * and the Server Action input; conversion to Decimal/Int happens server-side.
 * Tender specifications, deadlines and timestamps are never accepted from
 * the client.
 */
export const bidFormSchema = z.object({
  totalPrice: z
    .string()
    .trim()
    .transform(normalizeMoneyInput)
    .pipe(
      z
        .string()
        .min(1, "Total quoted price is required.")
        .refine(isValidMoney, `Enter a positive amount in PKR (max ${MAX_BID_AMOUNT_LABEL}, up to 2 decimals).`),
    ),
  materialDescription: text("Material / quality description", 3000, 10),
  brandSpecification: optionalText("Brand / material specification", 200),
  deliveryDays: dayCount("Delivery duration"),
  priceValidityDays: dayCount("Price validity"),
  notes: optionalText("Additional notes", 2000),
});
export type BidFormInput = z.input<typeof bidFormSchema>;
export type BidFormValues = z.output<typeof bidFormSchema>;

const score = z.number().int().min(1, "Choose a score from 1 to 5.").max(5, "Choose a score from 1 to 5.");

export const bidEvaluationSchema = z.object({
  priceScore: score,
  qualityScore: score,
  deliveryScore: score,
  performanceScore: score.nullable(),
  notes: optionalText("Evaluation notes", 2000),
});
export type BidEvaluationInput = z.infer<typeof bidEvaluationSchema>;

export const awardTenderSchema = z.object({
  bidId: idField,
  note: text("Award note", 1000, 5),
});
export type AwardTenderInput = z.infer<typeof awardTenderSchema>;

export const inviteVendorsSchema = z.object({
  vendorIds: z
    .array(idField)
    .min(1, "Select at least one vendor.")
    .max(200, "Invite at most 200 vendors at a time."),
});

export const comparisonSortSchema = z.object({
  sort: z.enum(["price", "delivery", "validity", "score"]).optional().catch(undefined),
  dir: z.enum(["asc", "desc"]).optional().catch(undefined),
});
export type ComparisonSort = z.infer<typeof comparisonSortSchema>;
