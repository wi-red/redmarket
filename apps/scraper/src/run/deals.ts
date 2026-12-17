import type { Database } from "@redmarket/db";
import type { SafeClient } from "@redmarket/net";
import { dealabsSource, isHardwareDeal, parseDealabsFeed } from "../adapters/deals/dealabs.ts";
import { createPoliteFetcher } from "../fetcher.ts";
import { createMemoryPacer } from "../pacer.ts";
import {
  loadDealSource,
  loadMerchantIdsByName,
  setDealSourceStatus,
  upsertDeals,
} from "../store/catalog.ts";
import type { Logger } from "./log.ts";

export type DealsSummary = {
  source: string;
  status: "ok" | "blocked" | "error" | "skipped";
  reason?: string;
  items: number;
  kept: number;
  inserted: number;
};

export async function runDeals(options: {
  db: Database;
  client: SafeClient;
  log: Logger;
}): Promise<DealsSummary> {
  const { db, log } = options;
  const summary: DealsSummary = {
    source: dealabsSource.slug,
    status: "ok",
    items: 0,
    kept: 0,
    inserted: 0,
  };
  const source = await loadDealSource(db, dealabsSource.slug);
  if (!source?.enabled || source.status === "disabled") {
    return { ...summary, status: "skipped", reason: source ? "désactivée" : "source inconnue" };
  }
  const fetcher = createPoliteFetcher({
    client: options.client,
    origin: dealabsSource.origin,
    pacer: createMemoryPacer(),
  });
  const result = await fetcher.get(dealabsSource.feedUrl);
  if (result.kind === "blocked") {
    await setDealSourceStatus(db, source.id, { status: "disabled" });
    log.error({ source: summary.source, reason: result.reason }, "source de deals désactivée");
    return { ...summary, status: "blocked", reason: result.reason };
  }
  if (result.kind !== "ok") {
    const reason = result.kind === "error" ? result.message : result.kind;
    await setDealSourceStatus(db, source.id, { status: "error" });
    return { ...summary, status: "error", reason };
  }
  const parsed = parseDealabsFeed(result.text);
  summary.items = parsed.length;
  const merchants = await loadMerchantIdsByName(db);
  const kept = parsed.filter(isHardwareDeal);
  summary.kept = kept.length;
  summary.inserted = await upsertDeals(
    db,
    source.id,
    kept.map((deal) => ({
      externalId: deal.externalId,
      title: deal.title,
      url: deal.url,
      priceCents: deal.priceCents,
      merchantId: deal.merchantName
        ? (merchants.get(deal.merchantName.toLowerCase()) ?? null)
        : null,
      publishedAt: deal.publishedAt,
    })),
  );
  await setDealSourceStatus(db, source.id, { status: "ok", success: true });
  log.info({ ...summary }, "passage deals terminé");
  return summary;
}
