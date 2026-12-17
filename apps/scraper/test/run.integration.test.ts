import { createDbFromUrl } from "@redmarket/db";
import type { SafeClient, SafeResponse } from "@redmarket/net";
import { afterAll, describe, expect, it } from "vitest";
import { ldlc } from "../src/adapters/merchants/ldlc.ts";
import { rueducommerce } from "../src/adapters/merchants/rueducommerce.ts";
import { runMerchant } from "../src/run/merchant.ts";
import { fixture } from "./helpers.ts";
import { integrationEnabled, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;

const response = (status: number, body: string): SafeResponse => ({
  status,
  url: "https://www.ldlc.com/",
  headers: new Headers(),
  body: new TextEncoder().encode(body),
  text: () => body,
});

const log = { info: () => undefined, error: () => undefined };
const sleep = async () => undefined;

run("passage complet d'un marchand", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;

  afterAll(async () => {
    await owner.query(
      "update merchant set status = 'ok', last_error = null where slug in ('ldlc', 'rueducommerce')",
    );
    await owner.query(
      "delete from offer where merchant_id = (select id from merchant where slug = 'ldlc')",
    );
    await owner.query(
      "delete from product where id in (select product_id from product_identifier where value = '4006381333931')",
    );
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
            `<script type="application/ld+json">${JSON.stringify({ "@type": "Product", gtin13: "4006381333931", mpn: "REF-1" })}</script>`,
          );
        }
        const category = ldlc.lists.find((list) => list.url === url)?.category;
        return response(200, fixture(`ldlc-${category}.html`));
      },
      close: async () => undefined,
    } as unknown as SafeClient;

    const summary = await runMerchant(ldlc, {
      db: scraper.db,
      client,
      log,
      spacingMs: 0,
      budget: 10,
      sleep,
    });
    expect(summary).toMatchObject({ status: "ok", offers: 144, detailPages: 6, matched: 6 });
    expect(summary.requests).toBe(10);
    expect(requested.filter((url) => url.includes("/fiche/"))).toHaveLength(6);
    const rows = await owner.query(
      "select count(*)::int as n from offer where merchant_id = (select id from merchant where slug = 'ldlc')",
    );
    expect(rows.rows[0].n).toBe(144);
    const merchant = await owner.query(
      "select status, last_success_at from merchant where slug = 'ldlc'",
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
    const summary = await runMerchant(rueducommerce, {
      db: scraper.db,
      client,
      log,
      spacingMs: 0,
      budget: 10,
      sleep,
    });
    expect(summary).toMatchObject({ status: "blocked", reason: "HTTP 403" });
    expect(calls).toBe(1);
    const row = await owner.query(
      "select status, last_error from merchant where slug = 'rueducommerce'",
    );
    expect(row.rows[0].status).toBe("disabled");
    expect(row.rows[0].last_error).toContain("403");
    const again = await runMerchant(rueducommerce, {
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
    await owner.query("update merchant set status = 'ok' where slug = 'rueducommerce'");
    const summary = await runMerchant(rueducommerce, {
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
