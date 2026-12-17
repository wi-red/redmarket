import type { Database } from "@redmarket/db";
import { type SQL, sql } from "drizzle-orm";
import type { BooleanFilter, ChoiceFilter, FilterDefinition, RangeFilter } from "./definitions.ts";
import type { ParsedList, Sort } from "./query.ts";
import { PAGE_SIZE } from "./schemas.ts";

export type ListFilters = {
  terms: string[];
  categories?: string[];
  legacy: ParsedList["legacy"];
  choices: ParsedList["choices"];
  ranges: ParsedList["ranges"];
  booleans: string[];
  priceEur: ParsedList["priceEur"];
  filters: FilterDefinition[];
  sort: Sort;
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

const spec = (key: string) => sql`(p.specs -> (${key}::text))`;
const inList = (values: string[]) =>
  sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );

function listConditions(filters: ListFilters): SQL {
  const conditions: SQL[] = [sql`true`];
  for (const term of filters.terms) {
    conditions.push(sql`(p.brand || ' ' || p.model) ilike ${contains(term)}`);
  }
  if (filters.categories) conditions.push(sql`c.slug in (${inList(filters.categories)})`);
  const { legacy } = filters;
  if (legacy.chip) conditions.push(sql`p.specs->>'chipModel' ilike ${contains(legacy.chip)}`);
  if (legacy.memoryGb !== undefined) {
    conditions.push(
      sql`jsonb_typeof(p.specs->'memoryGb') = 'number' and p.specs->'memoryGb' >= to_jsonb(${legacy.memoryGb}::int)`,
    );
  }
  if (legacy.socket) {
    conditions.push(sql`upper(p.specs->>'socket') = ${legacy.socket.toUpperCase()}`);
  }
  if (legacy.capacityGb !== undefined) {
    conditions.push(
      sql`jsonb_typeof(p.specs->'capacityGb') = 'number' and p.specs->'capacityGb' >= to_jsonb(${legacy.capacityGb}::int)`,
    );
  }
  if (legacy.interface) conditions.push(sql`p.specs->>'interface' = ${legacy.interface}`);

  for (const filter of filters.filters) {
    if (filter.kind === "choice") {
      const values = filters.choices[filter.key];
      if (!values) continue;
      conditions.push(
        filter.array
          ? sql`jsonb_typeof(${spec(filter.key)}) = 'array' and exists (
              select 1 from jsonb_array_elements_text(
                case when jsonb_typeof(${spec(filter.key)}) = 'array' then ${spec(filter.key)} else '[]'::jsonb end
              ) as e(value) where e.value in (${inList(values)}))`
          : sql`(p.specs ->> (${filter.key}::text)) in (${inList(values)})`,
      );
    } else if (filter.kind === "range") {
      const range = filters.ranges[filter.key];
      if (!range) continue;
      conditions.push(sql`jsonb_typeof(${spec(filter.key)}) = 'number'`);
      if (range.min !== undefined) {
        conditions.push(sql`${spec(filter.key)} >= to_jsonb(${range.min}::numeric)`);
      }
      if (range.max !== undefined) {
        conditions.push(sql`${spec(filter.key)} <= to_jsonb(${range.max}::numeric)`);
      }
    } else if (filters.booleans.includes(filter.key)) {
      conditions.push(sql`${spec(filter.key)} = 'true'::jsonb`);
    }
  }
  if (filters.priceEur.min !== undefined) {
    conditions.push(sql`bo.best >= ${filters.priceEur.min * 100}`);
  }
  if (filters.priceEur.max !== undefined) {
    conditions.push(sql`bo.best <= ${filters.priceEur.max * 100}`);
  }
  return sql.join(conditions, sql` and `);
}

const ORDERS: Record<Sort, SQL> = {
  relevance: sql`(bo.best is null), coalesce(bo.merchants, 0) desc, bo.best asc nulls last, p.brand, p.model, p.slug`,
  price_asc: sql`bo.best asc nulls last, p.brand, p.model, p.slug`,
  price_desc: sql`bo.best desc nulls last, p.brand, p.model, p.slug`,
};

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
        order by ${ORDERS[filters.sort]}
        limit ${PAGE_SIZE} offset ${offset}`);
      const count = await db.execute<{ total: number }>(sql`
        select count(*)::int as total
        from product p join category c on c.id = p.category_id
        ${bestOffer}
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
      const result = await db.execute<{ slug: string; name: string; product_count: number }>(sql`
        select c.slug, c.name, count(p.id)::int as product_count
        from category c left join product p on p.category_id = c.id
        group by c.id order by c.name`);
      return result.rows;
    },

    async choiceFacet(slugs: string[], filter: ChoiceFilter) {
      const result = filter.array
        ? await db.execute<{ value: string; n: number }>(sql`
            select e.value, count(*)::int as n
            from product p join category c on c.id = p.category_id
            cross join lateral jsonb_array_elements_text(
              case when jsonb_typeof(${spec(filter.key)}) = 'array' then ${spec(filter.key)} else '[]'::jsonb end
            ) as e(value)
            where c.slug in (${inList(slugs)})
            group by e.value`)
        : await db.execute<{ value: string; n: number }>(sql`
            select p.specs ->> (${filter.key}::text) as value, count(*)::int as n
            from product p join category c on c.id = p.category_id
            where c.slug in (${inList(slugs)})
              and jsonb_typeof(${spec(filter.key)}) in ('string', 'number')
            group by 1`);
      return result.rows;
    },

    async rangeFacet(slugs: string[], filter: RangeFilter) {
      const result = await db.execute<{ min: string | null; max: string | null }>(sql`
        select min(case when jsonb_typeof(${spec(filter.key)}) = 'number' then (p.specs ->> (${filter.key}::text))::numeric end) as min,
          max(case when jsonb_typeof(${spec(filter.key)}) = 'number' then (p.specs ->> (${filter.key}::text))::numeric end) as max
        from product p join category c on c.id = p.category_id
        where c.slug in (${inList(slugs)}) and jsonb_typeof(${spec(filter.key)}) = 'number'`);
      const row = result.rows[0];
      return {
        min: row?.min == null ? null : Number(row.min),
        max: row?.max == null ? null : Number(row.max),
      };
    },

    async booleanFacet(slugs: string[], filter: BooleanFilter) {
      const result = await db.execute<{ n: number }>(sql`
        select count(*)::int as n
        from product p join category c on c.id = p.category_id
        where c.slug in (${inList(slugs)}) and ${spec(filter.key)} = 'true'::jsonb`);
      return result.rows[0]?.n ?? 0;
    },

    async priceRange(slugs: string[]) {
      const result = await db.execute<{ min: number | null; max: number | null }>(sql`
        select min(bo.best)::int as min, max(bo.best)::int as max
        from product p join category c on c.id = p.category_id
        ${bestOffer}
        where c.slug in (${inList(slugs)})`);
      return { min: result.rows[0]?.min ?? null, max: result.rows[0]?.max ?? null };
    },
  };
}

export type CatalogRepository = ReturnType<typeof createCatalogRepository>;
export type { ProductRow };
export { iso };
