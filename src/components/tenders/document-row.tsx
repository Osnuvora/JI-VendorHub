import { Download, Eye, FileArchive, FileImage, FileSpreadsheet, FileText, File as FileIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/datetime";
import { formatFileSize } from "@/lib/format";
import { withBasePath } from "@/lib/paths";
import { ALLOWED_DOCUMENT_TYPES, extensionOf, isAllowedExtension } from "@/lib/uploads";

export type DocumentInfo = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date | string;
};

function iconFor(mime: string): LucideIcon {
  if (mime.startsWith("image/")) return FileImage;
  if (mime === "application/pdf") return FileText;
  if (mime.includes("spreadsheet") || mime.includes("excel")) return FileSpreadsheet;
  if (mime.includes("zip")) return FileArchive;
  return FileIcon;
}

function DocumentIcon({ mime }: { mime: string }) {
  const props = { className: "size-4" };
  const icon = iconFor(mime);
  if (icon === FileImage) return <FileImage {...props} />;
  if (icon === FileText) return <FileText {...props} />;
  if (icon === FileSpreadsheet) return <FileSpreadsheet {...props} />;
  if (icon === FileArchive) return <FileArchive {...props} />;
  return <FileIcon {...props} />;
}

/** One document with view/download links (served by the authorised route). */
export function DocumentRow({
  doc,
  actions,
  route = "/api/documents",
}: {
  doc: DocumentInfo;
  actions?: ReactNode;
  /** Authorised download route; defaults to tender documents. */
  route?: "/api/documents" | "/api/work-order-files";
}) {
  const ext = extensionOf(doc.originalName);
  const canView = isAllowedExtension(ext) && ALLOWED_DOCUMENT_TYPES[ext].inline;
  const href = withBasePath(`${route}/${doc.id}`);

  return (
    <li className="flex items-center gap-3 px-5 py-3 sm:px-6">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
        <DocumentIcon mime={doc.mimeType} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={doc.originalName}>
          {doc.originalName}
        </p>
        <p className="text-xs text-muted-foreground tabular">
          {formatFileSize(doc.sizeBytes)} · {formatDate(new Date(doc.createdAt))}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {canView ? (
          <a href={`${href}?view=1`} target="_blank" rel="noopener" className={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`View ${doc.originalName}`}>
            <Eye />
          </a>
        ) : null}
        <a href={href} className={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label={`Download ${doc.originalName}`}>
          <Download />
        </a>
        {actions}
      </div>
    </li>
  );
}
