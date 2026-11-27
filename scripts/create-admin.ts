/**
 * Create (or reset the password of) an Admin account.
 *
 * Interactive:      npm run admin:create
 * Reset password:   npm run admin:create -- --reset
 * Non-interactive:  ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… npm run admin:create
 *
 * Credentials are never stored in source code or logs. Admins cannot be
 * created through the web interface.
 */
import "dotenv/config";

import { createInterface } from "node:readline";

import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";

import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import { emailField, newPasswordField, text } from "../src/lib/validations/common";

const reset = process.argv.includes("--reset");

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Suppress echo of typed characters.
      const rlAny = rl as unknown as { _writeToOutput: (s: string) => void };
      rlAny._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(s);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    console.error(`✖ ${parsed.error.issues[0]?.message ?? "Invalid value"}`);
    process.exit(1);
  }
  return parsed.data;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Configure .env first.");

  console.log(reset ? "\nReset an Admin password\n" : "\nCreate a JI VendorHub Admin account\n");

  const email = check(emailField, process.env.ADMIN_EMAIL ?? (await ask("Admin email: ")));
  const name = reset ? "" : check(text("Name", 80, 2), process.env.ADMIN_NAME ?? (await ask("Full name: ")));

  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    password = await ask("Password (min 10 chars, letters + numbers): ", true);
    const confirm = await ask("Confirm password: ", true);
    if (password !== confirm) {
      console.error("✖ Passwords do not match.");
      process.exit(1);
    }
  }
  check(newPasswordField, password);

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const existing = await db.user.findUnique({ where: { email }, select: { id: true, role: true } });

    if (reset) {
      if (!existing || existing.role !== "ADMIN") {
        console.error("✖ No Admin account exists with that email.");
        process.exit(1);
      }
      await db.user.update({
        where: { id: existing.id },
        data: { passwordHash: await hashPassword(password), failedLoginAttempts: 0, lockedUntil: null },
      });
      await db.session.deleteMany({ where: { userId: existing.id } });
      await db.auditLog.create({
        data: {
          actorId: null,
          action: "PASSWORD_CHANGED",
          entityType: "User",
          entityId: existing.id,
          summary: "Admin password reset from the command line",
        },
      });
      console.log(`✔ Password reset for ${email}. All existing sessions were signed out.`);
      return;
    }

    if (existing) {
      console.error("✖ An account with this email already exists. Use --reset to change an Admin password.");
      process.exit(1);
    }

    const admin = await db.user.create({
      data: { email, name, role: "ADMIN", passwordHash: await hashPassword(password) },
      select: { id: true },
    });
    await db.auditLog.create({
      data: {
        actorId: null,
        action: "ADMIN_CREATED",
        entityType: "User",
        entityId: admin.id,
        summary: `Admin account created for ${name}`,
      },
    });
    console.log(`✔ Admin account created for ${email}. You can now sign in.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
