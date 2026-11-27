import { getSessionUser } from "@/lib/auth/session";
import { ALLOWED_DOCUMENT_TYPES, extensionOf, isAllowedExtension } from "@/lib/uploads";
import { jsonError } from "@/server/http";
import { storage } from "@/server/storage";
import { findDownloadableWorkOrderFile } from "@/server/work-orders/queries";

function contentDisposition(type: "inline" | "attachment", filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** Authorised download of a work order photo/document (admins, or the owning vendor). */
export async function GET(request: Request, ctx: RouteContext<"/api/work-order-files/[id]">) {
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Please sign in to download files.");

  const { id } = await ctx.params;
  const doc = await findDownloadableWorkOrderFile(user, id);
  // 404 for both "missing" and "not allowed" to avoid leaking existence.
  if (!doc) return jsonError(404, "File not found.");

  const object = await storage.get(doc.storageKey);
  if (!object) return jsonError(404, "File is missing.");

  const ext = extensionOf(doc.originalName);
  const canInline = isAllowedExtension(ext) && ALLOWED_DOCUMENT_TYPES[ext].inline;
  const inline = canInline && new URL(request.url).searchParams.get("view") === "1";

  const headers = new Headers({
    "Content-Type": doc.mimeType,
    "Content-Length": String(object.size),
    "Content-Disposition": contentDisposition(inline ? "inline" : "attachment", doc.originalName),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (!(inline && doc.mimeType === "application/pdf")) {
    headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  }
  return new Response(object.body, { headers });
}
