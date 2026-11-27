"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/types";

/**
 * Confirmation dialog that runs a Server Action, optionally collecting a
 * reason. Shows inline errors and a toast on success.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  tone = "default",
  reason,
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  tone?: "default" | "destructive";
  /** When set, a reason textarea is shown (required if `required`). */
  reason?: { label: string; placeholder?: string; required?: boolean; hint?: string };
  onConfirm: (reason: string) => Promise<ActionResult>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reasonInvalid = Boolean(reason?.required) && text.trim().length < 5;

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await onConfirm(text.trim());
      if (result.ok) {
        setOpen(false);
        setText("");
        if (result.message) toast.success(result.message);
      } else {
        setError(result.fieldErrors?.reason?.[0] ?? result.error);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {reason ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="confirm-reason" className="text-sm font-medium">
              {reason.label}
              {reason.required ? <span className="text-destructive"> *</span> : null}
            </label>
            <Textarea
              id="confirm-reason"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={reason.placeholder}
              maxLength={500}
              rows={3}
            />
            <p className="text-[0.8rem] text-muted-foreground">
              {reason.hint ?? "Minimum 5 characters."} {text.length}/500
            </p>
          </div>
        ) : null}

        {error ? <FormAlert>{error}</FormAlert> : null}

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={pending}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            onClick={confirm}
            disabled={pending || reasonInvalid}
            className={tone === "destructive" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
          >
            {pending ? <Loader2 className="animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
