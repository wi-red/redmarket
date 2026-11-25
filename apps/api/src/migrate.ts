import { runMigrations } from "@redmarket/db/migrate";

try {
  await runMigrations();
  console.log("Migrations appliquées");
} catch (error) {
  console.error(error instanceof Error ? error.message : "migration impossible");
  process.exit(1);
}
