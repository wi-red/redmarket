import type { Database } from "@redmarket/db";
import { account, emailTokenUse, securityEvent, session, user, verification } from "@redmarket/db";
import type { MaintenanceJob } from "@redmarket/queue";
import { and, eq, lt, sql } from "drizzle-orm";

const DAY_MS = 86_400_000;

export function createMaintenance(db: Database) {
  return async function run(task: MaintenanceJob["task"], now = new Date()): Promise<number> {
    switch (task) {
      case "purge_security_events": {
        const rows = await db
          .delete(securityEvent)
          .where(lt(securityEvent.createdAt, new Date(now.getTime() - 90 * DAY_MS)))
          .returning({ id: securityEvent.id });
        return rows.length;
      }
      case "purge_verifications": {
        const rows = await db
          .delete(verification)
          .where(lt(verification.expiresAt, now))
          .returning({ id: verification.id });
        return rows.length;
      }
      case "purge_sessions": {
        const rows = await db
          .delete(session)
          .where(lt(session.expiresAt, now))
          .returning({ id: session.id });
        return rows.length;
      }
      case "purge_email_token_use": {
        const rows = await db
          .delete(emailTokenUse)
          .where(lt(emailTokenUse.expiresAt, now))
          .returning({ id: emailTokenUse.tokenFingerprint });
        return rows.length;
      }
      case "purge_unverified_accounts": {
        const rows = await db
          .delete(user)
          .where(
            and(
              eq(user.emailVerified, false),
              lt(user.createdAt, new Date(now.getTime() - 7 * DAY_MS)),
              sql`not exists (select 1 from ${account} where ${account.userId} = ${user.id} and ${account.providerId} <> 'credential')`,
            ),
          )
          .returning({ id: user.id });
        return rows.length;
      }
    }
  };
}

export const MAINTENANCE_SCHEDULE: Record<MaintenanceJob["task"], string> = {
  purge_security_events: "15 3 * * *",
  purge_verifications: "30 * * * *",
  purge_sessions: "45 3 * * *",
  purge_email_token_use: "0 4 * * *",
  purge_unverified_accounts: "15 4 * * *",
};
