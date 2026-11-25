import { Pool } from "pg";

export const TEST_DATABASE = "redmarket_test";

const ROLE_KEYS = {
  migrator: "DATABASE_URL_MIGRATOR",
  api: "DATABASE_URL_API",
  scraper: "DATABASE_URL_SCRAPER",
  alerts: "DATABASE_URL_ALERTS",
} as const;

export type TestRole = keyof typeof ROLE_KEYS;

export function testUrl(role: TestRole, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const source = env[ROLE_KEYS[role]];
  if (!source) {
    return undefined;
  }
  const url = new URL(source);
  url.pathname = `/${TEST_DATABASE}`;
  return url.toString();
}

export function integrationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (Object.keys(ROLE_KEYS) as TestRole[]).every((role) => testUrl(role, env) !== undefined);
}

export function testEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const result: Record<string, string> = {};
  for (const role of Object.keys(ROLE_KEYS) as TestRole[]) {
    const url = testUrl(role, env);
    if (url) {
      result[ROLE_KEYS[role]] = url;
    }
  }
  return result;
}

export function testPool(role: TestRole): Pool {
  const url = testUrl(role);
  if (!url) {
    throw new Error(`URL de test absente pour ${role}`);
  }
  return new Pool({ connectionString: url, max: 2 });
}

export async function resetDatabase(pool: Pool): Promise<void> {
  await pool.query(`
    do $$
    declare r record;
    begin
      for r in select tablename from pg_tables where schemaname = 'public' and tableowner = current_user loop
        execute format('drop table if exists public.%I cascade', r.tablename);
      end loop;
      for r in
        select t.typname from pg_type t
        join pg_namespace n on n.oid = t.typnamespace
        where n.nspname = 'public' and t.typtype = 'e'
      loop
        execute format('drop type if exists public.%I cascade', r.typname);
      end loop;
    end $$;
    drop schema if exists drizzle cascade;
  `);
}
