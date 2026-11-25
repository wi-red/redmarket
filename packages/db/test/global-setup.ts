import { runMigrations } from "../src/migrate.ts";
import { integrationEnabled, resetDatabase, testEnv, testPool } from "./helpers.ts";

export default async function setup() {
  if (!integrationEnabled()) {
    return;
  }
  const pool = testPool("migrator");
  try {
    await resetDatabase(pool);
  } finally {
    await pool.end();
  }
  await runMigrations({ NODE_ENV: "test", ...testEnv() });
}
