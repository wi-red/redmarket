import { describe, expect, it } from "vitest";
import { MIGRATION_LOCK_KEY, runMigrations } from "../src/migrate.ts";
import { integrationEnabled, testEnv, testPool } from "./helpers.ts";

const enabled = integrationEnabled();

describe.skipIf(!enabled)("verrou de migration", () => {
  const env = () => ({ NODE_ENV: "test", ...testEnv() });

  it("des migrations simultanées réussissent toutes", async () => {
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => runMigrations(env())));
    expect(results.map((result) => result.status)).toEqual(Array(6).fill("fulfilled"));
  });

  it("attend le verrou tenu par une autre session puis se termine", async () => {
    const holder = testPool("migrator");
    const probe = testPool("migrator");
    const client = await holder.connect();
    try {
      await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
      let done = false;
      const run = runMigrations(env()).then(() => {
        done = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(done).toBe(false);
      const waiting = await probe.query(
        "select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted",
      );
      expect(waiting.rows[0].n).toBeGreaterThanOrEqual(1);
      await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]);
      await run;
      expect(done).toBe(true);
    } finally {
      client.release();
      await Promise.all([holder.end(), probe.end()]);
    }
  });
});
