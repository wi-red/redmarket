import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { timestamptz } from "./columns.ts";

export const sourceStatus = pgEnum("source_status", ["ok", "error", "disabled"]);
export const identifierType = pgEnum("identifier_type", ["ean", "mpn"]);
export const availability = pgEnum("availability", [
  "in_stock",
  "out_of_stock",
  "preorder",
  "unknown",
]);
export const matchStatus = pgEnum("match_status", ["matched", "pending_review", "rejected"]);
export const matchMethod = pgEnum("match_method", ["ean", "sku", "mpn", "fuzzy", "manual", "llm"]);
export const itemCondition = pgEnum("item_condition", ["new", "refurbished", "used"]);
export const reviewStatus = pgEnum("review_status", ["open", "resolved"]);

export const category = pgTable("category", {
  id: smallint().primaryKey().generatedAlwaysAsIdentity(),
  slug: varchar({ length: 50 }).notNull().unique(),
  name: varchar({ length: 100 }).notNull(),
  specsSchemaVersion: smallint().notNull().default(1),
});

export const product = pgTable(
  "product",
  {
    id: uuid().primaryKey().defaultRandom(),
    categoryId: smallint()
      .notNull()
      .references(() => category.id, { onDelete: "restrict" }),
    brand: varchar({ length: 100 }).notNull(),
    model: varchar({ length: 200 }).notNull(),
    slug: varchar({ length: 200 }).notNull().unique(),
    specs: jsonb().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("product_category_id_idx").on(t.categoryId),
    index("product_name_trgm_idx").using(
      "gin",
      sql`(${t.brand} || ' ' || ${t.model}) gin_trgm_ops`,
    ),
  ],
);

export const productIdentifier = pgTable(
  "product_identifier",
  {
    productId: uuid()
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    type: identifierType().notNull(),
    value: varchar({ length: 64 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.type, t.value] }),
    index("product_identifier_product_id_idx").on(t.productId),
  ],
);

export const merchant = pgTable("merchant", {
  id: smallint().primaryKey().generatedAlwaysAsIdentity(),
  slug: varchar({ length: 50 }).notNull().unique(),
  name: varchar({ length: 100 }).notNull(),
  country: char({ length: 2 }).notNull(),
  enabled: boolean().notNull().default(false),
  status: sourceStatus().notNull().default("ok"),
  lastSuccessAt: timestamptz(),
  lastError: varchar({ length: 500 }),
  duplicateOfId: smallint().references((): AnyPgColumn => merchant.id, { onDelete: "set null" }),
  duplicateReleasedAt: timestamptz(),
});

export const listCrawl = pgTable(
  "list_crawl",
  {
    merchantId: smallint()
      .notNull()
      .references(() => merchant.id, { onDelete: "cascade" }),
    url: varchar({ length: 2048 }).notNull(),
    startedAt: timestamptz(),
    completedAt: timestamptz(),
  },
  (t) => [primaryKey({ columns: [t.merchantId, t.url] })],
);

