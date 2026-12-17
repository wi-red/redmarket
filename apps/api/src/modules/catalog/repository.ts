import type { Database } from "@redmarket/db";
import { type SQL, sql } from "drizzle-orm";
import { PAGE_SIZE } from "./schemas.ts";

export type ListFilters = {
  terms: string[];
  category?: string;
  chip?: string;
  memoryGb?: number;
  socket?: string;
  capacityGb?: number;
  interface?: string;
  page: number;
};

export const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
const contains = (value: string) => `%${escapeLike(value)}%`;

const iso = (value: Date | string) => new Date(value).toISOString();

type ProductRow = {
  slug: string;
  brand: string;
  model: string;
  specs: Record<string, unknown>;
  category_slug: string;
  category_name: string;
  best: number | null;
  merchants: number | null;
  best_refurbished: number | null;
  avg30d_cents: number | null;
  min30d_cents: number | null;
  history_days: number | string | null;
};

const bestOffer = sql`
  left join lateral (
    select (min(o.price_cents) filter (where o.condition = 'new'))::int as best,
      (count(distinct o.merchant_id) filter (where o.condition = 'new'))::int as merchants,
      (min(o.price_cents) filter (where o.condition <> 'new'))::int as best_refurbished
    from offer o join merchant m on m.id = o.merchant_id
    where o.product_id = p.id and o.match_status = 'matched'
      and o.availability = 'in_stock' and m.enabled
  ) bo on true
  left join lateral (
    select extract(epoch from (now() - min(ph.recorded_at))) / 86400 as history_days
    from price_history ph join offer o2 on o2.id = ph.offer_id
    where o2.product_id = p.id and o2.condition = 'new'
  ) hd on true
  left join product_price_stats st on st.product_id = p.id`;

const productColumns = sql`
  p.slug, p.brand, p.model, p.specs,
  c.slug as category_slug, c.name as category_name,
  bo.best, bo.merchants, bo.best_refurbished, st.avg30d_cents, st.min30d_cents, hd.history_days`;

function listConditions(filters: ListFilters): SQL {
  const conditions: SQL[] = [sql`true`];
  for (const term of filters.terms) {
    conditions.push(sql`(p.brand || ' ' || p.model) ilike ${contains(term)}`);
  }
  if (filters.category) conditions.push(sql`c.slug = ${filters.category}`);
  if (filters.chip) conditions.push(sql`p.specs->>'chipModel' ilike ${contains(filters.chip)}`);
  if (filters.memoryGb !== undefined) {
    conditions.push(
      sql`jsonb_typeof(p.specs->'memoryGb') = 'number' and p.specs->'memoryGb' >= to_jsonb(${filters.memoryGb}::int)`,
    );
  }
  if (filters.socket)
    conditions.push(sql`upper(p.specs->>'socket') = ${filters.socket.toUpperCase()}`);
  if (filters.capacityGb !== undefined) {
    conditions.push(
      sql`jsonb_typeof(p.specs->'capacityGb') = 'number' and p.specs->'capacityGb' >= to_jsonb(${filters.capacityGb}::int)`,
    );
  }
  if (filters.interface) conditions.push(sql`p.specs->>'interface' = ${filters.interface}`);
  return sql.join(conditions, sql` and `);
}

export function createCatalogRepository(db: Database) {
  return {
    async listProducts(filters: ListFilters) {
      const where = listConditions(filters);
      const offset = (filters.page - 1) * PAGE_SIZE;
      const rows = await db.execute<ProductRow>(sql`
        select ${productColumns}
        from product p join category c on c.id = p.category_id
        ${bestOffer}
        where ${where}
        order by bo.best asc nulls last, p.brand, p.model, p.slug
        limit ${PAGE_SIZE} offset ${offset}`);
      const count = await db.execute<{ total: number }>(sql`
        select count(*)::int as total
        from product p join category c on c.id = p.category_id
        where ${where}`);
      return { rows: rows.rows, total: count.rows[0]?.total ?? 0 };
    },

    async unmatchedOffers(terms: string[]) {
      if (terms.length === 0) return [];
      const conditions = sql.join(
        terms.map((term) => sql`o.title ilike ${contains(term)}`),
        sql` and `,
      );
      const result = await db.execute<{
        title: string;
        price_cents: number;
        currency: string;
        condition: string;
        url: string;
        merchant_slug: string;
        merchant_name: string;
      }>(sql`
        select o.title, o.price_cents, o.currency, o.condition, o.url,
          m.slug as merchant_slug, m.name as merchant_name
        from offer o join merchant m on m.id = o.merchant_id
        where o.product_id is null and o.availability = 'in_stock' and m.enabled and ${conditions}
        order by o.price_cents asc, o.id
        limit 10`);
      return result.rows;
    },

    async findProduct(slug: string) {
      const result = await db.execute<ProductRow & { id: string }>(sql`
        select p.id, ${productColumns}
        from product p join category c on c.id = p.category_id
        ${bestOffer}
        where p.slug = ${slug}
        limit 1`);
      return result.rows[0];
    },

    async productOffers(productId: string) {
      const result = await db.execute<{
        price_cents: number;
        currency: string;
        availability: string;
        condition: string;
        url: string;
        last_seen_at: Date;
        merchant_slug: string;
        merchant_name: string;
      }>(sql`
        select o.price_cents, o.currency, o.availability, o.condition, o.url, o.last_seen_at,
          m.slug as merchant_slug, m.name as merchant_name
        from offer o join merchant m on m.id = o.merchant_id
        where o.product_id = ${productId} and o.match_status = 'matched' and m.enabled
        order by (o.condition = 'new') desc, (o.availability = 'in_stock') desc, o.price_cents asc, o.id`);
      return result.rows;
    },

    async productHistory(productId: string) {
      const result = await db.execute<{ day: string; merchant: string; price_cents: number }>(sql`
        select to_char((ph.recorded_at at time zone 'UTC')::date, 'YYYY-MM-DD') as day,
          m.slug as merchant, min(ph.price_cents)::int as price_cents
        from price_history ph
        join offer o on o.id = ph.offer_id
        join merchant m on m.id = o.merchant_id
        where o.product_id = ${productId} and o.match_status = 'matched' and m.enabled
          and o.condition = 'new' and ph.availability = 'in_stock' and ph.recorded_at >= now() - interval '30 days'
        group by 1, 2
        order by 1, 2`);
      return result.rows;
    },

    async latestDeals(limit: number) {
      const result = await db.execute<{
        id: string;
        title: string;
        price_cents: number | null;
        previous_price_cents: number | null;
        url: string;
        published_at: Date;
        source_name: string;
      }>(sql`
        select d.id, d.title, d.price_cents, d.previous_price_cents, d.url, d.published_at,
          s.name as source_name
        from deal d join deal_source s on s.id = d.source_id
        where s.enabled and (d.expires_at is null or d.expires_at > now())
        order by d.published_at desc, d.id
        limit ${limit}`);
      return result.rows;
    },

    async categories() {
      const result = await db.execute<{ slug: string; name: string }>(
        sql`select slug, name from category order by name`,
      );
      return result.rows;
    },
  };
}

export type CatalogRepository = ReturnType<typeof createCatalogRepository>;
export type { ProductRow };
export { iso };
