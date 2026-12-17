import { createDb } from "@redmarket/db";
import { createSafeClient } from "@redmarket/net";
import { createRedisClient, QUEUE_PREFIX, redisConnection } from "@redmarket/queue";
import { loadEnv, scraperEnvSchema } from "@redmarket/shared";
import { merchantAdapters } from "./adapters/merchants/index.ts";
import { MAX_PAGE_BYTES } from "./config.ts";
import { passDeals } from "./deals-pass.ts";
import { createRedisPacer } from "./pacer.ts";
import { createCrawler } from "./run/crawler.ts";
import { log } from "./run/log.ts";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const target = args[0];
const steps = Number(args[1] ?? 5);
const known = [...Object.keys(merchantAdapters), "dealabs"];

if (!target || !known.includes(target) || !Number.isInteger(steps) || steps < 1) {
  console.error(`usage : once <${known.join("|")}> [étapes]`);
  process.exit(2);
}

const env = loadEnv(scraperEnvSchema);
const { db, close } = createDb("scraper", process.env, {
  applicationName: "redmarket-scraper-once",
});
try {
  if (target === "dealabs") {
    console.info(JSON.stringify(await passDeals(db)));
  } else {
    const adapter = merchantAdapters[target];
    if (!adapter) throw new Error("adapter inconnu");
    const redis = createRedisClient(
      redisConnection(env.REDIS_URL, "scraper", env.REDIS_SCRAPER_PASSWORD),
    );
    const client = createSafeClient({ allowedHosts: adapter.hosts, maxBytes: MAX_PAGE_BYTES });
    const pacer = createRedisPacer(redis, `${QUEUE_PREFIX}:scrape.merchant:pace:${adapter.slug}`);
    const crawler = createCrawler(adapter, { db, client, log, pacer });
    for (let i = 0; i < steps; i++) {
      const result = await crawler.step();
      console.info(JSON.stringify(result));
      if (result.kind === "blocked" || result.kind === "idle") break;
    }
    await client.close();
    redis.disconnect();
  }
} finally {
  await close();
}
