import { createDb, merchant, offer, product } from "@redmarket/db";
import { loadEnv, scraperEnvSchema } from "@redmarket/shared";
import { eq, isNull, sql } from "drizzle-orm";
import { detectCondition, isBundleOrComplete } from "./extract/exclusion.ts";
import type { CategorySlug } from "./extract/types.ts";
import {
  classifyTitle,
  cleanSpecs,
  displayModel,
  extractSpecs,
  mergeSpecs,
  normalizeBrand,
} from "./normalize/specs.ts";
import {
  categoryIds,
  deleteOffersWithProducts,
  ensureProduct,
  recomputeStats,
  unlinkOffer,
} from "./store/catalog.ts";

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
  const everything = await db
    .select({
      id: offer.id,
      title: offer.title,
      url: offer.url,
      productId: offer.productId,
      method: offer.matchMethod,
      condition: offer.condition,
    })
    .from(offer);
  const bundles = everything.filter((row) =>
    isBundleOrComplete(row.title, classifyTitle(row.title) ?? undefined),
  );
  await deleteOffersWithProducts(
    db,
    bundles.map((row) => row.id),
  );
  const dropped = new Set(bundles.map((row) => row.id));
  let secondHand = 0;
  let unlinked = 0;
  for (const row of everything) {
    if (dropped.has(row.id)) continue;
    const condition = detectCondition(row.title, row.url);
    if (condition === "new") continue;
    if (condition !== row.condition) {
      await db.update(offer).set({ condition }).where(eq(offer.id, row.id));
      secondHand += 1;
    }
    if (row.productId && row.method !== "ean") {
      await unlinkOffer(db, row.id, row.productId);
      unlinked += 1;
    }
  }
  const orphans = await db
    .select({
      id: offer.id,
      sku: offer.merchantSku,
      title: offer.title,
      url: offer.url,
      merchant: merchant.slug,
    })
    .from(offer)
    .innerJoin(merchant, eq(merchant.id, offer.merchantId))
    .where(isNull(offer.productId));
  let created = 0;
  let skipped = 0;
  for (const row of orphans) {
    if (detectCondition(row.title, row.url) !== "new") {
      skipped += 1;
      continue;
    }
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
  const slugById = new Map<number, CategorySlug>();
  for (const [slug, id] of categories) slugById.set(id, slug as CategorySlug);
  let specsRefreshed = 0;
  let moved = 0;
  for (const row of await db
    .select({
      id: product.id,
      categoryId: product.categoryId,
      brand: product.brand,
      model: product.model,
      specs: product.specs,
    })
    .from(product)) {
    let slug = slugById.get(row.categoryId);
    if (!slug) continue;
    const text = `${row.brand === "Inconnu" ? "" : row.brand} ${row.model}`.trim();
    const detected = classifyTitle(text);
    const storage = ["ssd-nvme", "ssd-sata"];
    let categoryId = row.categoryId;
    if (detected && storage.includes(slug) && storage.includes(detected) && detected !== slug) {
      slug = detected;
      categoryId = categories.get(detected) as number;
      moved += 1;
    }
    const current = cleanSpecs(slug, row.specs as Record<string, unknown>);
    const specs = mergeSpecs(current, extractSpecs(slug, text));
    if (categoryId !== row.categoryId || JSON.stringify(specs) !== JSON.stringify(row.specs)) {
      await db.update(product).set({ categoryId, specs }).where(eq(product.id, row.id));
      specsRefreshed += 1;
    }
  }
  await db.execute(sql`
    update offer set category_id = product.category_id
    from product where offer.product_id = product.id
      and offer.category_id is distinct from product.category_id
  `);
  const all = await db.select({ id: product.id }).from(product);
  await recomputeStats(
    db,
    all.map((row) => row.id),
  );
  const after = await counts();
  console.info(
    JSON.stringify({
      before,
      after,
      renamed,
      specsRefreshed,
      categoryMoves: moved,
      linkedNow: created,
      skipped,
      bundlesDeleted: bundles.length,
      secondHandMarked: secondHand,
      secondHandUnlinked: unlinked,
    }),
  );
} finally {
  await close();
}
