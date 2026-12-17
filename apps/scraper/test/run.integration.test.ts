import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import type { SafeClient, SafeResponse } from "@redmarket/net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ldlc } from "../src/adapters/merchants/ldlc.ts";
import { rueducommerce } from "../src/adapters/merchants/rueducommerce.ts";
import { runMerchant } from "../src/run/merchant.ts";
import { fixture } from "./helpers.ts";
import { integrationEnabled, randomEan, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;

const response = (status: number, body: string): SafeResponse => ({
  status,
  url: "https://www.ldlc.com/",
  headers: new Headers(),
  body: new TextEncoder().encode(body),
  text: () => body,
});

const tag = randomBytes(4).toString("hex");
const EAN = randomEan();
const log = { info: () => undefined, error: () => undefined };
const sleep = async () => undefined;

const ldlcTest = { ...ldlc, slug: `t${tag}a` };
const rdcTest = { ...rueducommerce, slug: `t${tag}b` };

run("passage complet d'un marchand", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;

  const slugs = [ldlcTest.slug, rdcTest.slug];

  const cleanup = async () => {
    await owner.query(
      "delete from product where id in (select product_id from offer where merchant_id in (select id from merchant where slug = any($1)))",
      [slugs],
    );
    await owner.query(
      "delete from offer where merchant_id in (select id from merchant where slug = any($1))",
      [slugs],
    );
    await owner.query(
      "delete from product where id in (select product_id from product_identifier where value = $1)",
      [EAN],
    );
    await owner.query("delete from merchant where slug = any($1)", [slugs]);
  };

  beforeAll(async () => {
    await cleanup();
    await owner.query(
      "insert into merchant (slug, name, country, enabled) values ($1, 'Test A', 'FR', true), ($2, 'Test B', 'FR', true)",
      slugs,
    );
  });

  afterAll(async () => {
    await cleanup();
    await ownerDb.close();
    await scraper.close();
  });

  it("insère les offres, rapproche les fiches par EAN et respecte le budget", async () => {
    const requested: string[] = [];
    const client = {
      get: async (url: string) => {
        requested.push(url);
        if (url.endsWith("/robots.txt")) return response(200, "User-agent: *\nDisallow: /compte\n");
        if (url.includes("/fiche/")) {
          return response(
            200,
            `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", gtin13: EAN, mpn: "REF-1" })}</script>`,
          );
        }
        const category = ldlc.lists.find((list) => list.url === url)?.category;
        return response(200, fixture(`ldlc-${category}.html`));
      },
      close: async () => undefined,
    } as unknown as SafeClient;

    const summary = await runMerchant(ldlcTest, {
      db: scraper.db,
      client,
      log,
      spacingMs: 0,
      budget: 10,
      sleep,
    });
    expect(summary).toMatchObject({
      status: "ok",
      offers: 144,
      created: 144,
      detailPages: 6,
      matched: 6,
    });
    expect(summary.requests).toBe(10);
    expect(requested.filter((url) => url.includes("/fiche/"))).toHaveLength(6);
    const rows = await owner.query(
      "select count(*)::int as n from offer where merchant_id = (select id from merchant where slug = $1)",
      [ldlcTest.slug],
    );
    expect(rows.rows[0].n).toBe(144);
    const products = await owner.query(
      "select count(distinct product_id)::int as n, count(*) filter (where product_id is null)::int as orphans from offer where merchant_id = (select id from merchant where slug = $1)",
      [ldlcTest.slug],
    );
    expect(products.rows[0]).toEqual({ n: 139, orphans: 0 });
    const merchant = await owner.query(
      "select status, last_success_at from merchant where slug = $1",
      [ldlcTest.slug],
    );
    expect(merchant.rows[0].status).toBe("ok");
    expect(merchant.rows[0].last_success_at).not.toBeNull();
  });

  it("désactive le marchand sur un 403, sans nouvel essai", async () => {
    let calls = 0;
    const client = {
      get: async () => {
        calls += 1;
        return response(403, "Forbidden");
      },
      close: async () => undefined,
    } as unknown as SafeClient;
    const summary = await runMerchant(rdcTest, {
      db: scraper.db,
      client,
      log,
      spacingMs: 0,
      budget: 10,
      sleep,
    });
    expect(summary).toMatchObject({ status: "blocked", reason: "HTTP 403" });
    expect(calls).toBe(1);
    const row = await owner.query("select status, last_error from merchant where slug = $1", [
      rdcTest.slug,
    ]);
    expect(row.rows[0].status).toBe("disabled");
    expect(row.rows[0].last_error).toContain("403");
    const again = await runMerchant(rdcTest, {
      db: scraper.db,
      client,
      log,
      spacingMs: 0,
      budget: 10,
      sleep,
    });
    expect(again.status).toBe("skipped");
    expect(calls).toBe(1);
  });

  it("désactive le marchand sur une page de challenge", async () => {
    const client = {
      get: async () => response(200, "<html><head><title>Just a moment...</title></head></html>"),
      close: async () => undefined,
    } as unknown as SafeClient;
    await owner.query("update merchant set status = 'ok' where slug = $1", [rdcTest.slug]);
    const summary = await runMerchant(rdcTest, {
      db: scraper.db,
      client,
      log,
      spacingMs: 0,
      budget: 10,
      sleep,
    });
    expect(summary).toMatchObject({ status: "blocked", reason: "challenge Cloudflare" });
  });
});
