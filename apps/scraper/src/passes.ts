import type { Database } from "@redmarket/db";
import { createSafeClient } from "@redmarket/net";
import { dealabsSource } from "./adapters/deals/dealabs.ts";
import { merchantAdapters } from "./adapters/merchants/index.ts";
import { MAX_PAGE_BYTES, REQUEST_SPACING_MS, REQUESTS_PER_PASS } from "./config.ts";
import { type DealsSummary, runDeals } from "./run/deals.ts";
import { type Logger, type MerchantSummary, runMerchant } from "./run/merchant.ts";

export const log: Logger = {
  info: (data, message) => console.info(message, JSON.stringify(data)),
  error: (data, message) => console.error(message, JSON.stringify(data)),
};

export async function passMerchant(db: Database, slug: string): Promise<MerchantSummary> {
  const adapter = merchantAdapters[slug];
  if (!adapter) {
    return {
      merchant: slug,
      status: "error",
      reason: "adapter inconnu",
      requests: 0,
      offers: 0,
      inserted: 0,
      invalid: 0,
      matched: 0,
      created: 0,
      detailPages: 0,
    };
  }
  const client = createSafeClient({ allowedHosts: adapter.hosts, maxBytes: MAX_PAGE_BYTES });
  try {
    return await runMerchant(adapter, {
      db,
      client,
      log,
      spacingMs: REQUEST_SPACING_MS,
      budget: REQUESTS_PER_PASS,
    });
  } finally {
    await client.close();
  }
}

export async function passDeals(db: Database): Promise<DealsSummary> {
  const client = createSafeClient({ allowedHosts: dealabsSource.hosts, maxBytes: 3_000_000 });
  try {
    return await runDeals({ db, client, log });
  } finally {
    await client.close();
  }
}
