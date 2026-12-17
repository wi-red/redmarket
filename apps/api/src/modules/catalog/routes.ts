import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { HttpError } from "../../plugins/errors.ts";
import { categorySlugsFor, filtersFor } from "./definitions.ts";
import { buildCategories } from "./facets.ts";
import { priceIndicator } from "./price-indicator.ts";
import { parseListQuery } from "./query.ts";
import { type CatalogRepository, iso, type ProductRow } from "./repository.ts";
import {
  categoriesSchema,
  dealsQuerySchema,
  dealsSchema,
  PAGE_SIZE,
  productDetailSchema,
  productListSchema,
  rawQuerySchema,
  slugParamsSchema,
} from "./schemas.ts";

const CATEGORIES_TTL_MS = 60_000;

const summarize = (row: ProductRow) => {
  const { indicator, deltaPct } = priceIndicator({
    bestCents: row.best,
    avgCents: row.avg30d_cents,
    minCents: row.min30d_cents,
    historyDays: Number(row.history_days ?? 0),
  });
  return {
    slug: row.slug,
    name: `${row.brand} ${row.model}`,
    category: { slug: row.category_slug, name: row.category_name },
    specs: row.specs,
    bestPriceCents: row.best,
    bestRefurbishedPriceCents: row.best_refurbished,
    priceIndicator: indicator,
    deltaPct,
  };
};

export async function registerCatalogRoutes(app: FastifyInstance, repository: CatalogRepository) {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/products",
    { schema: { querystring: rawQuerySchema, response: { 200: productListSchema } } },
    async (request) => {
      const parsed = parseListQuery(request.query);
      if (!parsed) {
        throw new HttpError(400, "validation_error", "Requête invalide");
      }
      const terms = (parsed.q ?? "").split(/\s+/).filter(Boolean).slice(0, 6);
      const { page } = parsed;
      const [{ rows, total }, unmatched] = await Promise.all([
        repository.listProducts({
          terms,
          categories: parsed.category ? categorySlugsFor(parsed.category) : undefined,
          legacy: parsed.legacy,
          choices: parsed.choices,
          ranges: parsed.ranges,
          booleans: parsed.booleans,
          priceEur: parsed.priceEur,
          filters: filtersFor(parsed.category) ?? [],
          sort: parsed.sort,
          page,
        }),
        repository.unmatchedOffers(terms),
      ]);
      return {
        items: rows.map((row) => ({ ...summarize(row), merchantCount: row.merchants ?? 0 })),
        unmatchedOffers: unmatched.map((offer) => ({
          title: offer.title,
          merchant: { slug: offer.merchant_slug, name: offer.merchant_name },
          priceCents: offer.price_cents,
          currency: offer.currency,
          condition: offer.condition as "new",
          url: offer.url,
        })),
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE),
      };
    },
  );

  typed.get(
    "/api/products/:slug",
    { schema: { params: slugParamsSchema, response: { 200: productDetailSchema } } },
    async (request) => {
      const found = await repository.findProduct(request.params.slug);
      if (!found) {
        throw new HttpError(404, "not_found", "Introuvable");
      }
      const [offers, history] = await Promise.all([
        repository.productOffers(found.id),
        repository.productHistory(found.id),
      ]);
      return {
        ...summarize(found),
        currency: offers[0]?.currency ?? "EUR",
        offers: offers.map((offer) => ({
          merchant: { slug: offer.merchant_slug, name: offer.merchant_name },
          priceCents: offer.price_cents,
          currency: offer.currency,
          availability: offer.availability as "in_stock",
          condition: offer.condition as "new",
          url: offer.url,
          lastSeenAt: iso(offer.last_seen_at),
        })),
        history: history.map((point) => ({
          day: point.day,
          merchant: point.merchant,
          priceCents: point.price_cents,
        })),
      };
    },
  );

  typed.get(
    "/api/deals",
    { schema: { querystring: dealsQuerySchema, response: { 200: dealsSchema } } },
    async (request) => {
      const deals = await repository.latestDeals(request.query.limit);
      return {
        items: deals.map((deal) => ({
          id: deal.id,
          title: deal.title,
          priceCents: deal.price_cents,
          previousPriceCents: deal.previous_price_cents,
          url: deal.url,
          source: deal.source_name,
          publishedAt: iso(deal.published_at),
        })),
      };
    },
  );

  let cached: { at: number; value: Awaited<ReturnType<typeof buildCategories>> } | undefined;
  typed.get("/api/categories", { schema: { response: { 200: categoriesSchema } } }, async () => {
    if (!cached || Date.now() - cached.at > CATEGORIES_TTL_MS) {
      cached = { at: Date.now(), value: await buildCategories(repository) };
    }
    return cached.value;
  });
}
