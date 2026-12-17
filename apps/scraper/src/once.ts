import { createDb } from "@redmarket/db";
import { loadEnv, scraperEnvSchema } from "@redmarket/shared";
import { merchantAdapters } from "./adapters/merchants/index.ts";
import { passDeals, passMerchant } from "./passes.ts";

const target = process.argv.slice(2).find((arg) => arg !== "--");
const known = [...Object.keys(merchantAdapters), "dealabs"];

if (!target || !known.includes(target)) {
  console.error(`usage : once <${known.join("|")}>`);
  process.exit(2);
}

loadEnv(scraperEnvSchema);
const { db, close } = createDb("scraper", process.env, {
  applicationName: "redmarket-scraper-once",
});
try {
  const summary = target === "dealabs" ? await passDeals(db) : await passMerchant(db, target);
  console.info(JSON.stringify(summary));
} finally {
  await close();
}
