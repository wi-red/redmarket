import { fileURLToPath } from "node:url";
import { loadEnv, migrateEnvSchema } from "@redmarket/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./client.ts";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../migrations", import.meta.url));

export const MIGRATION_LOCK_KEY = 7_265_100_001;

export async function runMigrations(env: Record<string, string | undefined> = process.env) {
  loadEnv(migrateEnvSchema, env);
  const { db, pool, close } = createDb("migrator", env, { max: 1 });
  let locked = false;
  try {
    await pool.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    locked = true;
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    locked = false;
    const released = await pool.query("select pg_advisory_unlock($1) as released", [
      MIGRATION_LOCK_KEY,
    ]);
    if (released.rows[0]?.released !== true) {
      throw new Error("verrou de migration perdu : la connexion a changé pendant la migration");
    }
  } finally {
    if (locked) {
      await pool.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => {});
    }
    await close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrations();
  console.log("Migrations appliquées");
}
