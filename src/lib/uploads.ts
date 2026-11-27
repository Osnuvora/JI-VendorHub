/**
 * Allowed tender document types (client-safe; also enforced on the server).
 * SVG and HTML are intentionally excluded because they can carry scripts.
 */
export const ALLOWED_DOCUMENT_TYPES = {
  pdf: { mime: "application/pdf", label: "PDF", inline: true },
  png: { mime: "image/png", label: "PNG image", inline: true },
  jpg: { mime: "image/jpeg", label: "JPEG image", inline: true },
  jpeg: { mime: "image/jpeg", label: "JPEG image", inline: true },
  webp: { mime: "image/webp", label: "WebP image", inline: true },
  doc: { mime: "application/msword", label: "Word document", inline: false },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "Word document",
    inline: false,
  },
  xls: { mime: "application/vnd.ms-excel", label: "Excel spreadsheet", inline: false },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "Excel spreadsheet",
    inline: false,
  },
  ai: { mime: "application/postscript", label: "Illustrator file", inline: false },
  eps: { mime: "application/postscript", label: "EPS file", inline: false },
  psd: { mime: "image/vnd.adobe.photoshop", label: "Photoshop file", inline: false },
  cdr: { mime: "application/vnd.corel-draw", label: "CorelDRAW file", inline: false },
  zip: { mime: "application/zip", label: "ZIP archive", inline: false },
} as const;

export type AllowedExtension = keyof typeof ALLOWED_DOCUMENT_TYPES;

export const DOCUMENT_ACCEPT = Object.keys(ALLOWED_DOCUMENT_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

export const MAX_DOCUMENTS_PER_TENDER = 20;

export function extensionOf(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx === -1 ? "" : filename.slice(idx + 1).toLowerCase();
}

export function isAllowedExtension(ext: string): ext is AllowedExtension {
  return Object.prototype.hasOwnProperty.call(ALLOWED_DOCUMENT_TYPES, ext);
}
