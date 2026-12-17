import { writeFile } from "node:fs/promises";
import { createDb } from "@redmarket/db";
import { createSafeClient } from "@redmarket/net";
import {
  createRedisClient,
  createScrapeDealsQueue,
  createScrapeDealsWorker,
  createScrapeMerchantQueue,
  QUEUE_PREFIX,
  redisConnection,
} from "@redmarket/queue";
import { loadEnv, scraperEnvSchema } from "@redmarket/shared";
import { dealabsSource } from "./adapters/deals/dealabs.ts";
import { merchantAdapters } from "./adapters/merchants/index.ts";
import {
  DEALS_INTERVAL_MS,
  DEALS_LOCK_SECONDS,
  DUPLICATES_INTERVAL_MS,
  MAX_PAGE_BYTES,
} from "./config.ts";
import { passDeals } from "./deals-pass.ts";
import { applyDuplicates } from "./duplicates.ts";
import { createRedisPacer } from "./pacer.ts";
import { createCrawler } from "./run/crawler.ts";
import { log } from "./run/log.ts";
import { loadDealSource } from "./store/catalog.ts";

const HEARTBEAT_FILE = "/tmp/heartbeat";

const abortableSleep = (signal: AbortSignal) => (ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

async function main() {
  const env = loadEnv(scraperEnvSchema);
  const { db, close } = createDb("scraper", process.env, { applicationName: "redmarket-scraper" });
  const connection = redisConnection(env.REDIS_URL, "scraper", env.REDIS_SCRAPER_PASSWORD);
  const redis = createRedisClient(connection);
  const controller = new AbortController();
  const sleep = abortableSleep(controller.signal);

  const legacyQueue = createScrapeMerchantQueue(connection);
  for (const slug of Object.keys(merchantAdapters)) {
    await legacyQueue.removeJobScheduler(`merchant:${slug}`);
  }
  await legacyQueue.drain(true);
  await legacyQueue.close();

  const clients = Object.values(merchantAdapters).map((adapter) => {
    const client = createSafeClient({ allowedHosts: adapter.hosts, maxBytes: MAX_PAGE_BYTES });
    const pacer = createRedisPacer(redis, `${QUEUE_PREFIX}:scrape.merchant:pace:${adapter.slug}`);
    const crawler = createCrawler(adapter, { db, client, log, pacer });
    void sleep(Math.round(Math.random() * 5_000)).then(() => crawler.run(controller.signal, sleep));
    return client;
  });

  const dealsQueue = createScrapeDealsQueue(connection);
  await dealsQueue.upsertJobScheduler(
    `deals:${dealabsSource.slug}`,
    { every: DEALS_INTERVAL_MS },
    { name: dealabsSource.slug, data: { source: dealabsSource.slug } },
  );
  const dealsWorker = createScrapeDealsWorker(connection, async ({ source }) => {
    const row = await loadDealSource(db, source);
    const recent =
      row?.lastSuccessAt && Date.now() - row.lastSuccessAt.getTime() < DEALS_LOCK_SECONDS * 1000;
    const lock =
      source === dealabsSource.slug &&
      (await redis.set(
        `${QUEUE_PREFIX}:scrape.merchant:lock:d:${source}`,
        "1",
        "EX",
        DEALS_LOCK_SECONDS,
        "NX",
      )) === "OK";
    if (recent || !lock) {
      log.info({ source }, "passage ignoré, trop récent");
      return;
    }
    await passDeals(db);
  });
  dealsWorker.on("error", () => log.error({}, "worker scrape.deals"));
  dealsWorker.on("failed", () => log.error({}, "passage deals en échec"));

  const checkDuplicates = () =>
    applyDuplicates(db, log).catch(() => log.error({}, "détection des doublons en échec"));
  const duplicatesTimer = setInterval(checkDuplicates, DUPLICATES_INTERVAL_MS);
  void sleep(10 * 60_000).then(() => (controller.signal.aborted ? undefined : checkDuplicates()));

  const beat = () => writeFile(HEARTBEAT_FILE, String(Date.now())).catch(() => undefined);
  await beat();
  const timer = setInterval(beat, 30_000);

  const shutdown = async () => {
    controller.abort();
    clearInterval(timer);
    clearInterval(duplicatesTimer);
    await dealsWorker.close();
    await dealsQueue.close();
    for (const client of clients) await client.close();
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
