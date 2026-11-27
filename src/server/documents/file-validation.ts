import "server-only";

import { ALLOWED_DOCUMENT_TYPES, extensionOf, isAllowedExtension, type AllowedExtension } from "@/lib/uploads";

const startsWith = (buf: Uint8Array, bytes: number[], offset = 0) =>
  bytes.every((b, i) => buf[offset + i] === b);

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

const PDF = ascii("%PDF-");
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // legacy .doc/.xls
const PS = ascii("%!PS");
const EPS_BINARY = [0xc5, 0xd0, 0xd3, 0xc6];

/** Magic-byte signatures: the file content must match its claimed type. */
const SIGNATURES: Record<AllowedExtension, (b: Uint8Array) => boolean> = {
  pdf: (b) => startsWith(b, PDF),
  png: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  webp: (b) => startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8),
  doc: (b) => startsWith(b, OLE),
  xls: (b) => startsWith(b, OLE),
  docx: (b) => startsWith(b, ZIP),
  xlsx: (b) => startsWith(b, ZIP),
  zip: (b) => startsWith(b, ZIP),
  // Modern .ai files are PDF-compatible; older ones are PostScript.
  ai: (b) => startsWith(b, PDF) || startsWith(b, PS),
  eps: (b) => startsWith(b, PS) || startsWith(b, EPS_BINARY),
  psd: (b) => startsWith(b, ascii("8BPS")),
  // CorelDRAW: RIFF container with "CDR" form type, or newer ZIP-based files.
  cdr: (b) => (startsWith(b, ascii("RIFF")) && startsWith(b, ascii("CDR"), 8)) || startsWith(b, ZIP),
};

export type ValidatedFile = {
  extension: AllowedExtension;
  mimeType: string;
  originalName: string;
  bytes: Uint8Array;
};

/** Strip path components and control characters; keep a readable name. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "document";
  const cleaned = base
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "document").slice(0, 180);
}

export async function validateUpload(
  file: File,
  maxBytes: number,
): Promise<{ ok: true; file: ValidatedFile } | { ok: false; error: string }> {
  const originalName = sanitizeFilename(file.name);
  const ext = extensionOf(originalName);

  if (!isAllowedExtension(ext)) {
    return { ok: false, error: `“.${ext || "?"}” files are not allowed.` };
  }
  if (file.size === 0) return { ok: false, error: "The file is empty." };
  if (file.size > maxBytes) {
    return { ok: false, error: `The file exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.` };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    return { ok: false, error: `The file exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.` };
  }
  if (!SIGNATURES[ext](bytes)) {
    return { ok: false, error: "The file content does not match its file type." };
  }

  // The stored MIME type is derived from the verified extension, never from
  // the browser-supplied Content-Type.
  return {
    ok: true,
    file: { extension: ext, mimeType: ALLOWED_DOCUMENT_TYPES[ext].mime, originalName, bytes },
  };
}
