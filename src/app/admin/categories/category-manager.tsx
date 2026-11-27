"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal, PencilLine, Plus, Power, Tags, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { applyServerErrors, fieldAria, FormAlert, FormField, SubmitButton } from "@/components/forms/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { categorySchema, type CategoryInput } from "@/lib/validations/category";
import {
  createCategoryAction,
  deleteCategoryAction,
  setCategoryActiveAction,
  updateCategoryAction,
} from "@/server/categories/actions";

type Category = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  vendorCount: number;
  tenderCount: number;
};

function CategoryDialog({
  open,
  onOpenChange,
  category,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: Category | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CategoryInput>({
    resolver: zodResolver(categorySchema),
    values: { name: category?.name ?? "", description: category?.description ?? "" },
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const result = category ? await updateCategoryAction(category.id, values) : await createCategoryAction(values);
      if (!result.ok) {
        setError(result.error);
        applyServerErrors(form, result);
        return;
      }
      toast.success(result.message ?? "Saved.");
      onOpenChange(false);
      form.reset();
    });
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{category ? "Edit category" : "New service category"}</DialogTitle>
            <DialogDescription>
              {category ? "Renaming updates the category everywhere it is used." : "Vendors will be able to select it when registering."}
            </DialogDescription>
          </DialogHeader>
          {error && !errors.name ? <FormAlert>{error}</FormAlert> : null}
          <FormField id="cat-name" label="Name" required error={errors.name?.message}>
            <Input {...fieldAria("cat-name", errors.name?.message)} {...form.register("name")} maxLength={60} autoFocus />
          </FormField>
          <FormField id="cat-description" label="Description" optional error={errors.description?.message}>
            <Input {...fieldAria("cat-description", errors.description?.message)} {...form.register("description")} maxLength={200} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <SubmitButton pending={pending}>{category ? "Save changes" : "Create category"}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CategoryManager({ categories }: { categories: Category[] }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [, startTransition] = useTransition();

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const toggleActive = (c: Category) =>
    startTransition(async () => {
      const result = await setCategoryActiveAction(c.id, !c.isActive);
      if (result.ok) toast.success(result.message ?? "Updated.");
      else toast.error(result.error);
    });

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-card">
      <div className="flex items-center justify-between gap-4 border-b px-5 py-4 sm:px-6">
        <p className="text-sm text-muted-foreground">
          {categories.length} {categories.length === 1 ? "category" : "categories"}
        </p>
        <Button size="sm" onClick={openNew}>
          <Plus /> New category
        </Button>
      </div>

      {categories.length === 0 ? (
        <EmptyState icon={Tags} title="No categories yet" description="Create categories such as Printing or Panaflex." action={<Button onClick={openNew}><Plus /> New category</Button>} />
      ) : (
        <ul className="divide-y">
          {categories.map((c) => {
            const inUse = c.vendorCount > 0 || c.tenderCount > 0;
            return (
              <li key={c.id} className="flex items-center gap-4 px-5 py-3.5 sm:px-6">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className={cn("truncate text-sm font-medium", !c.isActive && "text-muted-foreground")}>{c.name}</p>
                    {!c.isActive ? (
                      <span className="rounded-full bg-muted px-2 py-px text-[0.7rem] font-medium text-muted-foreground">Inactive</span>
                    ) : null}
                  </div>
                  {c.description ? <p className="truncate text-xs text-muted-foreground">{c.description}</p> : null}
                </div>
                <div className="hidden gap-6 text-right text-xs text-muted-foreground sm:flex">
                  <span><span className="font-semibold text-foreground tabular">{c.vendorCount}</span> vendors</span>
                  <span><span className="font-semibold text-foreground tabular">{c.tenderCount}</span> tenders</span>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem
                      onSelect={() => {
                        setEditing(c);
                        setDialogOpen(true);
                      }}
                    >
                      <PencilLine /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => toggleActive(c)}>
                      <Power /> {c.isActive ? "Deactivate" : "Activate"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {!inUse ? (
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`} className="text-muted-foreground hover:text-destructive">
                        <Trash2 />
                      </Button>
                    }
                    title={`Delete “${c.name}”?`}
                    description="This category is not used by any vendor or tender and will be permanently deleted."
                    confirmLabel="Delete"
                    tone="destructive"
                    onConfirm={() => deleteCategoryAction(c.id)}
                  />
                ) : (
                  <span className="size-7" aria-hidden />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <CategoryDialog open={dialogOpen} onOpenChange={setDialogOpen} category={editing} />
    </div>
  );
}
