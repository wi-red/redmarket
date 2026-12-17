import { createDb, merchant, offer, product } from "@redmarket/db";
import { loadEnv, scraperEnvSchema } from "@redmarket/shared";
import { eq, isNull, sql } from "drizzle-orm";
import { classifyTitle, displayModel, extractSpecs, normalizeBrand } from "./normalize/specs.ts";
import { categoryIds, ensureProduct, recomputeStats } from "./store/catalog.ts";

loadEnv(scraperEnvSchema);
const { db, close } = createDb("scraper", process.env, {
  applicationName: "redmarket-scraper-backfill",
});

async function counts() {
  const result = await db.execute<{
    products: number;
    multi: number;
    offers: number;
    linked: number;
  }>(sql`
    select
      (select count(*)::int from product) as products,
      (select count(*)::int from (select product_id from offer where product_id is not null group by product_id having count(distinct merchant_id) >= 2) t) as multi,
      (select count(*)::int from offer) as offers,
      (select count(*)::int from offer where product_id is not null) as linked
  `);
  return result.rows[0];
}

try {
  const before = await counts();
  const categories = await categoryIds(db);
  let renamed = 0;
  for (const row of await db
    .select({ id: product.id, brand: product.brand, model: product.model })
    .from(product)) {
    const brand = normalizeBrand(row.brand);
    const model = displayModel(row.model, brand);
    if (brand !== row.brand || model !== row.model) {
      await db.update(product).set({ brand, model }).where(eq(product.id, row.id));
      renamed += 1;
    }
  }
  const orphans = await db
    .select({ id: offer.id, sku: offer.merchantSku, title: offer.title, merchant: merchant.slug })
    .from(offer)
    .innerJoin(merchant, eq(merchant.id, offer.merchantId))
    .where(isNull(offer.productId));
  let created = 0;
  let skipped = 0;
  for (const row of orphans) {
    const category = classifyTitle(row.title);
    const categoryId = category ? categories.get(category) : undefined;
    if (!category || !categoryId) {
      skipped += 1;
      continue;
    }
    await ensureProduct(db, {
      offerId: row.id,
      merchantSlug: row.merchant,
      sku: row.sku,
      currentProductId: null,
      category,
      categoryId,
      title: row.title,
      specs: extractSpecs(category, row.title),
    });
    created += 1;
  }
  const all = await db.select({ id: product.id }).from(product);
  await recomputeStats(
    db,
    all.map((row) => row.id),
  );
  const after = await counts();
  console.info(JSON.stringify({ before, after, renamed, linkedNow: created, skipped }));
} finally {
  await close();
}
