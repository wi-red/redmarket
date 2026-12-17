import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import type { SafeClient, SafeResponse } from "@redmarket/net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cdiscount } from "../src/adapters/merchants/cdiscount.ts";
import { clearRobotsCache } from "../src/fetcher.ts";
import { noPacer } from "../src/pacer.ts";
import { createCrawler } from "../src/run/crawler.ts";
import { fixture } from "./helpers.ts";
import { integrationEnabled, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;
const tag = randomBytes(4).toString("hex");
const adapter = { ...cdiscount, lists: cdiscount.lists.slice(0, 3), slug: `t${tag}c` };
const log = { info: () => undefined, error: () => undefined };

const response = (body: string): SafeResponse => ({
  status: 200,
  url: "https://www.cdiscount.com/",
  headers: new Headers(),
  body: new TextEncoder().encode(body),
  text: () => body,
});

run("cdiscount : offres sans produit tant que la fiche n'est pas lue", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;

  const cleanup = async () => {
    await owner.query(
      "delete from product where id in (select product_id from offer where merchant_id in (select id from merchant where slug = $1))",
      [adapter.slug],
    );
    await owner.query(
      "delete from offer where merchant_id in (select id from merchant where slug = $1)",
      [adapter.slug],
    );
    await owner.query("delete from merchant where slug = $1", [adapter.slug]);
  };

  beforeAll(async () => {
    await cleanup();
    await owner.query(
      "insert into merchant (slug, name, country, enabled) values ($1, 'Test C', 'FR', true)",
      [adapter.slug],
    );
  });

  afterAll(async () => {
    await cleanup();
    await ownerDb.close();
    await scraper.close();
  });

  it("une fiche vendue par Cdiscount crée le produit, une fiche tierce écarte l'offre", async () => {
    const direct = fixture("cdiscount-fiche-direct.html");
    const third = fixture("cdiscount-fiche-marketplace.html");
    const client = {
      get: async (url: string) => {
        if (url.endsWith("/robots.txt")) return response("User-agent: *\nDisallow: /compte\n");
        const list = cdiscount.lists.find((entry) => entry.url === url);
        if (list) return response(fixture(`cdiscount-${list.category}.html`));
        return response(url.includes("gig1750179508937") ? direct : third);
      },
      close: async () => undefined,
    } as unknown as SafeClient;
    clearRobotsCache();
    const crawler = createCrawler(adapter, {
      db: scraper.db,
      client,
      log,
      pacer: noPacer,
      now: () => Date.now() + 24 * 3_600_000,
    });
    for (let i = 0; i < 3; i++) expect((await crawler.step()).kind).toBe("list");

    const count = async (where: string) =>
      Number(
        (
          await owner.query(
            `select count(*)::int as n from offer where merchant_id = (select id from merchant where slug = $1) ${where}`,
            [adapter.slug],
          )
        ).rows[0].n,
      );
    expect(await count("")).toBeGreaterThan(100);
    expect(await count("and product_id is not null")).toBe(0);

    await owner.query(
      "update offer set detail_checked_at = now() where merchant_id = (select id from merchant where slug = $1) and merchant_sku not in ('gig1750179508937', 'asr1738840922979')",
      [adapter.slug],
    );
    const steps = [await crawler.step(), await crawler.step()];
    expect(steps.every((step) => step.kind === "detail")).toBe(true);

    const rows = await owner.query(
      "select merchant_sku, product_id, marketplace from offer where merchant_id = (select id from merchant where slug = $1) and merchant_sku in ('gig1750179508937', 'asr1738840922979') order by merchant_sku",
      [adapter.slug],
    );
    const bySku = Object.fromEntries(rows.rows.map((row) => [row.merchant_sku, row]));
    expect(bySku.gig1750179508937.product_id).not.toBeNull();
    expect(bySku.gig1750179508937.marketplace).toBe(false);
    expect(bySku.asr1738840922979.product_id).toBeNull();
    expect(bySku.asr1738840922979.marketplace).toBe(true);

    const ean = await owner.query(
      "select count(*)::int as n from product_identifier where value = '4719331355760' and product_id = $1",
      [bySku.gig1750179508937.product_id],
    );
    expect(ean.rows[0].n).toBe(1);
  });
});
