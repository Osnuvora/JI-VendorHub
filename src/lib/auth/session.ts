import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { cookies, headers } from "next/headers";
import { cache } from "react";

import type { UserRole, VendorStatus } from "@/generated/prisma/client";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "@/lib/auth/constants";
import { db } from "@/lib/db";
import { BASE_PATH } from "@/lib/paths";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  vendorProfileId: string | null;
  vendorStatus: VendorStatus | null;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: BASE_PATH || "/",
};

/** Create a DB session and set the httpOnly cookie. Server Actions / Route Handlers only. */
export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const userAgent = (await headers()).get("user-agent")?.slice(0, 255) ?? null;

  await db.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt, userAgent },
  });

  (await cookies()).set(SESSION_COOKIE, token, { ...cookieOptions, expires: expiresAt });
}

/** Delete the current DB session (if any) and clear the cookie. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  store.set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

/** Revoke all sessions for a user, optionally keeping the current one. */
export async function revokeUserSessions(userId: string, keepCurrent = false): Promise<void> {
  const token = keepCurrent ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
  await db.session.deleteMany({
    where: { userId, ...(token ? { tokenHash: { not: hashToken(token) } } : {}) },
  });
}

/**
 * Resolve the signed-in user from the session cookie. Verified against the
 * database on every request (memoised per request with React cache).
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 128) return null;

  // One round trip: session + user + (optional) vendor profile. Prisma's nested
  // select would issue three sequential queries on every request.
  const [session] = await db.$queryRaw<
    {
      sessionId: string;
      expiresAt: Date;
      userId: string;
      name: string;
      email: string;
      role: UserRole;
      isActive: boolean;
      vendorProfileId: string | null;
      vendorStatus: VendorStatus | null;
    }[]
  >`SELECT s."id" AS "sessionId", s."expiresAt",
           u."id" AS "userId", u."name", u."email", u."role"::text AS "role", u."isActive",
           v."id" AS "vendorProfileId", v."status"::text AS "vendorStatus"
    FROM "Session" s
    JOIN "User" u ON u."id" = s."userId"
    LEFT JOIN "VendorProfile" v ON v."userId" = u."id"
    WHERE s."tokenHash" = ${hashToken(token)}
    LIMIT 1`;

  if (!session) return null;
  if (session.expiresAt <= new Date() || !session.isActive) {
    await db.session.delete({ where: { id: session.sessionId } }).catch(() => undefined);
    return null;
  }

  return {
    id: session.userId,
    name: session.name,
    email: session.email,
    role: session.role,
    vendorProfileId: session.vendorProfileId,
    vendorStatus: session.vendorStatus,
  };
});
