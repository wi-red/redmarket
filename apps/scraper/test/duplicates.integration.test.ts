import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyDuplicates, findDuplicatePairs, releaseDuplicate } from "../src/duplicates.ts";
import { integrationEnabled, testUrl } from "./integration.ts";

const run = integrationEnabled() ? describe : describe.skip;
const tag = randomBytes(4).toString("hex");
const log = { info: () => undefined, error: () => undefined };

run("détection des marchands doublons", () => {
  const scraper = createDbFromUrl(testUrl("DATABASE_URL_SCRAPER") as string, { max: 2 });
  const ownerDb = createDbFromUrl(testUrl("DATABASE_URL_MIGRATOR") as string, { max: 1 });
  const owner = ownerDb.pool;
  const slugs = [`t${tag}a`, `t${tag}b`, `t${tag}c`, `t${tag}d`];
  const ids: number[] = [];
  const productIds: string[] = [];

  const category = async () =>
    (await owner.query("select id from category where slug = 'gpu'")).rows[0].id as number;

  const addOffer = async (
    merchantId: number,
    productId: string,
    sku: string,
    price: number,
    extra: { condition?: string; marketplace?: boolean; method?: string } = {},
  ) => {
    await owner.query(
      `insert into offer (merchant_id, merchant_sku, product_id, url, title, price_cents, currency, availability, condition, marketplace, match_method, match_status, last_seen_at)
       values ($1, $2, $3, $4, 'Produit test', $5, 'EUR', 'in_stock', $6, $7, $8, 'matched', now())`,
      [
        merchantId,
        sku,
        productId,
        `https://example.test/${sku}`,
        price,
        extra.condition ?? "new",
        extra.marketplace ?? false,
        extra.method ?? "ean",
      ],
    );
  };

  const makeProducts = async (count: number, label: string) => {
    const categoryId = await category();
    const created: string[] = [];
    for (let i = 0; i < count; i++) {
      const row = await owner.query(
        "insert into product (category_id, brand, model, slug, specs) values ($1, 'Test', $2, $3, '{}') returning id",
        [categoryId, `${label} ${i} ${tag}`, `t-${tag}-${label}-${i}`],
      );
      created.push(row.rows[0].id);
      productIds.push(row.rows[0].id);
    }
    return created;
  };

  const cleanup = async () => {
    await owner.query(
      "delete from product where id in (select product_id from offer where merchant_id in (select id from merchant where slug = any($1)))",
      [slugs],
    );
    await owner.query(
      "delete from offer where merchant_id in (select id from merchant where slug = any($1))",
      [slugs],
    );
    await owner.query("delete from merchant where slug = any($1)", [slugs]);
  };

  beforeAll(async () => {
    await cleanup();
    for (const slug of slugs) {
      const row = await owner.query(
        "insert into merchant (slug, name, country, enabled) values ($1, $1, 'FR', true) returning id",
        [slug],
      );
      ids.push(row.rows[0].id);
    }
  });

  afterAll(async () => {
    await cleanup();
    await ownerDb.close();
    await scraper.close();
  });

  const [a, b, c, d] = [0, 1, 2, 3];

  it("marque le marchand le plus récent quand 90 % des prix sont identiques sur 20 produits", async () => {
    const products = await makeProducts(20, "dup");
    for (const [index, productId] of products.entries()) {
      await addOffer(ids[a] as number, productId, `a-${index}-${tag}`, 10000 + index);
      await addOffer(
        ids[b] as number,
        productId,
        `b-${index}-${tag}`,
        index < 18 ? 10000 + index : 99999,
      );
    }
    const pairs = await findDuplicatePairs(scraper.db, { merchantIds: ids });
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ common: 20, same: 18 });
    expect(pairs[0]?.newer.slug).toBe(slugs[b]);

    const dry = await applyDuplicates(scraper.db, log, { merchantIds: ids, dryRun: true });
    expect(dry).toHaveLength(1);
    const before = await owner.query("select duplicate_of_id from merchant where slug = $1", [
      slugs[b],
    ]);
    expect(before.rows[0].duplicate_of_id).toBeNull();

    await applyDuplicates(scraper.db, log, { merchantIds: ids });
    const after = await owner.query("select duplicate_of_id from merchant where slug = $1", [
      slugs[b],
    ]);
    expect(after.rows[0].duplicate_of_id).toBe(ids[a]);
    const older = await owner.query("select duplicate_of_id from merchant where slug = $1", [
      slugs[a],
    ]);
    expect(older.rows[0].duplicate_of_id).toBeNull();
    expect(await findDuplicatePairs(scraper.db, { merchantIds: ids })).toHaveLength(0);
  });

  it("la levée est réversible et la détection ne reprend pas le marchand", async () => {
    expect(await releaseDuplicate(scraper.db, slugs[b] as string, log)).toBe(true);
    const row = await owner.query(
      "select duplicate_of_id, duplicate_released_at from merchant where slug = $1",
      [slugs[b]],
    );
    expect(row.rows[0].duplicate_of_id).toBeNull();
    expect(row.rows[0].duplicate_released_at).not.toBeNull();
    expect(await findDuplicatePairs(scraper.db, { merchantIds: ids })).toHaveLength(0);
    expect(await releaseDuplicate(scraper.db, "inconnu-xyz", log)).toBe(false);
  });

  it("ne marque pas sous 20 produits communs, sous 90 % ou hors neuf et hors EAN", async () => {
    const few = await makeProducts(15, "few");
    for (const [index, productId] of few.entries()) {
      await addOffer(ids[c] as number, productId, `c-${index}-${tag}`, 5000 + index);
      await addOffer(ids[d] as number, productId, `d-${index}-${tag}`, 5000 + index);
    }
    expect(
      await findDuplicatePairs(scraper.db, { merchantIds: [ids[c], ids[d]] as number[] }),
    ).toHaveLength(0);

    const more = await makeProducts(10, "mix");
    for (const [index, productId] of more.entries()) {
      await addOffer(ids[c] as number, productId, `c2-${index}-${tag}`, 7000 + index);
      await addOffer(ids[d] as number, productId, `d2-${index}-${tag}`, 7000 + index, {
        condition: index % 2 === 0 ? "refurbished" : "new",
        method: index === 1 ? "sku" : "ean",
      });
    }
    const pairs = await findDuplicatePairs(scraper.db, {
      merchantIds: [ids[c], ids[d]] as number[],
    });
    expect(pairs).toHaveLength(0);

    const lowRatio = await makeProducts(20, "low");
    for (const [index, productId] of lowRatio.entries()) {
      await addOffer(ids[c] as number, productId, `c3-${index}-${tag}`, 9000 + index);
      await addOffer(
        ids[d] as number,
        productId,
        `d3-${index}-${tag}`,
        index < 10 ? 9000 + index : 1,
      );
    }
    expect(
      await findDuplicatePairs(scraper.db, { merchantIds: [ids[c], ids[d]] as number[] }),
    ).toHaveLength(0);
  });
});
