import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Offer, rawOfferSchema } from "../src/extract/types.ts";
import { extractSpecs } from "../src/normalize/specs.ts";
import {
  categoryIds,
  linkOffer,
  loadMerchant,
  recomputeStats,
  resolveProduct,
  upsertOffers,
} from "../src/store/catalog.ts";
import { integrationEnabled, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;
const tag = randomBytes(4).toString("hex");
const EAN = "4006381333931";

const make = (sku: string, price: number, availability: Offer["availability"] = "in_stock") =>
  rawOfferSchema.parse({
    sku: `T${tag}${sku}`,
    title: `TestBrand GeForce RTX 5070 ${tag} 12 Go`,
    url: `https://www.ldlc.com/fiche/T${tag}${sku}.html`,
    priceCents: price,
    currency: "EUR",
    availability,
  });

run("stockage des offres et rapprochement", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;
  let ldlcId = 0;
  let topachatId = 0;
  let gpuId = 0;

  beforeAll(async () => {
    ldlcId = (await loadMerchant(scraper.db, "ldlc"))?.id as number;
    topachatId = (await loadMerchant(scraper.db, "topachat"))?.id as number;
    gpuId = (await categoryIds(scraper.db)).get("gpu") as number;
  });

  afterAll(async () => {
    await owner.query("delete from offer where merchant_sku like $1", [`T${tag}%`]);
    await owner.query("delete from product where brand = 'TestBrand' and model like $1", [
      `%${tag}%`,
    ]);
    await ownerDb.close();
    await scraper.close();
  });

  it("les données de référence du lot 1 existent", async () => {
    expect(ldlcId).toBeGreaterThan(0);
    expect(topachatId).toBeGreaterThan(0);
    expect(gpuId).toBeGreaterThan(0);
  });

  it("rapproche deux marchands sur le même EAN et calcule les statistiques", async () => {
    const a = make("A", 60000);
    const b = make("B", 55000);
    const [storedA] = await upsertOffers(scraper.db, ldlcId, [a]);
    const [storedB] = await upsertOffers(scraper.db, topachatId, [b]);
    const input = {
      category: "gpu" as const,
      categoryId: gpuId,
      title: a.title,
      brand: "TestBrand",
      ean: EAN,
      specs: extractSpecs("gpu", a.title),
    };
    const first = await resolveProduct(scraper.db, input);
    const second = await resolveProduct(scraper.db, { ...input, title: b.title });
    expect(first?.method).toBe("ean");
    expect(second?.productId).toBe(first?.productId);
    await linkOffer(scraper.db, storedA?.id as string, first as never);
    await linkOffer(scraper.db, storedB?.id as string, second as never);
    await recomputeStats(scraper.db, [first?.productId as string]);

    const stats = await owner.query(
      "select best_price_cents, best_offer_id, min30d_cents, avg30d_cents from product_price_stats where product_id = $1",
      [first?.productId],
    );
    expect(stats.rows[0]).toMatchObject({
      best_price_cents: 55000,
      best_offer_id: storedB?.id,
      min30d_cents: 55000,
    });
    expect(stats.rows[0].avg30d_cents).toBe(57500);

    const specs = await owner.query("select specs, brand from product where id = $1", [
      first?.productId,
    ]);
    expect(specs.rows[0].specs).toMatchObject({ chipModel: "RTX 5070", memoryGb: 12 });
  });

  it("sans EAN ni MPN avec marque, l'offre reste non rapprochée", async () => {
    const offer = make("C", 40000);
    expect(
      await resolveProduct(scraper.db, {
        category: "gpu",
        categoryId: gpuId,
        title: offer.title,
        specs: {},
      }),
    ).toBeNull();
  });

  it("rapproche par MPN et marque seulement", async () => {
    const mpn = `MPN-${tag}`;
    const base = { category: "gpu" as const, categoryId: gpuId, specs: {}, mpn };
    const created = await resolveProduct(scraper.db, {
      ...base,
      title: `Zed ${tag} A`,
      brand: "TestBrand",
    });
    const same = await resolveProduct(scraper.db, {
      ...base,
      title: `Zed ${tag} B`,
      brand: "testbrand",
    });
    const other = await resolveProduct(scraper.db, {
      ...base,
      title: `Zed ${tag} C`,
      brand: "AutreMarque",
    });
    expect(same).toEqual({ productId: created?.productId, method: "mpn" });
    expect(other?.productId).not.toBe(created?.productId);
    await owner.query("delete from product where model like $1", [`Zed ${tag}%`]);
  });

  it("point d'historique à chaque changement et au moins un par jour", async () => {
    const offer = make("D", 30000);
    const [stored] = await upsertOffers(scraper.db, ldlcId, [offer]);
    const count = async () =>
      Number(
        (
          await owner.query("select count(*)::int as n from price_history where offer_id = $1", [
            stored?.id,
          ])
        ).rows[0].n,
      );
    expect(await count()).toBe(1);
    await upsertOffers(scraper.db, ldlcId, [offer]);
    expect(await count()).toBe(1);
    const [changed] = await upsertOffers(scraper.db, ldlcId, [{ ...offer, priceCents: 29000 }]);
    expect(changed?.priceChanged).toBe(true);
    expect(await count()).toBe(2);
    await upsertOffers(scraper.db, ldlcId, [
      { ...offer, priceCents: 29000, availability: "out_of_stock" },
    ]);
    expect(await count()).toBe(3);
    await owner.query(
      "update price_history set recorded_at = now() - interval '2 days' where offer_id = $1",
      [stored?.id],
    );
    await upsertOffers(scraper.db, ldlcId, [
      { ...offer, priceCents: 29000, availability: "out_of_stock" },
    ]);
    expect(await count()).toBe(4);
  });

  it("le rôle scraper n'a aucun accès aux tables d'authentification", async () => {
    for (const table of ["user", "session", "account", "verification", "security_event"]) {
      await expect(scraper.pool.query(`select 1 from "${table}" limit 1`)).rejects.toThrow(
        /permission denied/,
      );
    }
  });
});
