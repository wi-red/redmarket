import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Offer, rawOfferSchema } from "../src/extract/types.ts";
import { displayModel, extractSpecs } from "../src/normalize/specs.ts";
import {
  categoryIds,
  ensureProduct,
  loadMerchant,
  recomputeStats,
  upsertOffers,
} from "../src/store/catalog.ts";
import { integrationEnabled, randomEan, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;
const tag = randomBytes(4).toString("hex");
const EAN = randomEan();
const EAN_LATER = randomEan();

const make = (sku: string, price: number, availability: Offer["availability"] = "in_stock") =>
  rawOfferSchema.parse({
    sku: `T${tag}${sku}`,
    title: `TestBrand TestBrand GeForce RTX 5070 ${tag} 12 Go`,
    url: `https://www.ldlc.com/fiche/T${tag}${sku}.html`,
    priceCents: price,
    currency: "EUR",
    availability,
  });

run("stockage des offres et produits", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;
  let ldlcId = 0;
  let topachatId = 0;
  let gpuId = 0;

  const input = (
    offerId: string,
    offer: Offer,
    merchant: string,
    current: string | null,
    extra = {},
  ) => ({
    offerId,
    merchantSlug: merchant,
    sku: offer.sku,
    currentProductId: current,
    category: "gpu" as const,
    categoryId: gpuId,
    title: offer.title,
    brand: "TestBrand",
    specs: extractSpecs("gpu", offer.title),
    ...extra,
  });

  beforeAll(async () => {
    ldlcId = (await loadMerchant(scraper.db, "ldlc"))?.id as number;
    topachatId = (await loadMerchant(scraper.db, "topachat"))?.id as number;
    gpuId = (await categoryIds(scraper.db)).get("gpu") as number;
  });

  afterAll(async () => {
    await owner.query(
      "delete from product where id in (select product_id from offer where merchant_sku like $1)",
      [`T${tag}%`],
    );
    await owner.query("delete from offer where merchant_sku like $1", [`T${tag}%`]);
    await owner.query("delete from product where model like $1", [`%${tag}%`]);
    await ownerDb.close();
    await scraper.close();
  });

  it("une offre sans identifiant obtient son propre produit, sans marque répétée", async () => {
    const offer = make("A", 60000);
    const [stored] = await upsertOffers(scraper.db, ldlcId, [offer]);
    const result = await ensureProduct(
      scraper.db,
      input(stored?.id as string, offer, "ldlc", null),
    );
    expect(result).toMatchObject({ method: "sku", created: true, merged: false });
    const row = await owner.query("select brand, model, slug, specs from product where id = $1", [
      result.productId,
    ]);
    expect(row.rows[0].brand).toBe("TestBrand");
    expect(row.rows[0].model).toBe(`GeForce RTX 5070 ${tag} 12 Go`);
    expect(row.rows[0].specs).toMatchObject({ chipModel: "RTX 5070", memoryGb: 12 });
    const linked = await owner.query(
      "select product_id, match_status, match_method from offer where id = $1",
      [stored?.id],
    );
    expect(linked.rows[0]).toMatchObject({
      product_id: result.productId,
      match_status: "matched",
      match_method: "sku",
    });
  });

  it("un EAN inconnu s'ajoute au produit de l'offre et garde son slug", async () => {
    const offer = make("B", 50000);
    const [stored] = await upsertOffers(scraper.db, ldlcId, [offer]);
    const solo = await ensureProduct(scraper.db, input(stored?.id as string, offer, "ldlc", null));
    const before = await owner.query("select slug from product where id = $1", [solo.productId]);
    const later = await ensureProduct(
      scraper.db,
      input(stored?.id as string, offer, "ldlc", solo.productId, {
        ean: EAN_LATER,
      }),
    );
    expect(later).toMatchObject({ productId: solo.productId, method: "ean", merged: false });
    const after = await owner.query("select slug from product where id = $1", [solo.productId]);
    expect(after.rows[0].slug).toBe(before.rows[0].slug);
  });

  it("fusionne quand l'EAN arrive alors qu'un autre produit le porte", async () => {
    const a = make("C", 60000);
    const b = make("D", 55000);
    const [storedA] = await upsertOffers(scraper.db, ldlcId, [a]);
    const [storedB] = await upsertOffers(scraper.db, topachatId, [b]);
    const soloA = await ensureProduct(scraper.db, input(storedA?.id as string, a, "ldlc", null));
    const withEan = await ensureProduct(
      scraper.db,
      input(storedB?.id as string, b, "topachat", null, { ean: EAN }),
    );
    expect(withEan.method).toBe("ean");
    const merged = await ensureProduct(
      scraper.db,
      input(storedA?.id as string, a, "ldlc", soloA.productId, { ean: EAN }),
    );
    expect(merged).toMatchObject({ productId: withEan.productId, method: "ean", merged: true });

    const gone = await owner.query("select count(*)::int as n from product where id = $1", [
      soloA.productId,
    ]);
    expect(gone.rows[0].n).toBe(0);
    const offers = await owner.query("select product_id from offer where id = any($1::uuid[])", [
      [storedA?.id, storedB?.id],
    ]);
    expect(offers.rows.map((r: { product_id: string }) => r.product_id)).toEqual([
      withEan.productId,
      withEan.productId,
    ]);
    const history = await owner.query(
      "select count(*)::int as n from price_history where offer_id = $1",
      [storedA?.id],
    );
    expect(history.rows[0].n).toBe(1);

    await recomputeStats(scraper.db, [withEan.productId as string]);
    const stats = await owner.query(
      "select best_price_cents, best_offer_id, min30d_cents, avg30d_cents from product_price_stats where product_id = $1",
      [withEan.productId],
    );
    expect(stats.rows[0]).toMatchObject({
      best_price_cents: 55000,
      best_offer_id: storedB?.id,
      min30d_cents: 55000,
    });
    expect(stats.rows[0].avg30d_cents).toBe(57500);
  });

  it("un reconditionné ne se rapproche que par EAN et reste hors des statistiques du neuf", async () => {
    const ean = randomEan();
    const fresh = make("R1", 70000);
    const [storedNew] = await upsertOffers(scraper.db, ldlcId, [fresh]);
    const created = await ensureProduct(
      scraper.db,
      input(storedNew?.id as string, fresh, "ldlc", null, { ean, mpn: `MPN-R-${tag}` }),
    );
    const refurbished = { ...make("R2", 30000), condition: "refurbished" as const };
    const [storedRefurb] = await upsertOffers(scraper.db, topachatId, [refurbished]);
    expect(storedRefurb?.productId).toBeNull();

    const byMpn = await ensureProduct(
      scraper.db,
      input(storedRefurb?.id as string, refurbished, "topachat", null, {
        mpn: `MPN-R-${tag}`,
        condition: "refurbished",
      }),
    );
    expect(byMpn.productId).toBeNull();
    const none = await ensureProduct(
      scraper.db,
      input(storedRefurb?.id as string, refurbished, "topachat", null, {
        condition: "refurbished",
      }),
    );
    expect(none.productId).toBeNull();
    const row = await owner.query("select condition, product_id from offer where id = $1", [
      storedRefurb?.id,
    ]);
    expect(row.rows[0]).toEqual({ condition: "refurbished", product_id: null });

    const byEan = await ensureProduct(
      scraper.db,
      input(storedRefurb?.id as string, refurbished, "topachat", null, {
        ean,
        condition: "refurbished",
      }),
    );
    expect(byEan).toMatchObject({ productId: created.productId, method: "ean" });

    await recomputeStats(scraper.db, [created.productId as string]);
    const stats = await owner.query(
      "select best_price_cents, best_offer_id, min30d_cents, avg30d_cents from product_price_stats where product_id = $1",
      [created.productId],
    );
    expect(stats.rows[0]).toMatchObject({
      best_price_cents: 70000,
      best_offer_id: storedNew?.id,
      min30d_cents: 70000,
      avg30d_cents: 70000,
    });
  });

  it("un offre neuve devenue reconditionnée se détache de son produit sans EAN", async () => {
    const offer = make("R3", 50000);
    const [stored] = await upsertOffers(scraper.db, ldlcId, [offer]);
    const solo = await ensureProduct(scraper.db, input(stored?.id as string, offer, "ldlc", null));
    const result = await ensureProduct(
      scraper.db,
      input(stored?.id as string, offer, "ldlc", solo.productId, { condition: "used" }),
    );
    expect(result.productId).toBeNull();
    const gone = await owner.query("select 1 from product where id = $1", [solo.productId]);
    expect(gone.rowCount).toBe(0);
  });

  it("rapproche par MPN et marque seulement", async () => {
    const mpn = `MPN-${tag}`;
    const offer = make("E", 40000);
    const [stored] = await upsertOffers(scraper.db, ldlcId, [offer]);
    const created = await ensureProduct(
      scraper.db,
      input(stored?.id as string, offer, "ldlc", null, { mpn }),
    );
    const [other] = await upsertOffers(scraper.db, topachatId, [make("F", 41000)]);
    const same = await ensureProduct(
      scraper.db,
      input(other?.id as string, offer, "topachat", null, { mpn, brand: "testbrand" }),
    );
    const different = await ensureProduct(
      scraper.db,
      input(other?.id as string, offer, "topachat", same.productId, { mpn, brand: "AutreMarque" }),
    );
    expect(same).toMatchObject({ productId: created.productId, method: "mpn" });
    expect(different.method).toBe("mpn");
  });

  it("point d'historique à chaque changement et au moins un par jour", async () => {
    const offer = make("G", 30000);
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

describe("nom affiché", () => {
  it("ne répète pas la marque", () => {
    expect(displayModel("ASUS Asus GeForce RTX 5070 DUAL", "ASUS")).toBe("GeForce RTX 5070 DUAL");
    expect(displayModel("Samsung SSD 870 EVO 1 To", "Samsung")).toBe("SSD 870 EVO 1 To");
    expect(displayModel("ASRock AMD Radeon RX 9060 XT", "ASRock")).toBe("AMD Radeon RX 9060 XT");
    expect(displayModel("Carte graphique mystère", "Inconnu")).toBe("Carte graphique mystère");
    expect(displayModel("Asusmaxx Pro", "Asus")).toBe("Asusmaxx Pro");
  });
});
