"use server";

import { refresh } from "next/cache";

import { assertAdmin } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { slugify } from "@/lib/format";
import { categorySchema, type CategoryInput } from "@/lib/validations/category";
import { idField } from "@/lib/validations/common";
import { ActionError, isUniqueViolation, parseInput, runAction } from "@/server/action-utils";
import { recordAudit } from "@/server/audit";
import type { ActionResult } from "@/types";

const DUPLICATE = { name: ["A category with this name already exists."] };

export async function createCategoryAction(input: CategoryInput): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const data = parseInput(categorySchema, input);
    const slug = slugify(data.name);
    if (!slug) throw new ActionError("Please use letters or numbers in the name.", { name: ["Invalid name."] });

    try {
      const max = await db.serviceCategory.aggregate({ _max: { sortOrder: true } });
      await db.$transaction(async (tx) => {
        const category = await tx.serviceCategory.create({
          data: {
            name: data.name,
            slug,
            description: data.description || null,
            sortOrder: (max._max.sortOrder ?? 0) + 10,
          },
        });
        await recordAudit(
          {
            actorId: admin.id,
            action: "CATEGORY_CREATED",
            entityType: "ServiceCategory",
            entityId: category.id,
            summary: `Created service category “${category.name}”`,
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ActionError("This category already exists.", DUPLICATE);
      throw error;
    }

    refresh();
    return { ok: true, message: `Category “${data.name}” created.` };
  });
}

export async function updateCategoryAction(id: string, input: CategoryInput): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const categoryId = parseInput(idField, id);
    const data = parseInput(categorySchema, input);
    const slug = slugify(data.name);
    if (!slug) throw new ActionError("Please use letters or numbers in the name.", { name: ["Invalid name."] });

    try {
      await db.$transaction(async (tx) => {
        const category = await tx.serviceCategory.update({
          where: { id: categoryId },
          data: { name: data.name, slug, description: data.description || null },
        });
        await recordAudit(
          {
            actorId: admin.id,
            action: "CATEGORY_UPDATED",
            entityType: "ServiceCategory",
            entityId: category.id,
            summary: `Updated service category “${category.name}”`,
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ActionError("This category already exists.", DUPLICATE);
      throw error;
    }

    refresh();
    return { ok: true, message: "Category updated." };
  });
}

export async function setCategoryActiveAction(id: string, isActive: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const categoryId = parseInput(idField, id);

    await db.$transaction(async (tx) => {
      const category = await tx.serviceCategory.update({
        where: { id: categoryId },
        data: { isActive: Boolean(isActive) },
      });
      await recordAudit(
        {
          actorId: admin.id,
          action: "CATEGORY_UPDATED",
          entityType: "ServiceCategory",
          entityId: category.id,
          summary: `${category.isActive ? "Activated" : "Deactivated"} service category “${category.name}”`,
        },
        tx,
      );
    });

    refresh();
    return { ok: true, message: isActive ? "Category activated." : "Category deactivated." };
  });
}

/** Only unused categories can be deleted; used ones should be deactivated. */
export async function deleteCategoryAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const admin = await assertAdmin();
    const categoryId = parseInput(idField, id);

    const category = await db.serviceCategory.findUnique({
      where: { id: categoryId },
      select: { name: true, _count: { select: { vendors: true, tenders: true } } },
    });
    if (!category) throw new ActionError("Category not found.");
    if (category._count.vendors > 0 || category._count.tenders > 0) {
      throw new ActionError("This category is in use by vendors or tenders. Deactivate it instead.");
    }

    await db.$transaction(async (tx) => {
      await tx.serviceCategory.delete({ where: { id: categoryId } });
      await recordAudit(
        {
          actorId: admin.id,
          action: "CATEGORY_DELETED",
          entityType: "ServiceCategory",
          entityId: categoryId,
          summary: `Deleted service category “${category.name}”`,
        },
        tx,
      );
    });

    refresh();
    return { ok: true, message: "Category deleted." };
  });
}
