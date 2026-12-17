import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness, integrationEnabled, testDatabaseUrl } from "./harness.ts";

type Row = Record<string, unknown>;

describe.skipIf(!integrationEnabled)("catalogue public", () => {
  const tag = `Zt${randomBytes(3).toString("hex")}`;
  let h: Harness;
  let owner: Pool;
  let merchantA = 0;
  let merchantB = 0;
  let sourceId = 0;
  const productIds: Record<string, string> = {};

  const get = async (url: string) => {
    const reply = await h.client().request("GET", url);
    return { status: reply.status, body: reply.body as unknown as Row };
  };

  async function addProduct(
    key: string,
    model: string,
    category: string,
    specs: Row,
    prices: { merchant: number; cents: number; availability?: string }[],
  ) {
    const created = await owner.query(
      `insert into product (category_id, brand, model, slug, specs)
       values ((select id from category where slug = $1), $2, $3, $4, $5) returning id`,
      [category, tag, model, `${tag.toLowerCase()}-${key}`, JSON.stringify(specs)],
    );
    const productId = created.rows[0].id as string;
    productIds[key] = productId;
    for (const price of prices) {
      await owner.query(
        `insert into offer (merchant_id, merchant_sku, product_id, url, title, price_cents, currency,
           availability, match_status)
         values ($1, $2, $3, $4, $5, $6, 'EUR', $7, 'matched')`,
        [
          price.merchant,
          `${tag}-${key}-${price.merchant}`,
          productId,
          `https://shop.example/${key}`,
          `${tag} ${model}`,
          price.cents,
          price.availability ?? "in_stock",
        ],
      );
    }
    return productId;
  }

  async function addHistory(key: string, daysAgo: number, cents: number) {
    await owner.query(
      `insert into price_history (offer_id, price_cents, availability, recorded_at)
       select id, $2, 'in_stock', now() - make_interval(days => $3)
       from offer where product_id = $1 limit 1`,
      [productIds[key], cents, daysAgo],
    );
  }

  async function setStats(key: string, avg: number, min: number) {
    await owner.query(
      `insert into product_price_stats (product_id, avg30d_cents, min30d_cents) values ($1, $2, $3)`,
      [productIds[key], avg, min],
    );
  }

  beforeAll(async () => {
    h = await createHarness();
    owner = new Pool({ connectionString: testDatabaseUrl("DATABASE_URL_MIGRATOR"), max: 2 });
    const suffix = randomBytes(3).toString("hex");
    const a = await owner.query(
      `insert into merchant (slug, name, country, enabled) values ($1, 'Boutique A', 'FR', true) returning id`,
      [`ta-${suffix}`],
    );
    const b = await owner.query(
      `insert into merchant (slug, name, country, enabled) values ($1, 'Boutique B', 'FR', true) returning id`,
      [`tb-${suffix}`],
    );
    merchantA = a.rows[0].id;
    merchantB = b.rows[0].id;
    const source = await owner.query(
      `insert into deal_source (slug, name, kind, enabled) values ($1, 'Source test', 'rss', true) returning id`,
      [`ts-${suffix}`],
    );
    sourceId = source.rows[0].id;

    await addProduct("a", "RTX 9090 Ti 24G", "gpu", { chipModel: "RTX 9090 Ti", memoryGb: 24 }, [
      { merchant: merchantA, cents: 99_900 },
      { merchant: merchantB, cents: 94_900 },
    ]);
    await addProduct("b", "RTX 9060 8G", "gpu", { chipModel: "RTX 9060", memoryGb: 8 }, [
      { merchant: merchantA, cents: 30_000 },
    ]);
    await addProduct("pct", "50% off_x", "cpu", { socket: "AM5" }, [
      { merchant: merchantA, cents: 20_000 },
    ]);
    await addProduct("plain", "50 xoff", "ssd", { capacityGb: 2000, interface: "nvme" }, [
      { merchant: merchantA, cents: 15_000 },
    ]);
    await addProduct("sata", "SATA 500", "ssd", { capacityGb: 500, interface: "sata" }, [
      { merchant: merchantB, cents: 4_000 },
    ]);
    await addProduct("good", "Prix bon", "cpu", { socket: "AM4" }, [
      { merchant: merchantA, cents: 9_000 },
    ]);
    await addProduct("normal", "Prix normal", "cpu", { socket: "AM4" }, [
      { merchant: merchantA, cents: 10_200 },
    ]);
    await addProduct("high", "Prix haut", "cpu", { socket: "AM4" }, [
      { merchant: merchantA, cents: 11_000 },
    ]);
    await addProduct("young", "Prix récent", "cpu", { socket: "AM4" }, [
      { merchant: merchantA, cents: 9_000 },
    ]);
    for (const key of ["good", "normal", "high"]) {
      await addHistory(key, 20, 10_000);
    }
    await addHistory("young", 2, 10_000);
    await addHistory("a", 3, 98_000);
    await addHistory("a", 1, 95_000);
    await setStats("good", 10_000, 9_000);
    await setStats("normal", 10_000, 9_500);
    await setStats("high", 10_000, 9_500);
    await setStats("young", 10_000, 9_000);

    await owner.query(
      `insert into offer (merchant_id, merchant_sku, url, title, price_cents, currency, availability, match_status)
       values ($1, $2, 'https://shop.example/x', $3, 12_345, 'EUR', 'in_stock', 'pending_review')`,
      [merchantA, `${tag}-orphan`, `${tag} Orpheline <b>X</b>`],
    );
    for (let i = 0; i < 3; i++) {
      await owner.query(
        `insert into deal (source_id, external_id, title, url, price_cents, previous_price_cents, published_at)
         values ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7))`,
        [
          sourceId,
          `${tag}-${i}`,
          `${tag} deal ${i}`,
          `https://www.dealabs.com/d/${i}`,
          1000 + i,
          2000,
          3650 + i,
        ],
      );
    }
  });

  afterAll(async () => {
    await owner.query(
      `delete from price_history where offer_id in (select id from offer where merchant_sku like $1)`,
      [`${tag}-%`],
    );
    await owner.query(`delete from offer where merchant_sku like $1`, [`${tag}-%`]);
    await owner.query(`delete from product where brand = $1`, [tag]);
    await owner.query(`delete from deal where source_id = $1`, [sourceId]);
    await owner.query(`delete from deal_source where id = $1`, [sourceId]);
    await owner.query(`delete from merchant where id in ($1, $2)`, [merchantA, merchantB]);
    await owner.end();
    await h.shutdown();
  });

  const names = (body: Row) => (body.items as Row[]).map((item) => item.name as string);

  describe("recherche", () => {
    it("trouve par marque et modèle, insensible à la casse, avec meilleur prix et marchands", async () => {
      const { status, body } = await get(`/api/products?q=${tag.toLowerCase()}+rtx+9090`);
      expect(status).toBe(200);
      const items = body.items as Row[];
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        slug: `${tag.toLowerCase()}-a`,
        name: `${tag} RTX 9090 Ti 24G`,
        category: { slug: "gpu" },
        bestPriceCents: 94_900,
        merchantCount: 2,
      });
      expect(Object.keys(items[0] as Row).sort()).toEqual(
        [
          "bestPriceCents",
          "category",
          "deltaPct",
          "merchantCount",
          "name",
          "priceIndicator",
          "slug",
          "specs",
        ].sort(),
      );
    });

    it("traite % et _ comme des caractères littéraux", async () => {
      const percent = await get(`/api/products?q=${encodeURIComponent(`${tag} 50%`)}`);
      expect(names(percent.body)).toEqual([`${tag} 50% off_x`]);
      const underscore = await get(`/api/products?q=${encodeURIComponent(`${tag} 50_`)}`);
      expect(names(underscore.body)).toEqual([]);
      const wildcard = await get(`/api/products?q=${encodeURIComponent(`${tag} %`)}`);
      expect(names(wildcard.body)).toEqual([`${tag} 50% off_x`]);
      const all = await get(`/api/products?q=%25`);
      expect((all.body.items as Row[]).every((item) => String(item.name).includes("%"))).toBe(true);
    });

    it("filtre par catégorie et par caractéristiques", async () => {
      const q = `q=${tag}`;
      expect(names((await get(`/api/products?${q}&category=gpu`)).body).sort()).toEqual([
        `${tag} RTX 9060 8G`,
        `${tag} RTX 9090 Ti 24G`,
      ]);
      expect(names((await get(`/api/products?${q}&chip=9090`)).body)).toEqual([
        `${tag} RTX 9090 Ti 24G`,
      ]);
      expect(names((await get(`/api/products?${q}&memoryGb=16`)).body)).toEqual([
        `${tag} RTX 9090 Ti 24G`,
      ]);
      expect(names((await get(`/api/products?${q}&socket=am5`)).body)).toEqual([
        `${tag} 50% off_x`,
      ]);
      expect(names((await get(`/api/products?${q}&capacityGb=1000`)).body)).toEqual([
        `${tag} 50 xoff`,
      ]);
      expect(names((await get(`/api/products?${q}&interface=sata`)).body)).toEqual([
        `${tag} SATA 500`,
      ]);
    });

    it("pagination bornée à 24 par page et 50 pages", async () => {
      const first = await get(`/api/products?q=${tag}`);
      expect(first.body).toMatchObject({ page: 1, pageSize: 24, total: 9, totalPages: 1 });
      const beyond = await get(`/api/products?q=${tag}&page=2`);
      expect(beyond.body.items).toEqual([]);
      expect((await get(`/api/products?page=51`)).status).toBe(400);
      expect((await get(`/api/products?page=0`)).status).toBe(400);
      const any = await get(`/api/products`);
      expect((any.body.items as Row[]).length).toBeLessThanOrEqual(24);
    });

    it("rejette les entrées invalides", async () => {
      expect((await get(`/api/products?interface=ide`)).status).toBe(400);
      expect((await get(`/api/products?inconnu=1`)).status).toBe(400);
      expect((await get(`/api/products?q=${"a".repeat(101)}`)).status).toBe(400);
    });

    it("montre aussi les offres non rapprochées, titre tel quel (texte, jamais du HTML)", async () => {
      const { body } = await get(`/api/products?q=${tag}+orpheline`);
      expect(body.items).toEqual([]);
      expect(body.unmatchedOffers).toEqual([
        expect.objectContaining({
          title: `${tag} Orpheline <b>X</b>`,
          priceCents: 12_345,
          merchant: expect.objectContaining({ name: "Boutique A" }),
        }),
      ]);
    });
  });

  describe("fiche produit", () => {
    it("renvoie offres par marchand, meilleur prix et historique par jour", async () => {
      const { status, body } = await get(`/api/products/${tag.toLowerCase()}-a`);
      expect(status).toBe(200);
      expect(body.bestPriceCents).toBe(94_900);
      const offers = body.offers as Row[];
      expect(offers.map((offer) => offer.priceCents)).toEqual([94_900, 99_900]);
      expect(offers[0]).toMatchObject({
        availability: "in_stock",
        url: "https://shop.example/a",
        merchant: { name: "Boutique B" },
      });
      expect(typeof offers[0]?.lastSeenAt).toBe("string");
      const history = body.history as Row[];
      expect(history).toHaveLength(2);
      expect(history.map((point) => point.priceCents)).toEqual([98_000, 95_000]);
    });

    it("404 sur un slug inconnu, 400 sur un slug invalide", async () => {
      expect((await get(`/api/products/inconnu-xyz`)).status).toBe(404);
      expect((await get(`/api/products/UPPER%20case`)).status).toBe(400);
    });

    it("indicateur good, normal, high et unknown, avec l'écart à la moyenne", async () => {
      const pick = async (key: string) => {
        const { body } = await get(`/api/products/${tag.toLowerCase()}-${key}`);
        return { indicator: body.priceIndicator, deltaPct: body.deltaPct };
      };
      expect(await pick("good")).toEqual({ indicator: "good", deltaPct: -10 });
      expect(await pick("normal")).toEqual({ indicator: "normal", deltaPct: 2 });
      expect(await pick("high")).toEqual({ indicator: "high", deltaPct: 10 });
      expect(await pick("young")).toEqual({ indicator: "unknown", deltaPct: null });
    });
  });

  describe("deals et catégories", () => {
    it("liste les derniers deals, limite bornée à 50", async () => {
      const { status, body } = await get(`/api/deals?limit=2`);
      expect(status).toBe(200);
      const items = body.items as Row[];
      expect(items.map((deal) => deal.title)).toEqual([`${tag} deal 2`, `${tag} deal 1`]);
      expect(items[0]).toMatchObject({
        priceCents: 1002,
        previousPriceCents: 2000,
        url: "https://www.dealabs.com/d/2",
        source: "Source test",
      });
      expect((await get(`/api/deals?limit=51`)).status).toBe(400);
      expect(((await get(`/api/deals`)).body.items as Row[]).length).toBeLessThanOrEqual(20);
    });

    it("liste les catégories", async () => {
      const { body } = await get(`/api/categories`);
      expect((body.items as Row[]).map((item) => item.slug)).toEqual(
        expect.arrayContaining(["gpu", "cpu", "ssd"]),
      );
    });
  });
});
