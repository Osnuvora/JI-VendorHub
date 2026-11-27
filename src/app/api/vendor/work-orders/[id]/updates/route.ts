import { z } from "zod";

import { getSessionUser } from "@/lib/auth/session";
import { serverEnv } from "@/lib/env";
import { completionSchema, progressUpdateSchema } from "@/lib/validations/work-order";
import { MAX_FILES_PER_UPDATE } from "@/lib/work-orders";
import { fieldErrorsFrom } from "@/server/action-utils";
import { ActionError } from "@/server/errors";
import { isSameOrigin, jsonError } from "@/server/http";
import { submitWorkUpdate, validateAttachments } from "@/server/work-orders/service";

/**
 * Vendor progress report or completion submission, with optional photos or
 * documents (multipart, so files are not limited by the Server Action body
 * size). Same origin check, validation and storage as tender documents.
 * The vendor is identified from the session only.
 */
const MULTIPART_OVERHEAD = 256 * 1024;
const kindSchema = z.enum(["PROGRESS", "COMPLETION"]);

export async function POST(request: Request, ctx: RouteContext<"/api/vendor/work-orders/[id]/updates">) {
  if (!isSameOrigin(request)) return jsonError(403, "Invalid request origin.");

  const user = await getSessionUser();
  if (!user) return jsonError(401, "Please sign in again.");
  if (user.role !== "VENDOR" || !user.vendorProfileId) return jsonError(403, "You are not authorised to perform this action.");

  const length = Number(request.headers.get("content-length") ?? "0");
  if (!length || length > serverEnv.MAX_UPLOAD_BYTES * MAX_FILES_PER_UPDATE + MULTIPART_OVERHEAD) {
    return jsonError(413, `Attachments must be ${serverEnv.MAX_UPLOAD_MB} MB or smaller each (at most ${MAX_FILES_PER_UPDATE} files).`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, "Could not read the submitted form.");
  }

  const kind = kindSchema.safeParse(form.get("kind"));
  if (!kind.success) return jsonError(400, "Invalid update type.");
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed =
    kind.data === "PROGRESS"
      ? progressUpdateSchema.safeParse({
          progressPercent: text("progressPercent"),
          description: text("description"),
          estimatedCompletionDate: text("estimatedCompletionDate"),
        })
      : completionSchema.safeParse({ completionDate: text("completionDate"), completionNotes: text("completionNotes") });
  if (!parsed.success) {
    return Response.json(
      { ok: false, error: "Please correct the highlighted fields.", fieldErrors: fieldErrorsFrom(parsed.error) },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const { id } = await ctx.params;
  try {
    const validated = await validateAttachments(files);
    const submission =
      kind.data === "PROGRESS"
        ? { kind: "PROGRESS" as const, values: parsed.data as z.infer<typeof progressUpdateSchema> }
        : { kind: "COMPLETION" as const, values: parsed.data as z.infer<typeof completionSchema> };
    await submitWorkUpdate({ userId: user.id, vendorProfileId: user.vendorProfileId }, id, submission, validated);
    return Response.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ActionError) {
      return Response.json(
        { ok: false, error: error.message, fieldErrors: error.fieldErrors },
        { status: error.message === "Work order not found." ? 404 : 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[work-order update] failed", error);
    return jsonError(500, "Could not save the update. Please try again.");
  }
}
