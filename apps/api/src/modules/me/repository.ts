import type { Database } from "@redmarket/db";
import { account, session, user, userSettings } from "@redmarket/db";
import { and, eq } from "drizzle-orm";

export function createMeRepository(db: Database) {
  return {
    async findUser(userId: string) {
      const rows = await db.select().from(user).where(eq(user.id, userId)).limit(1);
      return rows[0];
    },
    async findSettings(userId: string) {
      const rows = await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      return rows[0];
    },
    async upsertSettings(
      userId: string,
      values: { emailNotifications?: boolean; pushNotifications?: boolean },
    ) {
      const rows = await db
        .insert(userSettings)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: userSettings.userId, set: values })
        .returning();
      return rows[0];
    },
    async listAccounts(userId: string) {
      return db
        .select({
          providerId: account.providerId,
          createdAt: account.createdAt,
          hasPassword: account.password,
        })
        .from(account)
        .where(eq(account.userId, userId));
    },
    async listSessions(userId: string) {
      return db
        .select({
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
          userAgent: session.userAgent,
        })
        .from(session)
        .where(eq(session.userId, userId));
    },
    async hasPassword(userId: string) {
      const rows = await db
        .select({ password: account.password })
        .from(account)
        .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
        .limit(1);
      return Boolean(rows[0]?.password);
    },
  };
}

export type MeRepository = ReturnType<typeof createMeRepository>;
