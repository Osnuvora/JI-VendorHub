import { getSessionUser } from "@/lib/auth/session";
import { ALLOWED_DOCUMENT_TYPES, extensionOf, isAllowedExtension } from "@/lib/uploads";
import { findDownloadableDocument } from "@/server/documents/service";
import { jsonError } from "@/server/http";
import { storage } from "@/server/storage";

function contentDisposition(type: "inline" | "attachment", filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** Authorised document download. Files are never served from a public path. */
export async function GET(request: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Please sign in to download documents.");

  const { id } = await ctx.params;
  const doc = await findDownloadableDocument(user, id);
  // 404 for both "missing" and "not allowed" to avoid leaking existence.
  if (!doc) return jsonError(404, "Document not found.");

  const object = await storage.get(doc.storageKey);
  if (!object) return jsonError(404, "Document file is missing.");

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
  // Sandbox everything except inline PDFs (browsers refuse to render PDFs
  // under a sandbox CSP; their viewers are isolated already).
  if (!(inline && doc.mimeType === "application/pdf")) {
    headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  }

  return new Response(object.body, { headers });
}
