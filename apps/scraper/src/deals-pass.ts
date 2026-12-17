import type { Database } from "@redmarket/db";
import { createSafeClient } from "@redmarket/net";
import { dealabsSource } from "./adapters/deals/dealabs.ts";
import { type DealsSummary, runDeals } from "./run/deals.ts";
import { log } from "./run/log.ts";

export async function passDeals(db: Database): Promise<DealsSummary> {
  const client = createSafeClient({ allowedHosts: dealabsSource.hosts, maxBytes: 3_000_000 });
  try {
    return await runDeals({ db, client, log });
  } finally {
    await client.close();
  }
}
