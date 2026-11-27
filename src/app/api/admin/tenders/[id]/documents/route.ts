import { getSessionUser } from "@/lib/auth/session";
import { serverEnv } from "@/lib/env";
import { ActionError } from "@/server/action-utils";
import { uploadTenderDocument } from "@/server/documents/service";
import { isSameOrigin, jsonError } from "@/server/http";

/** Multipart overhead allowance on top of the file size limit. */
const MULTIPART_OVERHEAD = 64 * 1024;

export async function POST(request: Request, ctx: RouteContext<"/api/admin/tenders/[id]/documents">) {
  if (!isSameOrigin(request)) return jsonError(403, "Invalid request origin.");

  const user = await getSessionUser();
  if (!user) return jsonError(401, "Please sign in again.");
  if (user.role !== "ADMIN") return jsonError(403, "You are not authorised to upload documents.");

  const length = Number(request.headers.get("content-length") ?? "0");
  if (!length || length > serverEnv.MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD) {
    return jsonError(413, `Files must be ${serverEnv.MAX_UPLOAD_MB} MB or smaller.`);
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return jsonError(400, "Could not read the uploaded file.");
  }
  if (!(file instanceof File)) return jsonError(400, "No file was provided.");

  const { id } = await ctx.params;
  try {
    const document = await uploadTenderDocument(user, id, file);
    return Response.json({ ok: true, document }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ActionError) return jsonError(400, error.message);
    console.error("[upload] failed", error);
    return jsonError(500, "Upload failed. Please try again.");
  }
}
