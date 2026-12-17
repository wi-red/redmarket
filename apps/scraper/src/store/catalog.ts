import {
  category,
  type Database,
  deal,
  dealSource,
  matchReview,
  merchant,
  offer,
  product,
  productIdentifier,
} from "@redmarket/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { CategorySlug, Offer } from "../extract/types.ts";
import { brandFromTitle, type Specs, slugify } from "../normalize/specs.ts";

export type MatchMethod = "ean" | "mpn";

export type Resolution = { productId: string; method: MatchMethod } | null;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Tx;

export async function loadMerchant(db: Database, slug: string) {
  const [row] = await db.select().from(merchant).where(eq(merchant.slug, slug)).limit(1);
  return row ?? null;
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

async function mergeProductSpecs(db: Executor, productId: string, specs: Specs) {
  if (Object.keys(specs).length === 0) return;
  await db
    .update(product)
    .set({ specs: sql`${JSON.stringify(specs)}::jsonb || ${product.specs}`, updatedAt: new Date() })
    .where(eq(product.id, productId));
}

export type ResolveInput = {
  category: CategorySlug;
  categoryId: number;
  title: string;
  brand?: string;
  ean?: string;
  mpn?: string;
  specs: Specs;
};

export async function resolveProduct(db: Database, input: ResolveInput): Promise<Resolution> {
  const brand = (input.brand ?? brandFromTitle(input.title)).slice(0, 100);
  const hasMpn = Boolean(input.mpn) && brand !== "Inconnu";
  if (!input.ean && !hasMpn) return null;
  return db.transaction(async (tx) => {
    let productId: string | null = null;
    let method: MatchMethod | null = null;
    if (input.ean) {
      productId = await findByEan(tx, input.ean);
      if (productId) method = "ean";
    }
    if (!productId && input.mpn && hasMpn) {
      productId = await findByMpn(tx, input.mpn, brand);
      if (productId) method = "mpn";
    }
    if (productId && method) {
      await mergeProductSpecs(tx, productId, input.specs);
      return { productId, method };
    }
    const createdBy: MatchMethod = input.ean ? "ean" : "mpn";
    const slug = `${slugify(`${brand} ${input.title}`).slice(0, 150)}-${slugify(input.ean ?? input.mpn ?? "")}`;
    const [created] = await tx
      .insert(product)
      .values({
        categoryId: input.categoryId,
        brand,
        model: input.title.slice(0, 200),
        slug,
        specs: input.specs,
      })
      .onConflictDoNothing()
      .returning({ id: product.id });
    let id = created?.id;
    if (!id) {
      const [existing] = await tx
        .select({ id: product.id })
        .from(product)
        .where(eq(product.slug, slug));
      id = existing?.id;
    }
    if (!id) return null;
    const identifiers: { productId: string; type: "ean" | "mpn"; value: string }[] = [];
    if (input.ean) identifiers.push({ productId: id, type: "ean", value: input.ean });
    if (input.mpn && hasMpn) identifiers.push({ productId: id, type: "mpn", value: input.mpn });
    if (identifiers.length > 0)
      await tx.insert(productIdentifier).values(identifiers).onConflictDoNothing();
    return { productId: id, method: createdBy };
  });
}

export type StoredOffer = {
  id: string;
  sku: string;
  productId: string | null;
  isNew: boolean;
  priceChanged: boolean;
};

export async function upsertOffers(
  db: Database,
  merchantId: number,
  offers: Offer[],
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
      });
    }
    return stored;
  });
}

export async function linkOffer(
  db: Database,
  offerId: string,
  resolution: { productId: string; method: MatchMethod },
) {
  await db
    .update(offer)
    .set({
      productId: resolution.productId,
      matchStatus: "matched",
      matchMethod: resolution.method,
      matchConfidence: 1,
    })
    .where(and(eq(offer.id, offerId), isNull(offer.productId)));
  await bumpStat(db, resolution.method);
}

export async function noteUnmatched(db: Database, offerId: string, reason: string) {
  await db
    .insert(matchReview)
    .values({ offerId, reason: reason.slice(0, 500), candidates: [] })
    .onConflictDoNothing();
  await bumpStat(db, "unmatched");
}

export async function reviewedOfferIds(db: Database, offerIds: string[]) {
  if (offerIds.length === 0) return new Set<string>();
  const rows = await db
    .select({ offerId: matchReview.offerId })
    .from(matchReview)
    .where(inArray(matchReview.offerId, offerIds));
  return new Set(rows.map((row) => row.offerId));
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
      where o.product_id = p.id and o.availability = 'in_stock'
        and o.last_seen_at > now() - interval '3 days'
      order by o.price_cents asc limit 1
    ) best on true
    left join lateral (
      select round(avg(ph.price_cents))::int as avg_price, min(ph.price_cents) as min_price
      from price_history ph join offer o2 on o2.id = ph.offer_id
      where o2.product_id = p.id and ph.availability = 'in_stock'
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
