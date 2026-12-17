import { writeFile } from "node:fs/promises";
import { createDb } from "@redmarket/db";
import {
  createRedisClient,
  createScrapeDealsQueue,
  createScrapeDealsWorker,
  createScrapeMerchantQueue,
  createScrapeMerchantWorker,
  QUEUE_PREFIX,
  redisConnection,
} from "@redmarket/queue";
import { loadEnv, scraperEnvSchema } from "@redmarket/shared";
import { dealabsSource } from "./adapters/deals/dealabs.ts";
import { merchantAdapters } from "./adapters/merchants/index.ts";
import {
  DEALS_INTERVAL_MS,
  DEALS_LOCK_SECONDS,
  MERCHANT_INTERVAL_MS,
  MERCHANT_LOCK_SECONDS,
} from "./config.ts";
import { log, passDeals, passMerchant } from "./passes.ts";
import { loadDealSource, loadMerchant } from "./store/catalog.ts";

const HEARTBEAT_FILE = "/tmp/heartbeat";

async function main() {
  const env = loadEnv(scraperEnvSchema);
  const { db, close } = createDb("scraper", process.env, { applicationName: "redmarket-scraper" });
  const connection = redisConnection(env.REDIS_URL, "scraper", env.REDIS_SCRAPER_PASSWORD);

  const merchantQueue = createScrapeMerchantQueue(connection);
  const dealsQueue = createScrapeDealsQueue(connection);
  const redis = createRedisClient(connection);

  const acquire = async (name: string, seconds: number) =>
    (await redis.set(`${QUEUE_PREFIX}:scrape.merchant:lock:${name}`, "1", "EX", seconds, "NX")) ===
    "OK";

  for (const slug of Object.keys(merchantAdapters)) {
    await merchantQueue.upsertJobScheduler(
      `merchant:${slug}`,
      { every: MERCHANT_INTERVAL_MS },
      { name: slug, data: { merchant: slug } },
    );
  }
  await dealsQueue.upsertJobScheduler(
    `deals:${dealabsSource.slug}`,
    { every: DEALS_INTERVAL_MS },
    { name: dealabsSource.slug, data: { source: dealabsSource.slug } },
  );

  const merchantWorker = createScrapeMerchantWorker(connection, async ({ merchant }) => {
    const row = await loadMerchant(db, merchant);
    const recent =
      row?.lastSuccessAt && Date.now() - row.lastSuccessAt.getTime() < MERCHANT_LOCK_SECONDS * 1000;
    if (recent || !(await acquire(`m:${merchant}`, MERCHANT_LOCK_SECONDS))) {
      log.info({ merchant }, "passage ignoré, trop récent");
      return;
    }
    await passMerchant(db, merchant);
  });
  const dealsWorker = createScrapeDealsWorker(connection, async ({ source }) => {
    const row = await loadDealSource(db, source);
    const recent =
      row?.lastSuccessAt && Date.now() - row.lastSuccessAt.getTime() < DEALS_LOCK_SECONDS * 1000;
    if (
      source !== dealabsSource.slug ||
      recent ||
      !(await acquire(`d:${source}`, DEALS_LOCK_SECONDS))
    ) {
      log.info({ source }, "passage ignoré, trop récent");
      return;
    }
    await passDeals(db);
  });
  merchantWorker.on("error", () => log.error({}, "worker scrape.merchant"));
  dealsWorker.on("error", () => log.error({}, "worker scrape.deals"));
  merchantWorker.on("failed", () => log.error({}, "passage marchand en échec"));
  dealsWorker.on("failed", () => log.error({}, "passage deals en échec"));

  const beat = () => writeFile(HEARTBEAT_FILE, String(Date.now())).catch(() => undefined);
  await beat();
  const timer = setInterval(beat, 30_000);

  const shutdown = async () => {
    clearInterval(timer);
    await merchantWorker.close();
    await dealsWorker.close();
    await merchantQueue.close();
    await dealsQueue.close();
    redis.disconnect();
    await close();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "démarrage impossible");
  process.exit(1);
});
