"use client";

import { Archive, ArchiveRestore, Loader2, MoreHorizontal, PencilLine, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { FormAlert } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { archiveTenderAction, deleteTenderAction, restoreTenderAction } from "@/server/tenders/actions";
import type { ActionResult } from "@/types";

type Mode = "archive" | "restore" | "delete" | null;

/**
 * Archive / restore / delete for one tender. The block reasons come from the
 * shared rules in src/lib/tender-lifecycle.ts and are only used to explain
 * the situation up front — the server re-checks everything.
 */
export function TenderLifecycleActions({
  tenderId,
  referenceNumber,
  archived,
  archiveBlock,
  deleteBlock,
  layout = "menu",
  afterDelete = "refresh",
  editHref = null,
}: {
  tenderId: string;
  referenceNumber: string;
  archived: boolean;
  archiveBlock: string | null;
  deleteBlock: string | null;
  /** "menu": compact ⋯ menu for table rows. "buttons": page header buttons. */
  layout?: "menu" | "buttons";
  /** After a delete: refresh the list, or go back to the tender list. */
  afterDelete?: "refresh" | "list";
  /** Edit page link when the tender can be edited (menu layout only). */
  editHref?: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = (m: Mode) => {
    setError(null);
    setMode(m);
  };

  const run = (action: () => Promise<ActionResult>, onDone?: () => void) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        setMode(null);
        if (result.message) toast.success(result.message);
        onDone?.();
      } else {
        setError(result.error);
      }
    });
  };

  const onDeleted = () => {
    if (afterDelete === "list") router.push("/admin/tenders");
    else router.refresh();
  };

  const triggers =
    layout === "menu" ? (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for tender ${referenceNumber}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {editHref ? (
            <DropdownMenuItem asChild>
              <Link href={editHref}>
                <PencilLine /> Edit
              </Link>
            </DropdownMenuItem>
          ) : null}
          {archived ? (
            <DropdownMenuItem onSelect={() => open("restore")}>
              <ArchiveRestore /> Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => open("archive")}>
              <Archive /> Archive
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => open("delete")}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      <>
        {archived ? (
          <Button variant="outline" onClick={() => open("restore")}>
            <ArchiveRestore /> Restore
          </Button>
        ) : (
          <Button variant="outline" onClick={() => open("archive")}>
            <Archive /> Archive
          </Button>
        )}
        <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => open("delete")}>
          <Trash2 /> Delete
        </Button>
      </>
    );

  let title = "";
  let description = "";
  let blocked: string | null = null;
  let confirm: { label: string; destructive?: boolean; onClick: () => void } | null = null;
  let alternative: { label: string; onClick: () => void } | null = null;

  if (mode === "archive") {
    title = `Archive tender ${referenceNumber}?`;
    description =
      "The tender moves to the Archived tab and is hidden from all vendors, including its tender page and documents. Its bids, award, work order and history are kept, and you can restore it later.";
    blocked = archiveBlock;
    confirm = { label: "Archive tender", onClick: () => run(() => archiveTenderAction(tenderId)) };
  } else if (mode === "restore") {
    title = `Restore tender ${referenceNumber}?`;
    description = "The tender returns to the main tender list with its current status. Vendors see it again only if that status allows it.";
    confirm = { label: "Restore tender", onClick: () => run(() => restoreTenderAction(tenderId)) };
  } else if (mode === "delete") {
    title = `Delete tender ${referenceNumber}?`;
    blocked = deleteBlock;
    description = blocked
      ? "This tender cannot be permanently deleted."
      : "The tender and its documents will be permanently deleted. This cannot be undone. The audit log keeps a record of the deletion.";
    confirm = { label: "Delete permanently", destructive: true, onClick: () => run(() => deleteTenderAction(tenderId), onDeleted) };
    if (blocked && !archived && !archiveBlock) {
      alternative = { label: "Archive instead", onClick: () => run(() => archiveTenderAction(tenderId)) };
    }
  }

  return (
    <>
      {triggers}
      <Dialog
        open={mode !== null}
        onOpenChange={(next) => {
          if (pending) return;
          if (!next) setMode(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          {blocked ? <FormAlert>{blocked}</FormAlert> : null}
          {error && error !== blocked ? <FormAlert>{error}</FormAlert> : null}

          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pending}>
                {blocked ? "Close" : "Cancel"}
              </Button>
            </DialogClose>
            {alternative ? (
              <Button onClick={alternative.onClick} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Archive />}
                {alternative.label}
              </Button>
            ) : null}
            {confirm && !blocked ? (
              <Button
                onClick={confirm.onClick}
                disabled={pending}
                className={confirm.destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              >
                {pending ? <Loader2 className="animate-spin" /> : null}
                {confirm.label}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
