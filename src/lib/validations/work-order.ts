import { z } from "zod";

import { WORK_ORDER_STATUSES } from "@/lib/constants";
import { isLocalDate } from "@/lib/datetime";
import { optionalText, text } from "@/lib/validations/common";

const requiredDate = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .refine((v) => isLocalDate(v), `${label} is not a valid date.`);

const optionalDate = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || isLocalDate(v), `${label} is not a valid date.`);

const reason = (label: string) => text(label, 500, 5);

/** Admin: issue a work order. Price, specifications and quantity come from the award, never from input. */
export const createWorkOrderSchema = z.object({
  requiredCompletionDate: requiredDate("Required completion date"),
  workInstructions: text("Work instructions", 5000, 10),
  adminNotes: optionalText("Admin notes", 2000),
});
export type CreateWorkOrderInput = z.infer<typeof createWorkOrderSchema>;

export const declineWorkOrderSchema = z.object({ reason: reason("Reason for declining") });

/** Vendor progress report. Strings because it arrives as multipart form data. */
export const progressUpdateSchema = z.object({
  progressPercent: z
    .string()
    .trim()
    .regex(/^\d{1,3}$/, "Progress must be a whole number from 0 to 100.")
    .refine((v) => Number(v) <= 100, "Progress must be a whole number from 0 to 100."),
  description: text("Progress description", 2000, 5),
  estimatedCompletionDate: optionalDate("Estimated completion date"),
});
export type ProgressUpdateInput = z.infer<typeof progressUpdateSchema>;

export const completionSchema = z.object({
  completionDate: requiredDate("Completion date"),
  completionNotes: text("Completion notes", 2000, 5),
});
export type CompletionInput = z.infer<typeof completionSchema>;

export const rejectCompletionSchema = z.object({ reason: reason("Reason") });
export const cancelWorkOrderSchema = z.object({ reason: reason("Reason for cancellation") });

const score = z.number().int().min(1, "Choose a score from 1 to 5.").max(5, "Choose a score from 1 to 5.");
export const vendorRatingSchema = z.object({
  qualityScore: score,
  timelinessScore: score,
  communicationScore: score,
  comment: optionalText("Comment", 1000),
});
export type VendorRatingInput = z.infer<typeof vendorRatingSchema>;

export const workOrderListQuerySchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(WORK_ORDER_STATUSES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
