"use client";

import { Ban, BadgeCheck, Undo2 } from "lucide-react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { WorkOrderStatusValue } from "@/lib/constants";
import { adminCanCancel } from "@/lib/work-orders";
import { cancelWorkOrderAction, rejectCompletionAction, verifyCompletionAction } from "@/server/work-orders/actions";

export function AdminWorkOrderActions({ id, status }: { id: string; status: WorkOrderStatusValue }) {
  return (
    <>
      {adminCanCancel(status) ? (
        <ConfirmDialog
          trigger={
            <Button variant="outline" className="text-destructive hover:text-destructive">
              <Ban /> Cancel work order
            </Button>
          }
          title="Cancel this work order?"
          description="The vendor will be notified. This cannot be undone."
          confirmLabel="Cancel work order"
          tone="destructive"
          reason={{ label: "Reason for cancellation", required: true, placeholder: "e.g. Event postponed" }}
          onConfirm={(reason) => cancelWorkOrderAction(id, { reason })}
        />
      ) : null}
      {status === "COMPLETION_SUBMITTED" ? (
        <>
          <ConfirmDialog
            trigger={
              <Button variant="outline">
                <Undo2 /> Reject completion
              </Button>
            }
            title="Return to in progress?"
            description="The vendor will see your reason and can submit completion again."
            confirmLabel="Reject completion"
            tone="destructive"
            reason={{ label: "What still needs to be done?", required: true, placeholder: "e.g. Two panels are not yet installed." }}
            onConfirm={(reason) => rejectCompletionAction(id, { reason })}
          />
          <ConfirmDialog
            trigger={
              <Button>
                <BadgeCheck /> Verify completion
              </Button>
            }
            title="Verify the work as completed?"
            description="Confirm that the work has been inspected and meets the agreed terms. You can then rate the vendor."
            confirmLabel="Mark as completed"
            onConfirm={() => verifyCompletionAction(id)}
          />
        </>
      ) : null}
    </>
  );
}