export const offer = pgTable(
  "offer",
  {
    id: uuid().primaryKey().defaultRandom(),
    merchantId: smallint()
      .notNull()
      .references(() => merchant.id, { onDelete: "restrict" }),
    merchantSku: varchar({ length: 200 }).notNull(),
    productId: uuid().references(() => product.id, { onDelete: "set null" }),
    url: varchar({ length: 2048 }).notNull(),
    affiliateUrl: varchar({ length: 2048 }),
    title: varchar({ length: 300 }).notNull(),
    priceCents: integer().notNull(),
    currency: char({ length: 3 }).notNull(),
    availability: availability().notNull().default("unknown"),
    condition: itemCondition().notNull().default("new"),
    marketplace: boolean().notNull().default(false),
    categoryId: smallint().references(() => category.id, { onDelete: "set null" }),
    lastSeenAt: timestamptz().notNull().defaultNow(),
    detailCheckedAt: timestamptz(),
    matchStatus: matchStatus().notNull().default("pending_review"),
    matchMethod: matchMethod(),
    matchConfidence: real(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    unique("offer_merchant_sku_unique").on(t.merchantId, t.merchantSku),
    index("offer_product_id_idx").on(t.productId),
    index("offer_match_status_idx").on(t.matchStatus),
    index("offer_merchant_seen_idx").on(t.merchantId, t.lastSeenAt),
    check("offer_price_non_negative", sql`${t.priceCents} >= 0`),
    check("offer_url_https", sql`${t.url} like 'https://%'`),
    check(
      "offer_affiliate_url_https",
      sql`${t.affiliateUrl} is null or ${t.affiliateUrl} like 'https://%'`,
    ),
    check(
      "offer_match_confidence_range",
      sql`${t.matchConfidence} is null or (${t.matchConfidence} >= 0 and ${t.matchConfidence} <= 1)`,
    ),
  ],
);

export const priceHistory = pgTable(
  "price_history",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    offerId: uuid()
      .notNull()
      .references(() => offer.id, { onDelete: "cascade" }),
    priceCents: integer().notNull(),
    availability: availability().notNull(),
    recordedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("price_history_offer_recorded_idx").on(t.offerId, t.recordedAt),
    check("price_history_price_non_negative", sql`${t.priceCents} >= 0`),
  ],
);

export const productPriceStats = pgTable("product_price_stats", {
  productId: uuid()
    .primaryKey()
    .references(() => product.id, { onDelete: "cascade" }),
  bestPriceCents: integer(),
  bestOfferId: uuid().references(() => offer.id, { onDelete: "set null" }),
  avg30dCents: integer(),
  min30dCents: integer(),
  updatedAt: timestamptz().notNull().defaultNow(),
});

export const matchReview = pgTable(
  "match_review",
  {
    id: uuid().primaryKey().defaultRandom(),
    offerId: uuid()
      .notNull()
      .references(() => offer.id, { onDelete: "cascade" }),
    candidates: jsonb().notNull().default(sql`'[]'::jsonb`),
    reason: varchar({ length: 500 }).notNull(),
    status: reviewStatus().notNull().default("open"),
    createdAt: timestamptz().notNull().defaultNow(),
    resolvedAt: timestamptz(),
  },
  (t) => [unique("match_review_offer_id_unique").on(t.offerId)],
);

export const normalizationStats = pgTable(
  "normalization_stats",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    day: date({ mode: "string" }).notNull(),
    method: varchar({ length: 20 }).notNull(),
    count: integer().notNull().default(0),
  },
  (t) => [unique("normalization_stats_day_method_unique").on(t.day, t.method)],
);

export const dealSourceKind = pgEnum("deal_source_kind", ["rss", "api"]);

export const dealSource = pgTable("deal_source", {
  id: smallint().primaryKey().generatedAlwaysAsIdentity(),
  slug: varchar({ length: 50 }).notNull().unique(),
  name: varchar({ length: 100 }).notNull(),
  kind: dealSourceKind().notNull(),
  enabled: boolean().notNull().default(false),
  status: sourceStatus().notNull().default("ok"),
  lastSuccessAt: timestamptz(),
});

export const deal = pgTable(
  "deal",
  {
    id: uuid().primaryKey().defaultRandom(),
    sourceId: smallint()
      .notNull()
      .references(() => dealSource.id, { onDelete: "restrict" }),
    externalId: varchar({ length: 200 }).notNull(),
    title: varchar({ length: 300 }).notNull(),
    url: varchar({ length: 2048 }).notNull(),
    priceCents: integer(),
    previousPriceCents: integer(),
    merchantId: smallint().references(() => merchant.id, { onDelete: "set null" }),
    productId: uuid().references(() => product.id, { onDelete: "set null" }),
    publishedAt: timestamptz().notNull(),
    expiresAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    unique("deal_source_external_unique").on(t.sourceId, t.externalId),
    index("deal_published_at_idx").on(t.publishedAt),
    index("deal_product_id_idx").on(t.productId),
    check("deal_url_https", sql`${t.url} like 'https://%'`),
    check("deal_price_non_negative", sql`${t.priceCents} is null or ${t.priceCents} >= 0`),
  ],
);
