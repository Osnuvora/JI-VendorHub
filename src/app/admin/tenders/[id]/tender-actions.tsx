"use client";

import { Ban, PencilLine, Send } from "lucide-react";
import Link from "next/link";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import type { TenderStatusValue } from "@/lib/constants";
import { cancelTenderAction, publishTenderAction } from "@/server/tenders/actions";

export function TenderActions({
  tenderId,
  status,
  canPublish,
  canEdit,
}: {
  tenderId: string;
  status: TenderStatusValue;
  canPublish: boolean;
  /** Server-computed: draft, or published with bidding still open. */
  canEdit: boolean;
}) {
  if (status === "CANCELLED" || status === "AWARDED") return null;

  return (
    <>
      <ConfirmDialog
        trigger={
          <Button variant="outline" className="text-destructive hover:text-destructive">
            <Ban /> Cancel tender
          </Button>
        }
        title="Cancel this tender?"
        description={
          status === "DRAFT"
            ? "The draft will be marked as cancelled. This cannot be undone."
            : "Vendors who have bid will be notified and no further bids or awards will be possible. Submitted bids stay sealed on record. This cannot be undone."
        }
        confirmLabel="Cancel tender"
        tone="destructive"
        reason={{ label: "Reason for cancellation", required: true, placeholder: "e.g. Requirement withdrawn" }}
        onConfirm={(reason) => cancelTenderAction(tenderId, { reason })}
      />
      {canEdit ? (
        <Link href={`/admin/tenders/${tenderId}/edit`} className={buttonVariants({ variant: "outline" })}>
          <PencilLine /> Edit
        </Link>
      ) : null}
      {status === "DRAFT" ? (
        <>
          <ConfirmDialog
            trigger={
              <Button disabled={!canPublish}>
                <Send /> Publish
              </Button>
            }
            title="Publish tender?"
            description="Published tenders can no longer be edited. All approved vendors will be able to view the tender and submit sealed bids until the deadline."
            confirmLabel="Publish tender"
            onConfirm={() => publishTenderAction(tenderId)}
          />
        </>
      ) : null}
    </>
  );
}
