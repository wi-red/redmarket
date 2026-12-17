import {
  category,
  type Database,
  deal,
  dealSource,
  listCrawl,
  merchant,
  offer,
  product,
  productIdentifier,
} from "@redmarket/db";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { CategorySlug, Offer } from "../extract/types.ts";
import {
  brandFromTitle,
  displayModel,
  normalizeBrand,
  type Specs,
  slugify,
} from "../normalize/specs.ts";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Tx;

export async function loadMerchant(db: Database, slug: string) {
  const [row] = await db.select().from(merchant).where(eq(merchant.slug, slug)).limit(1);
  return row ?? null;
}

export type ListState = { startedAt: number | null; completedAt: number | null };

export async function loadListStates(db: Database, merchantId: number) {
  const rows = await db.select().from(listCrawl).where(eq(listCrawl.merchantId, merchantId));
  return new Map<string, ListState>(
    rows.map((row) => [
      row.url,
      {
        startedAt: row.startedAt?.getTime() ?? null,
        completedAt: row.completedAt?.getTime() ?? null,
      },
    ]),
  );
}

export async function markListStarted(db: Database, merchantId: number, url: string, at: Date) {
  await db
    .insert(listCrawl)
    .values({ merchantId, url, startedAt: at })
    .onConflictDoUpdate({
      target: [listCrawl.merchantId, listCrawl.url],
      set: { startedAt: at },
    });
}

export async function markListCompleted(db: Database, merchantId: number, url: string, at: Date) {
  await db
    .insert(listCrawl)
    .values({ merchantId, url, startedAt: at, completedAt: at })
    .onConflictDoUpdate({
      target: [listCrawl.merchantId, listCrawl.url],
      set: { completedAt: at },
    });
}

export async function loadDealSource(db: Database, slug: string) {
  const [row] = await db.select().from(dealSource).where(eq(dealSource.slug, slug)).limit(1);
  return row ?? null;
}

export async function loadMerchantIdsByName(db: Database) {
  const rows = await db
    .select({ id: merchant.id, slug: merchant.slug, name: merchant.name })
    .from(merchant);
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(row.slug.toLowerCase(), row.id);
    map.set(row.name.toLowerCase(), row.id);
  }
  return map;
}

export async function setMerchantStatus(
  db: Database,
  id: number,
  update: { status: "ok" | "error" | "disabled"; lastError?: string | null; success?: boolean },
) {
  await db
    .update(merchant)
    .set({
      status: update.status,
      lastError: update.lastError === undefined ? null : update.lastError?.slice(0, 500),
      ...(update.success ? { lastSuccessAt: new Date() } : {}),
    })
    .where(eq(merchant.id, id));
}

export async function setDealSourceStatus(
  db: Database,
  id: number,
  update: { status: "ok" | "error" | "disabled"; success?: boolean },
) {
  await db
    .update(dealSource)
    .set({ status: update.status, ...(update.success ? { lastSuccessAt: new Date() } : {}) })
    .where(eq(dealSource.id, id));
}

export async function categoryIds(db: Database) {
  const rows = await db.select({ id: category.id, slug: category.slug }).from(category);
  return new Map(rows.map((row) => [row.slug, row.id]));
}

async function bumpStat(db: Executor, method: string) {
  await db.execute(sql`
    insert into normalization_stats (day, method, count)
    values (current_date, ${method}, 1)
    on conflict (day, method) do update set count = normalization_stats.count + 1
  `);
}

async function findByEan(db: Executor, ean: string) {
  const [row] = await db
    .select({ productId: productIdentifier.productId })
    .from(productIdentifier)
    .where(and(eq(productIdentifier.type, "ean"), eq(productIdentifier.value, ean)))
    .limit(1);
  return row?.productId ?? null;
}

async function findByMpn(db: Executor, mpn: string, brand: string) {
  const [row] = await db
    .select({ productId: productIdentifier.productId })
    .from(productIdentifier)
    .innerJoin(product, eq(product.id, productIdentifier.productId))
    .where(
      and(
        eq(productIdentifier.type, "mpn"),
        eq(productIdentifier.value, mpn),
        sql`lower(${product.brand}) = lower(${brand})`,
      ),
    )
    .limit(1);
  return row?.productId ?? null;
}

