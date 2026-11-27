"use client";

import { Loader2, Paperclip, Trash2, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { DocumentRow, type DocumentInfo } from "@/components/tenders/document-row";
import { Button } from "@/components/ui/button";
import { withBasePath } from "@/lib/paths";
import { DOCUMENT_ACCEPT, MAX_DOCUMENTS_PER_TENDER } from "@/lib/uploads";
import { cn } from "@/lib/utils";
import { deleteTenderDocumentAction } from "@/server/documents/actions";

/** Admin document list with drag-and-drop upload and (draft-only) removal. */
export function DocumentsManager({
  tenderId,
  documents,
  canUpload,
  canDelete,
  maxUploadMb,
}: {
  tenderId: string;
  documents: DocumentInfo[];
  canUpload: boolean;
  canDelete: boolean;
  maxUploadMb: number;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const remaining = MAX_DOCUMENTS_PER_TENDER - documents.length;

  async function upload(files: FileList | File[]) {
    const list = Array.from(files).slice(0, Math.max(0, remaining));
    if (list.length === 0) {
      toast.error(`A tender can have at most ${MAX_DOCUMENTS_PER_TENDER} documents.`);
      return;
    }
    let uploaded = 0;
    for (const file of list) {
      if (file.size > maxUploadMb * 1024 * 1024) {
        toast.error(`“${file.name}” is larger than ${maxUploadMb} MB.`);
        continue;
      }
      setUploading(file.name);
      const body = new FormData();
      body.append("file", file);
      try {
        const res = await fetch(withBasePath(`/api/admin/tenders/${tenderId}/documents`), { method: "POST", body });
        const json = (await res.json().catch(() => null)) as { ok: boolean; error?: string } | null;
        if (!res.ok || !json?.ok) {
          toast.error(`“${file.name}”: ${json?.error ?? "Upload failed."}`);
        } else {
          uploaded++;
        }
      } catch {
        toast.error(`“${file.name}”: network error. Please try again.`);
      }
    }
    setUploading(null);
    if (inputRef.current) inputRef.current.value = "";
    if (uploaded) {
      toast.success(uploaded === 1 ? "Document uploaded." : `${uploaded} documents uploaded.`);
      router.refresh();
    }
  }

  return (
    <div>
      {documents.length === 0 ? (
        <EmptyState icon={Paperclip} title="No documents attached" description="Attach specifications, design files or reference images." className="py-8" />
      ) : (
        <ul className="divide-y">
          {documents.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              actions={
                canDelete ? (
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${doc.originalName}`} className="text-muted-foreground hover:text-destructive">
                        <Trash2 />
                      </Button>
                    }
                    title="Remove document?"
                    description={`“${doc.originalName}” will be permanently deleted.`}
                    confirmLabel="Remove"
                    tone="destructive"
                    onConfirm={() => deleteTenderDocumentAction(doc.id)}
                  />
                ) : null
              }
            />
          ))}
        </ul>
      )}

      {canUpload ? (
        <div className="border-t p-4 sm:px-6">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!uploading && e.dataTransfer.files.length) void upload(e.dataTransfer.files);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              dragging ? "border-primary bg-accent/60" : "border-input hover:border-primary/50 hover:bg-muted/40",
              (uploading || remaining <= 0) && "pointer-events-none opacity-70",
            )}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={DOCUMENT_ACCEPT}
              className="sr-only"
              disabled={Boolean(uploading) || remaining <= 0}
              onChange={(e) => e.target.files && void upload(e.target.files)}
            />
            {uploading ? (
              <>
                <Loader2 className="size-5 animate-spin text-primary" />
                <p className="mt-2 max-w-full truncate text-sm font-medium">Uploading {uploading}…</p>
              </>
            ) : (
              <>
                <UploadCloud className="size-5 text-primary" />
                <p className="mt-2 text-sm font-medium">
                  <span className="text-primary">Choose files</span> or drag them here
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  PDF, images, Word, Excel, AI, PSD, CDR, EPS or ZIP · up to {maxUploadMb} MB each
                </p>
              </>
            )}
          </label>
        </div>
      ) : null}
    </div>
  );
}
