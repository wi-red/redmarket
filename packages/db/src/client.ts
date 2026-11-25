import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.ts";

export type DbRole = "migrator" | "api" | "scraper" | "alerts";

const ROLE_KEYS: Record<DbRole, string> = {
  migrator: "DATABASE_URL_MIGRATOR",
  api: "DATABASE_URL_API",
  scraper: "DATABASE_URL_SCRAPER",
  alerts: "DATABASE_URL_ALERTS",
};

export type CreateDbOptions = {
  max?: number;
  applicationName?: string;
};

export function createDbFromUrl(url: string, options: CreateDbOptions = {}) {
  const pool = new Pool({
    connectionString: url,
    max: options.max ?? 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    application_name: options.applicationName,
  });
  const db = drizzle({ client: pool, schema, casing: "snake_case" });
  return { db, pool, close: () => pool.end() };
}

export function createDb(
  role: DbRole,
  env: Record<string, string | undefined> = process.env,
  options: CreateDbOptions = {},
) {
  const key = ROLE_KEYS[role];
  const url = env[key];
  if (!url) {
    throw new Error(`${key} manquant`);
  }
  if (new URL(url).username !== `redmarket_${role}`) {
    throw new Error(`${key} : le rôle doit être redmarket_${role}`);
  }
  return createDbFromUrl(url, { applicationName: `redmarket-${role}`, ...options });
}

export type Database = ReturnType<typeof createDbFromUrl>["db"];
