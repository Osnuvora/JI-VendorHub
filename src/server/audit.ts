import "server-only";

import type { AuditAction, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Tx = Prisma.TransactionClient;

export type AuditEntry = {
  actorId: string | null;
  action: AuditAction;
  entityType: "Vendor" | "Tender" | "TenderDocument" | "ServiceCategory" | "User" | "TenderInvitation" | "Bid" | "WorkOrder";
  entityId: string;
  summary: string;
  /** Non-sensitive context only — never passwords, tokens or secrets. */
  metadata?: Prisma.InputJsonValue;
};

export async function recordAudit(entry: AuditEntry, tx: Tx = db): Promise<void> {
  await tx.auditLog.create({ data: entry });
}
