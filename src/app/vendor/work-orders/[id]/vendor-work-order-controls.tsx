"use client";

import { CheckCircle2, Hammer, Loader2, Paperclip, Send, X, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert, FormField, fieldAria } from "@/components/forms/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatFileSize } from "@/lib/format";
import { withBasePath } from "@/lib/paths";
import { DOCUMENT_ACCEPT } from "@/lib/uploads";
import { cn } from "@/lib/utils";
import { MAX_FILES_PER_UPDATE } from "@/lib/work-orders";
import { acceptWorkOrderAction, declineWorkOrderAction } from "@/server/work-orders/actions";

export function RespondButtons({ id }: { id: string }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <ConfirmDialog
        trigger={
          <Button size="lg" className="sm:flex-1">
            <CheckCircle2 /> Accept work order
          </Button>
        }
        title="Accept this work order?"
        description="You agree to deliver the work at the agreed price and terms by the required completion date."
        confirmLabel="Accept work order"
        onConfirm={() => acceptWorkOrderAction(id)}
      />
      <ConfirmDialog
        trigger={
          <Button size="lg" variant="outline" className="text-destructive hover:text-destructive sm:flex-1">
            <XCircle /> Decline
          </Button>
        }
        title="Decline this work order?"
        description="The procurement office will be notified. This cannot be undone."
        confirmLabel="Decline work order"
        tone="destructive"
        reason={{ label: "Reason for declining", required: true, placeholder: "e.g. Material no longer available at the quoted price" }}
        onConfirm={(reason) => declineWorkOrderAction(id, { reason })}
      />
    </div>
  );
}

type Kind = "PROGRESS" | "COMPLETION";
type Errors = Record<string, string[] | undefined>;

/** Progress report or completion submission, with optional photos/documents. */
export function WorkUpdateForm({
  id,
  currentProgress,
  today,
  maxUploadMb,
}: {
  id: string;
  currentProgress: number;
  today: string;
  maxUploadMb: number;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("PROGRESS");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const err = (k: string) => errors[k]?.[0];

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      if (f.size > maxUploadMb * 1024 * 1024) {
        toast.error(`“${f.name}” is larger than ${maxUploadMb} MB.`);
        continue;
      }
      if (next.length >= MAX_FILES_PER_UPDATE) {
        toast.error(`Attach at most ${MAX_FILES_PER_UPDATE} files.`);
        break;
      }
      next.push(f);
    }
    setFiles(next);
    if (fileInput.current) fileInput.current.value = "";
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrors({});
    setFormError(null);
    const body = new FormData(e.currentTarget);
    body.set("kind", kind);
    body.delete("files");
    for (const f of files) body.append("files", f);
    startTransition(async () => {
      try {
        const res = await fetch(withBasePath(`/api/vendor/work-orders/${id}/updates`), { method: "POST", body });
        const json = (await res.json().catch(() => null)) as { ok: boolean; error?: string; fieldErrors?: Errors } | null;
        if (!res.ok || !json?.ok) {
          setFormError(json?.error ?? "Could not save the update.");
          setErrors(json?.fieldErrors ?? {});
          return;
        }
        toast.success(kind === "PROGRESS" ? "Progress update saved." : "Completion submitted for verification.");
        formRef.current?.reset();
        setFiles([]);
        router.refresh();
      } catch {
        setFormError("Network error. Please try again.");
      }
    });
  };

  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-card">
      <div role="tablist" aria-label="Update type" className="grid grid-cols-2 border-b">
        {(
          [
            { k: "PROGRESS", label: "Report progress", icon: Hammer },
            { k: "COMPLETION", label: "Submit completion", icon: Send },
          ] as const
        ).map(({ k, label, icon: Icon }) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => {
              setKind(k);
              setErrors({});
              setFormError(null);
            }}
            className={cn(
              "flex h-12 items-center justify-center gap-2 text-sm font-medium transition-colors",
              kind === k ? "bg-card text-foreground shadow-[inset_0_-2px_0_var(--primary)]" : "bg-muted/40 text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      <form ref={formRef} method="post" onSubmit={submit} noValidate className="flex flex-col gap-5 px-5 py-5 sm:px-6">
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        {kind === "PROGRESS" ? (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <FormField id="progressPercent" label="Progress (%)" required error={err("progressPercent")} hint={`Currently ${currentProgress}%`}>
                <Input {...fieldAria("progressPercent", err("progressPercent"), true)} name="progressPercent" inputMode="numeric" maxLength={3} defaultValue={String(currentProgress)} />
              </FormField>
              <FormField id="estimatedCompletionDate" label="Estimated completion date" optional error={err("estimatedCompletionDate")}>
                <Input {...fieldAria("estimatedCompletionDate", err("estimatedCompletionDate"))} name="estimatedCompletionDate" type="date" min={today} />
              </FormField>
            </div>
            <FormField id="description" label="What has been done?" required error={err("description")}>
              <Textarea {...fieldAria("description", err("description"))} name="description" rows={4} maxLength={2000} placeholder="e.g. Frames fabricated; printing of 60 of 120 sq ft completed." />
            </FormField>
          </>
        ) : (
          <>
            <FormField id="completionDate" label="Completion date" required error={err("completionDate")} className="sm:max-w-xs">
              <Input {...fieldAria("completionDate", err("completionDate"))} name="completionDate" type="date" max={today} defaultValue={today} />
            </FormField>
            <FormField id="completionNotes" label="Completion notes" required error={err("completionNotes")}>
              <Textarea {...fieldAria("completionNotes", err("completionNotes"))} name="completionNotes" rows={4} maxLength={2000} placeholder="Summary of the delivered work, installation details, handover contact…" />
            </FormField>
          </>
        )}

        <div>
          <p className="text-sm font-medium">
            Photos or documents <span className="font-normal text-muted-foreground">(optional, up to {MAX_FILES_PER_UPDATE}, {maxUploadMb} MB each)</span>
          </p>
          <div className="mt-2 flex flex-col gap-2">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                <Paperclip className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="text-xs text-muted-foreground tabular">{formatFileSize(f.size)}</span>
                <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {files.length < MAX_FILES_PER_UPDATE ? (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">
                <Paperclip className="size-4" /> Add photos or documents
                <input ref={fileInput} type="file" multiple accept={DOCUMENT_ACCEPT} className="sr-only" onChange={(e) => addFiles(e.target.files)} />
              </label>
            ) : null}
          </div>
        </div>

        <Button type="submit" disabled={pending} className="self-end">
          {pending ? <Loader2 className="animate-spin" /> : kind === "PROGRESS" ? <Hammer /> : <Send />}
          {kind === "PROGRESS" ? "Save progress update" : "Submit completion"}
        </Button>
      </form>
    </section>
  );
}
