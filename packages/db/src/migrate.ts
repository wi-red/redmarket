import { fileURLToPath } from "node:url";
import { loadEnv, migrateEnvSchema } from "@redmarket/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./client.ts";

export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../migrations", import.meta.url));

export async function runMigrations(env: Record<string, string | undefined> = process.env) {
  loadEnv(migrateEnvSchema, env);
  const { db, close } = createDb("migrator", env, { max: 1 });
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrations();
  console.log("Migrations appliquées");
}