export async function mergeProductSpecs(db: Executor, productId: string, specs: Specs) {
  if (Object.keys(specs).length === 0) return;
  await db
    .update(product)
    .set({ specs: sql`${JSON.stringify(specs)}::jsonb || ${product.specs}`, updatedAt: new Date() })
    .where(eq(product.id, productId));
}

export type MatchMethod = "ean" | "mpn" | "sku";

export type EnsureInput = {
  offerId: string;
  merchantSlug: string;
  sku: string;
  currentProductId: string | null;
  category: CategorySlug;
  categoryId: number;
  title: string;
  brand?: string;
  ean?: string;
  mpn?: string;
  specs: Specs;
  condition?: "new" | "refurbished" | "used";
};

export type EnsureResult = {
  productId: string | null;
  method: MatchMethod;
  created: boolean;
  merged: boolean;
};

async function addIdentifiers(db: Executor, productId: string, ean?: string, mpn?: string) {
  const rows: { productId: string; type: "ean" | "mpn"; value: string }[] = [];
  if (ean) rows.push({ productId, type: "ean", value: ean });
  if (mpn) rows.push({ productId, type: "mpn", value: mpn });
  if (rows.length > 0) await db.insert(productIdentifier).values(rows).onConflictDoNothing();
}

async function dropIfEmpty(db: Executor, productId: string) {
  const [left] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(offer)
    .where(eq(offer.productId, productId));
  if (left?.n === 0) await db.delete(product).where(eq(product.id, productId));
}

export async function ensureProduct(db: Database, input: EnsureInput): Promise<EnsureResult> {
  const secondHand = (input.condition ?? "new") !== "new";
  const brand = normalizeBrand(input.brand ?? brandFromTitle(input.title)).slice(0, 100);
  const mpn = input.mpn && brand !== "Inconnu" ? input.mpn : undefined;
  const result = await db.transaction(async (tx): Promise<EnsureResult> => {
    let target: string | null = null;
    let method: MatchMethod = "sku";
    if (input.ean) {
      target = await findByEan(tx, input.ean);
      if (target) method = "ean";
    }
    if (!target && mpn && !secondHand) {
      target = await findByMpn(tx, mpn, brand);
      if (target) method = "mpn";
    }
    let productId: string;
    let created = false;
    let merged = false;
    if (secondHand && !target) {
      await tx
        .update(offer)
        .set({
          productId: null,
          matchStatus: "pending_review",
          matchMethod: null,
          matchConfidence: null,
        })
        .where(eq(offer.id, input.offerId));
      if (input.currentProductId) await dropIfEmpty(tx, input.currentProductId);
      return { productId: null, method: "sku", created: false, merged: false };
    }
    if (target) {
      productId = target;
      merged = input.currentProductId !== null && input.currentProductId !== target;
      await mergeProductSpecs(tx, target, input.specs);
      await addIdentifiers(tx, target, input.ean, mpn);
    } else if (input.currentProductId) {
      productId = input.currentProductId;
      method = input.ean ? "ean" : mpn ? "mpn" : "sku";
      await mergeProductSpecs(tx, productId, input.specs);
      await addIdentifiers(tx, productId, input.ean, mpn);
    } else {
      const model = displayModel(input.title, brand);
      const slug = `${slugify(`${brand} ${model}`).slice(0, 140)}-${slugify(`${input.merchantSlug}-${input.sku}`).slice(0, 50)}`;
      const [row] = await tx
        .insert(product)
        .values({ categoryId: input.categoryId, brand, model, slug, specs: input.specs })
        .onConflictDoNothing()
        .returning({ id: product.id });
      let id = row?.id;
      if (id) created = true;
      else
        id = (await tx.select({ id: product.id }).from(product).where(eq(product.slug, slug)))[0]
          ?.id;
      if (!id) throw new Error("création du produit impossible");
      productId = id;
      method = input.ean ? "ean" : mpn ? "mpn" : "sku";
      await addIdentifiers(tx, productId, input.ean, mpn);
    }
    await tx
      .update(offer)
      .set({ productId, matchStatus: "matched", matchMethod: method, matchConfidence: 1 })
      .where(eq(offer.id, input.offerId));
    if (merged && input.currentProductId) await dropIfEmpty(tx, input.currentProductId);
    return { productId, method, created, merged };
  });
  if (!result.productId) return result;
  if (input.currentProductId === null || result.merged || result.method !== "sku") {
    await bumpStat(db, result.method);
  }
  return result;
}

