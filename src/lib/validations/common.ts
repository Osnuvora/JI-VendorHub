import { z } from "zod";

/** Required, trimmed text with length limits. */
export const text = (label: string, max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, min <= 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

/** Optional trimmed text; "" means empty. */
export const optionalText = (label: string, max: number) =>
  z.string().trim().max(max, `${label} must be at most ${max} characters.`);

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .max(254, "Email is too long.")
  .pipe(z.email("Enter a valid email address."));

export const phoneField = z
  .string()
  .trim()
  .min(1, "Phone number is required.")
  .regex(/^\+?[0-9][0-9\s()-]{6,19}$/, "Enter a valid phone number, e.g. 0300 1234567.");

export const ntnField = z
  .string()
  .trim()
  .max(20, "NTN must be at most 20 characters.")
  .refine((v) => v === "" || /^[0-9A-Za-z-]{5,20}$/.test(v), "Enter a valid NTN, e.g. 1234567-8.");

export const newPasswordField = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(128, "Password must be at most 128 characters.")
  .refine((v) => /[A-Za-z]/.test(v) && /[0-9]/.test(v), "Password must contain letters and numbers.");

export const idField = z.string().min(1).max(64);

export const categoryIdsField = z
  .array(idField)
  .min(1, "Select at least one service category.")
  .max(20, "Too many categories selected.");
