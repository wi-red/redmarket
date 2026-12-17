import { runMigrations } from "@redmarket/db/migrate";
import { integrationEnabled, testUrl } from "../integration.ts";

export default async function setup() {
  if (!integrationEnabled()) return;
  await runMigrations({
    NODE_ENV: "test",
    DATABASE_URL_MIGRATOR: testUrl("DATABASE_URL_MIGRATOR") as string,
  });
}