export type StoredOffer = {
  id: string;
  sku: string;
  productId: string | null;
  isNew: boolean;
  priceChanged: boolean;
  marketplace: boolean;
};

export async function upsertOffers(
  db: Database,
  merchantId: number,
  offers: Offer[],
  categoryOf?: (offer: Offer) => number | undefined,
): Promise<StoredOffer[]> {
  if (offers.length === 0) return [];
  return db.transaction(async (tx) => {
    const skus = offers.map((entry) => entry.sku);
    const existing = await tx
      .select()
      .from(offer)
      .where(and(eq(offer.merchantId, merchantId), inArray(offer.merchantSku, skus)));
    const bySku = new Map(existing.map((row) => [row.merchantSku, row]));
    const lastPoints = new Map<string, { price: number; availability: string; at: Date }>();
    if (existing.length > 0) {
      const ids = sql.join(
        existing.map((row) => sql`${row.id}::uuid`),
        sql`, `,
      );
      const rows = await tx.execute<{
        offer_id: string;
        price_cents: number;
        availability: string;
        recorded_at: Date;
      }>(sql`
        select distinct on (offer_id) offer_id, price_cents, availability, recorded_at
        from price_history where offer_id in (${ids})
        order by offer_id, recorded_at desc
      `);
      for (const row of rows.rows) {
        lastPoints.set(row.offer_id, {
          price: row.price_cents,
          availability: row.availability,
          at: new Date(row.recorded_at),
        });
      }
    }
    const now = new Date();
    const dayAgo = now.getTime() - 24 * 3_600_000;
    const stored: StoredOffer[] = [];
    for (const entry of offers) {
      const current = bySku.get(entry.sku);
      if (!current) {
        const [created] = await tx
          .insert(offer)
          .values({
            merchantId,
            merchantSku: entry.sku,
            url: entry.url,
            title: entry.title,
            priceCents: entry.priceCents,
            currency: entry.currency,
            availability: entry.availability,
            condition: entry.condition,
            categoryId: categoryOf?.(entry),
            lastSeenAt: now,
          })
          .returning({ id: offer.id });
        if (!created) continue;
        await tx.execute(sql`
          insert into price_history (offer_id, price_cents, availability, recorded_at)
          values (${created.id}, ${entry.priceCents}, ${entry.availability}, ${now})
        `);
        stored.push({
          id: created.id,
          sku: entry.sku,
          productId: null,
          isNew: true,
          priceChanged: true,
          marketplace: false,
        });
        continue;
      }
      await tx
        .update(offer)
        .set({
          url: entry.url,
          title: entry.title,
          priceCents: entry.priceCents,
          currency: entry.currency,
          availability: entry.availability,
          condition: entry.condition,
          ...(categoryOf?.(entry) ? { categoryId: categoryOf(entry) } : {}),
          lastSeenAt: now,
        })
        .where(eq(offer.id, current.id));
      const last = lastPoints.get(current.id);
      const changed =
        !last || last.price !== entry.priceCents || last.availability !== entry.availability;
      if (changed || (last && last.at.getTime() < dayAgo)) {
        await tx.execute(sql`
          insert into price_history (offer_id, price_cents, availability, recorded_at)
          values (${current.id}, ${entry.priceCents}, ${entry.availability}, ${now})
        `);
      }
      stored.push({
        id: current.id,
        sku: entry.sku,
        productId: current.productId,
        isNew: false,
        priceChanged: changed,
        marketplace: current.marketplace,
      });
    }
    return stored;
  });
}

export async function titlesOfOtherMerchants(db: Database, merchantId: number) {
  const rows = await db
    .select({ title: offer.title })
    .from(offer)
    .where(sql`${offer.merchantId} <> ${merchantId}`);
  return rows.map((row) => row.title);
}

