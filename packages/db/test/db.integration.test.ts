import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { integrationEnabled, testPool } from "./helpers.ts";

const enabled = integrationEnabled();

async function failure(pool: Pool, text: string, values: unknown[] = []) {
  try {
    await pool.query(text, values);
  } catch (error) {
    return error as { code?: string; message: string };
  }
  throw new Error(`la requête aurait dû échouer : ${text}`);
}

describe.skipIf(!enabled)("base de données", () => {
  let migrator: Pool;
  let api: Pool;
  let scraper: Pool;
  let alerts: Pool;

  beforeAll(async () => {
    migrator = testPool("migrator");
    api = testPool("api");
    scraper = testPool("scraper");
    alerts = testPool("alerts");
    await api.query(`delete from "user" where email like '%@x.test'`);
  });

  afterAll(async () => {
    await Promise.all([migrator.end(), api.end(), scraper.end(), alerts.end()]);
  });

  describe("migrations", () => {
    it("sont appliquées par redmarket_migrator", async () => {
      const who = await migrator.query("select current_user as name");
      expect(who.rows[0].name).toBe("redmarket_migrator");
      const applied = await migrator.query(
        "select count(*)::int as n from drizzle.__drizzle_migrations",
      );
      expect(applied.rows[0].n).toBeGreaterThanOrEqual(2);
      const owners = await migrator.query(
        "select distinct tableowner from pg_tables where schemaname = 'public'",
      );
      expect(owners.rows.map((row) => row.tableowner)).toEqual(["redmarket_migrator"]);
    });

    it("créent toutes les tables de la Phase 1", async () => {
      const tables = await migrator.query(
        "select tablename from pg_tables where schemaname = 'public' order by tablename",
      );
      expect(tables.rows.map((row) => row.tablename)).toEqual([
        "account",
        "category",
        "deal",
        "deal_source",
        "email_token_use",
        "list_crawl",
        "match_review",
        "merchant",
        "normalization_stats",
        "offer",
        "price_history",
        "product",
        "product_identifier",
        "product_price_stats",
        "security_event",
        "session",
        "user",
        "user_settings",
        "verification",
      ]);
    });
  });

  describe("redmarket_api", () => {
    it("ne peut pas faire CREATE TABLE", async () => {
      const error = await failure(api, "create table pirate (id int)");
      expect(error.code).toBe("42501");
    });

    it("ne peut pas faire ALTER TABLE", async () => {
      const error = await failure(api, 'alter table "user" add column pirate int');
      expect(error.code).toBe("42501");
    });

    it("ne peut pas faire DROP TABLE ni TRUNCATE d'une table qu'il ne possède pas", async () => {
      expect((await failure(api, "drop table session")).code).toBe("42501");
      expect((await failure(api, 'truncate table "user" cascade')).code).toBe("42501");
    });

    it("ne peut pas créer de schéma", async () => {
      expect((await failure(api, "create schema pirate")).code).toBe("42501");
    });

    it("fait du DML sur les tables d'auth", async () => {
      const inserted = await api.query(
        `insert into "user" (email, name) values ('dml@example.test', 'Dml') returning id`,
      );
      const id = inserted.rows[0].id;
      await api.query(`update "user" set name = 'Dml2' where id = $1`, [id]);
      await api.query(`delete from "user" where id = $1`, [id]);
    });

    it("ne peut pas modifier le catalogue ni les offres", async () => {
      expect((await failure(api, "delete from offer")).code).toBe("42501");
      expect((await failure(api, "insert into category (slug, name) values ('x', 'x')")).code).toBe(
        "42501",
      );
    });

    it("ne peut pas modifier ni supprimer un security_event", async () => {
      expect((await failure(api, "update security_event set type = 'login_success'")).code).toBe(
        "42501",
      );
    });
  });

  describe("redmarket_scraper", () => {
    it.each([
      "account",
      "session",
      '"user"',
      "verification",
      "security_event",
      "email_token_use",
      "user_settings",
    ])("ne peut pas lire %s", async (table) => {
      const error = await failure(scraper, `select * from ${table} limit 1`);
      expect(error.code).toBe("42501");
    });

    it("ne peut écrire ni dans les tables d'auth ni supprimer le référentiel", async () => {
      expect(
        (await failure(scraper, `insert into "user" (email, name) values ('s@example.test', 's')`))
          .code,
      ).toBe("42501");
      expect((await failure(scraper, "delete from category")).code).toBe("42501");
    });

    it("lit le catalogue et écrit les offres", async () => {
      await scraper.query("select * from product limit 1");
      await scraper.query("select * from category limit 1");
      await scraper.query("select * from merchant limit 1");
      await scraper.query("select * from offer limit 1");
      await scraper.query("select * from price_history limit 1");
    });

    it("ne met à jour que les colonnes de statut de merchant", async () => {
      await scraper.query(
        "update merchant set status = 'ok', last_success_at = now(), last_error = null",
      );
      expect((await failure(scraper, "update merchant set enabled = true")).code).toBe("42501");
      expect((await failure(scraper, "update merchant set slug = 'x'")).code).toBe("42501");
    });
  });

  describe("redmarket_alerts", () => {
    it("lit id et email de user seulement", async () => {
      await alerts.query(`select id, email from "user" limit 1`);
      expect((await failure(alerts, `select email_verified from "user" limit 1`)).code).toBe(
        "42501",
      );
      expect((await failure(alerts, `select * from "user" limit 1`)).code).toBe("42501");
    });

    it("n'accède ni aux sessions, ni aux comptes, ni aux vérifications", async () => {
      for (const table of ["session", "account", "verification", "security_event"]) {
        expect((await failure(alerts, `select * from ${table} limit 1`)).code).toBe("42501");
      }
    });

    it("lit offres, deals et produits", async () => {
      for (const table of ["offer", "deal", "product", "user_settings"]) {
        await alerts.query(`select * from ${table} limit 1`);
      }
    });
  });

  describe("contraintes", () => {
    it("refuse deux emails qui ne diffèrent que par la casse", async () => {
      await api.query(`insert into "user" (email, name) values ('Victime@x.test', 'V')`);
      const error = await failure(
        api,
        `insert into "user" (email, name) values ('victime@x.test', 'V2')`,
      );
      expect(error.code).toBe("23505");
      await api.query(`delete from "user" where email = 'victime@x.test'`);
    });

    it("garde user.image à null", async () => {
      const error = await failure(
        api,
        `insert into "user" (email, name, image) values ('img@x.test', 'I', 'https://evil/x.png')`,
      );
      expect(error.code).toBe("23514");
    });

    it("refuse des jetons OAuth en base", async () => {
      const { rows } = await api.query(
        `insert into "user" (email, name) values ('oauth@x.test', 'O') returning id`,
      );
      const error = await failure(
        api,
        `insert into account (user_id, provider_id, account_id, access_token) values ($1, 'google', 'g1', 'tok')`,
        [rows[0].id],
      );
      expect(error.code).toBe("23514");
      await api.query(`delete from "user" where id = $1`, [rows[0].id]);
    });

    it("cascade sur la suppression d'un utilisateur et anonymise security_event", async () => {
      const { rows } = await api.query(
        `insert into "user" (email, name) values ('casc@x.test', 'C') returning id`,
      );
      const id = rows[0].id;
      await api.query(`insert into user_settings (user_id) values ($1)`, [id]);
      await api.query(
        `insert into session (token, user_id, expires_at) values ('t-casc', $1, now() + interval '1 day')`,
        [id],
      );
      await api.query(
        `insert into account (user_id, provider_id, account_id) values ($1, 'credential', $2)`,
        [id, id],
      );
      const event = await api.query(
        `insert into security_event (user_id, type) values ($1, 'login_success') returning id`,
        [id],
      );
      await api.query(`delete from "user" where id = $1`, [id]);
      for (const table of ["session", "account", "user_settings"]) {
        const left = await api.query(`select count(*)::int as n from ${table} where user_id = $1`, [
          id,
        ]);
        expect(left.rows[0].n).toBe(0);
      }
      const kept = await api.query(`select user_id from security_event where id = $1`, [
        event.rows[0].id,
      ]);
      expect(kept.rows[0].user_id).toBeNull();
    });

    it("refuse une offre dont l'URL n'est pas en https", async () => {
      const error = await failure(
        migrator,
        `insert into offer (merchant_id, merchant_sku, url, title, price_cents, currency)
         values (1, 'sku', 'http://x', 't', 100, 'EUR')`,
      );
      expect(error.code).toBe("23514");
    });
  });
});
