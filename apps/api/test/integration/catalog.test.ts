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
    await addProduct("plain", "50 xoff", "ssd-nvme", { capacityGb: 2000, interface: "nvme" }, [
      { merchant: merchantA, cents: 15_000 },
    ]);
    await addProduct("sata", "SATA 500", "ssd-sata", { capacityGb: 500, interface: "sata" }, [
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
    const psu = (key: string, watts: number, certification: string, cents: number) =>
      addProduct(key, `PSU ${watts}`, "psu", { watts, certification, modular: "full" }, [
        { merchant: merchantA, cents },
      ]);
    await psu("psu650", 650, "gold", 9_000);
    await psu("psu850", 850, "gold", 12_000);
    await psu("psu1000", 1000, "platinum", 20_000);
    await psu("psu500", 500, "bronze", 5_000);
    await addProduct(
      "case1",
      "Case Alpha",
      "case",
      { motherboardFormats: ["atx", "micro-atx", "mini-itx"] },
      [{ merchant: merchantA, cents: 8_000 }],
    );
    await addProduct("case2", "Case Beta", "case", { motherboardFormats: ["mini-itx"] }, [
      { merchant: merchantA, cents: 7_000 },
    ]);
    await addProduct("igp", "Ryzen igp", "cpu", { socket: "AM7", igp: true }, [
      { merchant: merchantA, cents: 15_000 },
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

    const addNonNew = async (
      key: string,
      sku: string,
      condition: string,
      cents: number,
      availability = "in_stock",
    ) => {
      const created = await owner.query(
        `insert into offer (merchant_id, merchant_sku, product_id, url, title, price_cents, currency,
           availability, match_status, condition)
         values ($1, $2, $3, $4, $5, $6, 'EUR', $7, 'matched', $8) returning id`,
        [
          merchantB,
          `${tag}-${sku}`,
          productIds[key],
          `https://shop.example/${sku}`,
          `${tag} ${sku}`,
          cents,
          availability,
          condition,
        ],
      );
      await owner.query(
        `insert into price_history (offer_id, price_cents, availability, recorded_at)
         values ($1, $2, $3, now() - interval '2 days')`,
        [created.rows[0].id, cents, availability],
      );
    };
    await addNonNew("a", "a-refurb", "refurbished", 80_000);
    await addNonNew("a", "a-used", "used", 70_000, "out_of_stock");
    await addNonNew("a", "a-used2", "used", 85_000);
    await addProduct("refonly", "Seulement reconditionné", "cpu", { socket: "AM4" }, []);
    await addNonNew("refonly", "refonly-r", "refurbished", 5_000);
    await owner.query(
      `insert into offer (merchant_id, merchant_sku, url, title, price_cents, currency, availability, match_status, condition)
       values ($1, $2, 'https://shop.example/u', $3, 999, 'EUR', 'in_stock', 'pending_review', 'used')`,
      [merchantA, `${tag}-orphan-used`, `${tag} Orpheline occasion`],
    );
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
          "bestRefurbishedPriceCents",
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
      expect(first.body).toMatchObject({ page: 1, pageSize: 24, total: 17, totalPages: 1 });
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
      const { body } = await get(`/api/products?q=${tag}+orpheline+${encodeURIComponent("<b>")}`);
      expect(body.items).toEqual([]);
      expect(body.unmatchedOffers).toEqual([
        expect.objectContaining({
          title: `${tag} Orpheline <b>X</b>`,
          priceCents: 12_345,
          condition: "new",
          merchant: expect.objectContaining({ name: "Boutique A" }),
        }),
      ]);
    });
  });

  it("les offres non rapprochées d'occasion portent leur état", async () => {
    const { body } = await get(`/api/products?q=${tag}+occasion`);
    expect(body.unmatchedOffers).toEqual([
      expect.objectContaining({ condition: "used", priceCents: 999 }),
    ]);
  });

  describe("fiche produit", () => {
    it("renvoie offres par marchand, meilleur prix et historique par jour", async () => {
      const { status, body } = await get(`/api/products/${tag.toLowerCase()}-a`);
      expect(status).toBe(200);
      expect(body.bestPriceCents).toBe(94_900);
      expect(body.bestRefurbishedPriceCents).toBe(80_000);
      const offers = body.offers as Row[];
      expect(offers.map((offer) => [offer.condition, offer.priceCents])).toEqual([
        ["new", 94_900],
        ["new", 99_900],
        ["refurbished", 80_000],
        ["used", 85_000],
        ["used", 70_000],
      ]);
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

    it("un produit sans offre neuve reste visible, sans prix neuf ni indicateur", async () => {
      const list = await get(`/api/products?q=${tag}+seulement`);
      expect(list.body.items).toEqual([
        expect.objectContaining({
          bestPriceCents: null,
          bestRefurbishedPriceCents: 5_000,
          merchantCount: 0,
          priceIndicator: "unknown",
        }),
      ]);
      const detail = await get(`/api/products/${tag.toLowerCase()}-refonly`);
      expect(detail.body).toMatchObject({ bestPriceCents: null, priceIndicator: "unknown" });
    });

    it("une offre reconditionnée moins chère ne devient jamais le meilleur prix", async () => {
      const list = await get(`/api/products?q=${tag}+9090`);
      expect(list.body.items).toEqual([
        expect.objectContaining({ bestPriceCents: 94_900, bestRefurbishedPriceCents: 80_000 }),
      ]);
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
        expect.arrayContaining(["gpu", "cpu", "ssd-nvme", "ssd-sata"]),
      );
    });
  });

  describe("filtres par catégorie", () => {
    const list = (query: string) => get(`/api/products?q=${tag}&${query}`);
    const modelsOf = (body: Row) => (body.items as Row[]).map((item) => item.name as string).sort();

    it("choix multiple : plusieurs valeurs d'une même clé s'additionnent", async () => {
      const { status, body } = await list(
        "category=psu&f.certification=gold&f.certification=platinum",
      );
      expect(status).toBe(200);
      expect(modelsOf(body)).toEqual([`${tag} PSU 1000`, `${tag} PSU 650`, `${tag} PSU 850`]);
      expect(modelsOf((await list("category=psu&f.certification=bronze")).body)).toEqual([
        `${tag} PSU 500`,
      ]);
    });

    it("plage numérique, bornes incluses, et plage de prix en euros", async () => {
      expect(modelsOf((await list("category=psu&min.watts=650&max.watts=850")).body)).toEqual([
        `${tag} PSU 650`,
        `${tag} PSU 850`,
      ]);
      expect(modelsOf((await list("category=psu&min.price=100&max.price=130")).body)).toEqual([
        `${tag} PSU 850`,
      ]);
    });

    it("tableau : le filtre signifie « contient »", async () => {
      expect(modelsOf((await list("category=case&f.motherboardFormats=atx")).body)).toEqual([
        `${tag} Case Alpha`,
      ]);
      expect(
        modelsOf(
          (await list("category=case&f.motherboardFormats=atx&f.motherboardFormats=mini-itx")).body,
        ),
      ).toEqual([`${tag} Case Alpha`, `${tag} Case Beta`]);
    });

    it("booléen : seule la valeur true est acceptée", async () => {
      expect(modelsOf((await list("category=cpu&f.igp=true")).body)).toEqual([`${tag} Ryzen igp`]);
      expect((await list("category=cpu&f.igp=false")).status).toBe(400);
    });

    it("tri par prix croissant et décroissant", async () => {
      const asc = await list("category=psu&sort=price_asc");
      expect((asc.body.items as Row[]).map((item) => item.bestPriceCents)).toEqual([
        5_000, 9_000, 12_000, 20_000,
      ]);
      const desc = await list("category=psu&sort=price_desc");
      expect((desc.body.items as Row[]).map((item) => item.bestPriceCents)).toEqual([
        20_000, 12_000, 9_000, 5_000,
      ]);
      expect((await list("sort=hasard")).status).toBe(400);
    });

    it("refuse les clés inconnues, hors catégorie ou hors liste", async () => {
      for (const query of [
        "category=psu&f.socket=AM5",
        "f.certification=gold",
        "category=psu&f.certification=diamant",
        "category=psu&min.watts=abc",
        "category=psu&max.watts=99999",
        "category=psu&min.inconnu=1",
        "category=psu&f.__proto__=x",
        "category=cpu&f.socket=AM5%27%20OR%20%271%27%3D%271",
      ]) {
        expect((await list(query)).status, query).toBe(400);
      }
    });

    it("une injection dans une valeur n'a aucun effet", async () => {
      const open = await list("category=cpu&f.socket=AM5%20OR%201");
      expect(open.status).toBe(200);
      expect(open.body.items).toEqual([]);
      const text = await get(`/api/products?q=${encodeURIComponent("'; drop table product; --")}`);
      expect(text.status).toBe(200);
      expect(text.body.items).toEqual([]);
      expect(modelsOf((await list("category=psu")).body)).toHaveLength(4);
    });

    it("category=ssd renvoie les deux catégories SSD et garde les anciens paramètres", async () => {
      expect(modelsOf((await list("category=ssd")).body)).toEqual([
        `${tag} 50 xoff`,
        `${tag} SATA 500`,
      ]);
      expect(modelsOf((await list("category=ssd&interface=sata")).body)).toEqual([
        `${tag} SATA 500`,
      ]);
      expect(modelsOf((await list("category=ssd&f.interface=nvme")).body)).toEqual([
        `${tag} 50 xoff`,
      ]);
    });

    it("facettes cohérentes avec les résultats", async () => {
      const { body } = await get(`/api/categories`);
      const items = body.items as {
        slug: string;
        productCount: number;
        group: string;
        filters: Row[];
      }[];
      const psu = items.find((item) => item.slug === "psu");
      expect(psu?.group).toBe("alimentation-boitier");
      const total = (await get(`/api/products?category=psu`)).body.total;
      expect(psu?.productCount).toBe(total);

      const certification = psu?.filters.find((filter) => filter.key === "certification") as {
        param: string;
        options: { value: string; label: string; count: number }[];
      };
      expect(certification.options.find((option) => option.value === "gold")?.label).toBe(
        "80+ Gold",
      );
      for (const option of certification.options) {
        const result = await get(
          `/api/products?category=psu&${certification.param}=${option.value}`,
        );
        expect(result.body.total, option.value).toBe(option.count);
      }

      const watts = psu?.filters.find((filter) => filter.key === "watts") as {
        paramMin: string;
        min: number;
        max: number;
      };
      expect(watts.min).toBeLessThanOrEqual(500);
      expect(watts.max).toBeGreaterThanOrEqual(1000);
      const atMin = await get(`/api/products?category=psu&${watts.paramMin}=${watts.max}`);
      expect(atMin.body.total).toBeGreaterThanOrEqual(1);

      const cases = items.find((item) => item.slug === "case");
      const formats = cases?.filters.find((filter) => filter.key === "motherboardFormats") as {
        param: string;
        options: { value: string; count: number }[];
      };
      for (const option of formats.options) {
        const result = await get(`/api/products?category=case&${formats.param}=${option.value}`);
        expect(result.body.total, option.value).toBe(option.count);
      }

      const cpu = items.find((item) => item.slug === "cpu");
      const igp = cpu?.filters.find((filter) => filter.key === "igp") as { count: number };
      expect((await get(`/api/products?category=cpu&f.igp=true`)).body.total).toBe(igp.count);

      const groups = body.groups as { slug: string; categories: string[] }[];
      expect(groups.map((group) => group.slug)).toEqual([
        "composants",
        "stockage",
        "alimentation-boitier",
        "refroidissement",
        "ecrans",
      ]);
      expect(groups.flatMap((group) => group.categories).sort()).toEqual(
        items.map((item) => item.slug).sort(),
      );
    });
  });
});