export async function recomputeStats(db: Database, productIds: string[]) {
  const unique = [...new Set(productIds)];
  if (unique.length === 0) return;
  const ids = sql.join(
    unique.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  await db.execute(sql`
    insert into product_price_stats
      (product_id, best_price_cents, best_offer_id, avg30d_cents, min30d_cents, updated_at)
    select p.id, best.price_cents, best.id, h.avg_price, h.min_price, now()
    from product p
    left join lateral (
      select o.id, o.price_cents from offer o
      where o.product_id = p.id and o.availability = 'in_stock' and o.condition = 'new'
        and o.last_seen_at > now() - interval '3 days'
      order by o.price_cents asc limit 1
    ) best on true
    left join lateral (
      select round(avg(ph.price_cents))::int as avg_price, min(ph.price_cents) as min_price
      from price_history ph join offer o2 on o2.id = ph.offer_id
      where o2.product_id = p.id and o2.condition = 'new' and ph.availability = 'in_stock'
        and ph.recorded_at > now() - interval '30 days'
    ) h on true
    where p.id in (${ids})
    on conflict (product_id) do update set
      best_price_cents = excluded.best_price_cents,
      best_offer_id = excluded.best_offer_id,
      avg30d_cents = excluded.avg30d_cents,
      min30d_cents = excluded.min30d_cents,
      updated_at = excluded.updated_at
  `);
}

export type DealRow = {
  externalId: string;
  title: string;
  url: string;
  priceCents: number | null;
  merchantId: number | null;
  publishedAt: Date;
};

export async function upsertDeals(db: Database, sourceId: number, deals: DealRow[]) {
  let inserted = 0;
  for (const entry of deals) {
    const rows = await db
      .insert(deal)
      .values({ sourceId, ...entry })
      .onConflictDoUpdate({
        target: [deal.sourceId, deal.externalId],
        set: { title: entry.title, priceCents: entry.priceCents, merchantId: entry.merchantId },
      })
      .returning({ id: deal.id, created: sql<boolean>`(xmax = 0)` });
    if (rows[0]?.created) inserted += 1;
  }
  return inserted;
}

export type OfferRow = typeof offer.$inferSelect;

export async function neverOpenedOffers(db: Database, merchantId: number, limit: number) {
  return db
    .select()
    .from(offer)
    .where(
      and(
        eq(offer.merchantId, merchantId),
        eq(offer.marketplace, false),
        isNull(offer.detailCheckedAt),
      ),
    )
    .orderBy(asc(offer.createdAt))
    .limit(limit);
}

export async function oldestStaleOffer(db: Database, merchantId: number, before: Date) {
  const [row] = await db
    .select()
    .from(offer)
    .where(
      and(
        eq(offer.merchantId, merchantId),
        eq(offer.marketplace, false),
        lt(offer.lastSeenAt, before),
        or(isNull(offer.detailCheckedAt), lt(offer.detailCheckedAt, before)),
      ),
    )
    .orderBy(asc(offer.lastSeenAt))
    .limit(1);
  return row ?? null;
}

export async function markDetailChecked(db: Database, offerId: string) {
  await db.update(offer).set({ detailCheckedAt: new Date() }).where(eq(offer.id, offerId));
}

export async function deleteOffersWithProducts(db: Database, offerIds: string[]) {
  if (offerIds.length === 0) return [];
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ productId: offer.productId })
      .from(offer)
      .where(inArray(offer.id, offerIds));
    await tx.delete(offer).where(inArray(offer.id, offerIds));
    const productIds = [...new Set(rows.flatMap((row) => (row.productId ? [row.productId] : [])))];
    for (const id of productIds) await dropIfEmpty(tx, id);
    return productIds;
  });
}

export async function unlinkOffer(db: Database, offerId: string, productId: string) {
  await db.transaction(async (tx) => {
    await tx
      .update(offer)
      .set({
        productId: null,
        matchStatus: "pending_review",
        matchMethod: null,
        matchConfidence: null,
      })
      .where(eq(offer.id, offerId));
    await dropIfEmpty(tx, productId);
  });
}

export async function markMarketplace(db: Database, offerId: string, productId: string | null) {
  await db.transaction(async (tx) => {
    await tx
      .update(offer)
      .set({
        marketplace: true,
        productId: null,
        matchStatus: "pending_review",
        matchMethod: null,
        matchConfidence: null,
      })
      .where(eq(offer.id, offerId));
    if (productId) await dropIfEmpty(tx, productId);
  });
}
