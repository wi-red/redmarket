import { z } from "zod";

const slug = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9][a-z0-9.-]*$/);

export const PAGE_SIZE = 24;
export const MAX_PAGE = 50;

export const rawQuerySchema = z.record(z.string(), z.union([z.string(), z.array(z.string())]));

export const slugParamsSchema = z.strictObject({ slug });

export const dealsQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const indicatorSchema = z.enum(["good", "normal", "high", "unknown"]);
export const conditionSchema = z.enum(["new", "refurbished", "used"]);
const availabilitySchema = z.enum(["in_stock", "out_of_stock", "preorder", "unknown"]);

const productBase = {
  slug: z.string(),
  name: z.string(),
  category: z.object({ slug: z.string(), name: z.string() }),
  specs: z.record(z.string(), z.unknown()),
  bestPriceCents: z.number().int().nullable(),
  bestRefurbishedPriceCents: z.number().int().nullable(),
  priceIndicator: indicatorSchema,
  deltaPct: z.number().nullable(),
};

export const productListSchema = z.object({
  items: z.array(z.object({ ...productBase, merchantCount: z.number().int() })),
  unmatchedOffers: z.array(
    z.object({
      title: z.string(),
      merchant: z.object({ slug: z.string(), name: z.string() }),
      priceCents: z.number().int(),
      currency: z.string(),
      condition: conditionSchema,
      url: z.string(),
    }),
  ),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export const productDetailSchema = z.object({
  ...productBase,
  currency: z.string(),
  offers: z.array(
    z.object({
      merchant: z.object({ slug: z.string(), name: z.string() }),
      priceCents: z.number().int(),
      currency: z.string(),
      availability: availabilitySchema,
      condition: conditionSchema,
      url: z.string(),
      lastSeenAt: z.string(),
    }),
  ),
  history: z.array(
    z.object({
      day: z.string(),
      merchant: z.string(),
      priceCents: z.number().int(),
    }),
  ),
});

export const dealsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      priceCents: z.number().int().nullable(),
      previousPriceCents: z.number().int().nullable(),
      url: z.string(),
      source: z.string(),
      publishedAt: z.string(),
    }),
  ),
});

const facetOption = z.object({ value: z.string(), label: z.string(), count: z.number().int() });

const filterViewSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("choice"),
    key: z.string(),
    label: z.string(),
    param: z.string(),
    options: z.array(facetOption),
  }),
  z.object({
    kind: z.literal("range"),
    key: z.string(),
    label: z.string(),
    unit: z.string(),
    paramMin: z.string(),
    paramMax: z.string(),
    min: z.number().nullable(),
    max: z.number().nullable(),
  }),
  z.object({
    kind: z.literal("boolean"),
    key: z.string(),
    label: z.string(),
    param: z.string(),
    count: z.number().int(),
  }),
]);

export const categoriesSchema = z.object({
  items: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      group: z.string().nullable(),
      productCount: z.number().int(),
      filters: z.array(filterViewSchema),
    }),
  ),
  groups: z.array(
    z.object({ slug: z.string(), name: z.string(), categories: z.array(z.string()) }),
  ),
});
