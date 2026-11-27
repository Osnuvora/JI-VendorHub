import { CheckCircle2, Hammer } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { DocumentRow } from "@/components/tenders/document-row";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type TimelineUpdate = {
  id: string;
  kind: "PROGRESS" | "COMPLETION";
  progressPercent: number;
  description: string;
  estimatedCompletionDate: Date | null;
  completionDate: Date | null;
  createdAt: Date;
  submittedBy?: { name: string };
  documents: { id: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date }[];
};

/** Progress reports and completion submissions, newest first, with attachments. */
export function UpdateTimeline({ updates }: { updates: TimelineUpdate[] }) {
  if (updates.length === 0) {
    return <EmptyState icon={Hammer} title="No progress reported yet" description="Progress reports and photos will appear here." className="py-8" />;
  }
  return (
    <ol className="divide-y">
      {updates.map((u) => {
        const completion = u.kind === "COMPLETION";
        return (
          <li key={u.id} className="px-5 py-4 sm:px-6">
            <div className="flex items-start gap-3.5">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full",
                  completion ? "bg-primary/10 text-primary" : "bg-warning-soft text-warning",
                )}
              >
                {completion ? <CheckCircle2 className="size-4" /> : <Hammer className="size-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="text-sm font-medium">
                    {completion ? "Completion submitted" : `Progress update · ${u.progressPercent}%`}
                  </p>
                  <time className="text-xs text-muted-foreground" dateTime={u.createdAt.toISOString()}>
                    {formatDateTime(u.createdAt)}
                    {u.submittedBy ? ` · ${u.submittedBy.name}` : ""}
                  </time>
                </div>
                <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-foreground/85">{u.description}</p>
                {u.estimatedCompletionDate ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Estimated completion: {formatDate(u.estimatedCompletionDate, { dateOnly: true })}
                  </p>
                ) : null}
                {u.completionDate ? (
                  <p className="mt-1 text-xs text-muted-foreground">Completed on: {formatDate(u.completionDate, { dateOnly: true })}</p>
                ) : null}
              </div>
            </div>
            {u.documents.length ? (
              <ul className="mt-3 ml-11 divide-y rounded-lg border [&>li]:px-3 [&>li]:sm:px-3">
                {u.documents.map((d) => (
                  <DocumentRow key={d.id} doc={d} route="/api/work-order-files" />
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
