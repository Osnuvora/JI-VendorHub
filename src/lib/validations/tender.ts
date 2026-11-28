import { z } from "zod";

import { TENDER_STATUSES } from "@/lib/constants";
import { isLocalDate, isLocalDateTime, parseLocalDate, parseLocalDateTime } from "@/lib/datetime";
import { optionalText, text } from "@/lib/validations/common";

const localDateTime = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || isLocalDateTime(v), `${label} is not a valid date and time.`);

const localDate = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || isLocalDate(v), `${label} is not a valid date.`);

/**
 * Tender form. Values are strings so the same schema validates the client
 * form and the Server Action input; conversion to DB types is server-side.
 * Dates are optional for drafts and enforced at publication.
 */
export const tenderFormSchema = z
  .object({
    title: text("Tender title", 160, 5),
    referenceNumber: z
      .string()
      .trim()
      .toUpperCase()
      .min(3, "Reference number is required.")
      .max(40, "Reference number must be at most 40 characters.")
      .regex(/^[A-Z0-9][A-Z0-9/_-]*$/, "Use letters, numbers, dashes or slashes only."),
    description: text("Description", 5000, 10),
    categoryId: z.string().max(64).min(1, "Select a service category."),
    specifications: text("Material / specifications", 5000, 5),
    quantity: z
      .string()
      .trim()
      .min(1, "Quantity is required.")
      .refine(
        (v) => /^\d{1,10}(\.\d{1,2})?$/.test(v) && Number(v) > 0,
        "Enter a positive quantity (up to 2 decimals).",
      ),
    unit: text("Unit", 30),
    deliveryLocation: text("Delivery location", 300, 3),
    requiredDeliveryDate: localDate("Required delivery date"),
    publicationDate: localDateTime("Publication date"),
    bidDeadline: localDateTime("Bid submission deadline"),
    additionalInstructions: optionalText("Additional instructions", 3000),
  })
  .superRefine((v, ctx) => {
    if (isLocalDateTime(v.publicationDate) && isLocalDateTime(v.bidDeadline)) {
      if (parseLocalDateTime(v.bidDeadline) <= parseLocalDateTime(v.publicationDate)) {
        ctx.addIssue({
          code: "custom",
          path: ["bidDeadline"],
          message: "Bid deadline must be after the publication date.",
        });
      }
    }
    if (isLocalDateTime(v.bidDeadline) && isLocalDate(v.requiredDeliveryDate)) {
      if (parseLocalDate(v.requiredDeliveryDate) < parseLocalDate(v.bidDeadline.slice(0, 10))) {
        ctx.addIssue({
          code: "custom",
          path: ["requiredDeliveryDate"],
          message: "Delivery date cannot be before the bid deadline.",
        });
      }
    }
  });
export type TenderFormInput = z.infer<typeof tenderFormSchema>;

export const tenderSubmitIntentSchema = z.enum(["save", "publish"]);
export type TenderSubmitIntent = z.infer<typeof tenderSubmitIntentSchema>;

export const editTenderOptionsSchema = z.object({
  confirmCriticalChange: z.boolean().optional(),
});

export const cancelTenderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please give a short reason (at least 5 characters).")
    .max(500, "Reason must be at most 500 characters."),
});

export const tenderListQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  /** A tender status, or ARCHIVED for the archive tab. */
  status: z.enum([...TENDER_STATUSES, "ARCHIVED"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
