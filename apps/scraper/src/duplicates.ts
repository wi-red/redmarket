import type { Database } from "@redmarket/db";
import { merchant } from "@redmarket/db";
import { eq, sql } from "drizzle-orm";
import type { Logger } from "./run/log.ts";

export const MIN_COMMON_PRODUCTS = 20;
export const MIN_SAME_PRICE_RATIO = 0.9;

export type DuplicatePair = {
  older: { id: number; slug: string };
  newer: { id: number; slug: string };
  common: number;
  same: number;
};

type PairRow = {
  older_id: number;
  older_slug: string;
  newer_id: number;
  newer_slug: string;
  common: number;
  same: number;
};

export async function findDuplicatePairs(
  db: Database,
  options: { merchantIds?: number[]; minCommon?: number; ratio?: number } = {},
): Promise<DuplicatePair[]> {
  const minCommon = options.minCommon ?? MIN_COMMON_PRODUCTS;
  const ratio = options.ratio ?? MIN_SAME_PRICE_RATIO;
  const ids = options.merchantIds?.map(Number) ?? [];
  const list = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
  const scope = options.merchantIds
    ? sql`and a.merchant_id in (${list}) and b.merchant_id in (${list})`
    : sql``;
  const result = await db.execute<PairRow>(sql`
    select ma.id as older_id, ma.slug as older_slug, mb.id as newer_id, mb.slug as newer_slug,
           count(*)::int as common,
           (count(*) filter (where a.price_cents = b.price_cents))::int as same
    from offer a
    join offer b on b.product_id = a.product_id and b.merchant_id > a.merchant_id
    join merchant ma on ma.id = a.merchant_id
    join merchant mb on mb.id = b.merchant_id
    where a.condition = 'new' and b.condition = 'new'
      and a.marketplace = false and b.marketplace = false
      and a.match_method = 'ean' and b.match_method = 'ean'
      and a.last_seen_at > now() - interval '7 days'
      and b.last_seen_at > now() - interval '7 days'
      and ma.enabled and mb.enabled
      and ma.duplicate_of_id is null and mb.duplicate_of_id is null
      and mb.duplicate_released_at is null
      ${scope}
    group by ma.id, ma.slug, mb.id, mb.slug
    having count(*) >= ${minCommon}::int
       and count(*) filter (where a.price_cents = b.price_cents) >= ${ratio}::numeric * count(*)
    order by mb.id, ma.id
  `);
  return result.rows.map((row) => ({
    older: { id: row.older_id, slug: row.older_slug },
    newer: { id: row.newer_id, slug: row.newer_slug },
    common: row.common,
    same: row.same,
  }));
}

export async function applyDuplicates(
  db: Database,
  log: Logger,
  options: { merchantIds?: number[]; dryRun?: boolean } = {},
): Promise<DuplicatePair[]> {
  const pairs = await findDuplicatePairs(db, options);
  const applied: DuplicatePair[] = [];
  const flagged = new Set<number>();
  for (const pair of pairs) {
    if (flagged.has(pair.newer.id) || flagged.has(pair.older.id)) continue;
    flagged.add(pair.newer.id);
    applied.push(pair);
    log.info(
      {
        merchant: pair.newer.slug,
        duplicateOf: pair.older.slug,
        common: pair.common,
        samePrice: pair.same,
        dryRun: options.dryRun === true,
      },
      "marchand doublon",
    );
    if (!options.dryRun) {
      await db
        .update(merchant)
        .set({ duplicateOfId: pair.older.id })
        .where(eq(merchant.id, pair.newer.id));
    }
  }
  return applied;
}

export async function releaseDuplicate(db: Database, slug: string, log: Logger): Promise<boolean> {
  const updated = await db
    .update(merchant)
    .set({ duplicateOfId: null, duplicateReleasedAt: new Date() })
    .where(eq(merchant.slug, slug))
    .returning({ id: merchant.id });
  if (updated.length > 0) log.info({ merchant: slug }, "doublon levé, détection désactivée");
  return updated.length > 0;
}

export async function listDuplicates(db: Database) {
  const rows = await db.execute<{ slug: string; of: string }>(sql`
    select m.slug, o.slug as of from merchant m join merchant o on o.id = m.duplicate_of_id
    order by m.slug
  `);
  return rows.rows;
}
