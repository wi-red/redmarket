import type { Database } from "@redmarket/db";
import { securityEvent } from "@redmarket/db";
import { hmacHex } from "../lib/hmac.ts";

export type SecurityEventType = (typeof securityEvent.$inferInsert)["type"];

export function createSecurityEvents(
  db: Database,
  ipHmacKey: string,
  onError: (error: unknown) => void,
) {
  return async function record(input: {
    type: SecurityEventType;
    userId?: string | null;
    ip?: string | null;
  }): Promise<void> {
    try {
      await db.insert(securityEvent).values({
        type: input.type,
        userId: input.userId ?? null,
        ipHash: input.ip ? hmacHex(ipHmacKey, input.ip) : null,
      });
    } catch (error) {
      onError(error);
    }
  };
}

export type RecordSecurityEvent = ReturnType<typeof createSecurityEvents>;
