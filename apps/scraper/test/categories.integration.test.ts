import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import type { SafeClient, SafeResponse } from "@redmarket/net";
import { afterAll, describe, expect, it } from "vitest";
import type { MerchantAdapter } from "../src/adapters/types.ts";
import { clearRobotsCache } from "../src/fetcher.ts";
import { noPacer } from "../src/pacer.ts";
import { createCrawler } from "../src/run/crawler.ts";
import { integrationEnabled, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;
const tag = randomBytes(4).toString("hex");
const HOST = "www.example.test";
const log = { info: () => undefined, error: () => undefined };

const response = (body: string): SafeResponse => ({
  status: 200,
  url: `https://${HOST}/`,
  headers: new Headers(),
  body: new TextEncoder().encode(body),
  text: () => body,
});

const TITLES = [
  `Corsair RM850x ${tag} 850W 80+ Gold Full modulaire ATX 3.1`,
  `Arctic Liquid Freezer ${tag} 360 A-RGB`,
  `Refroidisseur PC Portable ${tag} 17 pouces`,
  `Noctua NH-U12S ${tag} ventirad`,
];

const adapterFor = (slug: string): MerchantAdapter => ({
  slug,
  origin: `https://${HOST}`,
  hosts: [HOST],
  lists: [
    { category: "psu", url: `https://${HOST}/psu` },
    { category: "cooler", url: `https://${HOST}/cooler` },
  ],
  skuFromUrl: (url) => /\/p\/([A-Za-z0-9]+)$/.exec(url)?.[1],
  parseList: (html) =>
    html
      .split("\n")
      .filter(Boolean)
      .map((title, index) => ({
        sku: `${slug}S${html.length}I${index}`,
        title,
        url: `https://${HOST}/p/${slug}S${html.length}I${index}`,
        priceCents: 10000 + index,
        currency: "EUR",
        availability: "in_stock",
      })),
  parseDetail: () => ({}),
});

run("catégories issues des listes", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;
  const slug = `t${tag}c`;

  afterAll(async () => {
    await owner.query(
      "delete from product where id in (select product_id from offer where merchant_id in (select id from merchant where slug = $1))",
      [slug],
    );
    await owner.query(
      "delete from offer where merchant_id in (select id from merchant where slug = $1)",
      [slug],
    );
    await owner.query("delete from merchant where slug = $1", [slug]);
    await ownerDb.close();
    await scraper.close();
  });

  it("classe chaque offre et enregistre les caractéristiques", async () => {
    await owner.query(
      "insert into merchant (slug, name, country, enabled) values ($1, 'Test', 'FR', true)",
      [slug],
    );
    const client = {
      get: async (url: string) => {
        if (url.endsWith("/robots.txt")) return response("User-agent: *\nDisallow: /compte\n");
        if (url.includes("/p/")) return response("<html></html>");
        return response(url.endsWith("/psu") ? (TITLES[0] as string) : TITLES.slice(1).join("\n"));
      },
      close: async () => undefined,
    } as unknown as SafeClient;
    clearRobotsCache();
    const crawler = createCrawler(adapterFor(slug), {
      db: scraper.db,
      client,
      log,
      pacer: noPacer,
      now: () => Date.now() + 24 * 3_600_000,
    });
    for (let i = 0; i < 12; i++) await crawler.step();
    const rows = await owner.query(
      `select o.title, c.slug as category, p.specs from offer o
       join category c on c.id = o.category_id
       left join product p on p.id = o.product_id
       where o.merchant_id = (select id from merchant where slug = $1)`,
      [slug],
    );
    const byTitle = new Map(rows.rows.map((row) => [row.title as string, row]));
    expect(byTitle.get(TITLES[0] as string)).toMatchObject({
      category: "psu",
      specs: { watts: 850, certification: "gold", modular: "full", atxVersion: "3.1" },
    });
    expect(byTitle.get(TITLES[1] as string)).toMatchObject({
      category: "aio-cooler",
      specs: { radiatorMm: 360 },
    });
    expect(byTitle.get(TITLES[3] as string)?.category).toBe("cpu-air-cooler");
    expect(byTitle.has(TITLES[2] as string)).toBe(false);
  });
});
