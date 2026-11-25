import { createDb } from "@redmarket/db";
import { createEmailQueue, redisConnection } from "@redmarket/queue";
import { apiEnvSchema, loadEnv } from "@redmarket/shared";
import { buildApp, defaultLogger } from "./app.ts";
import { createAuth } from "./auth/auth.ts";
import { createSendMail } from "./auth/mail.ts";
import { createSecurityEvents } from "./auth/security-events.ts";
import { createRedis } from "./lib/redis.ts";

async function main() {
  const env = loadEnv(apiEnvSchema);
  const logger = defaultLogger(process.env.LOG_LEVEL ?? "info");
  const { db, close } = createDb("api", process.env, { applicationName: "redmarket-api" });
  const countersRedis = createRedis(env.REDIS_URL, "api", env.REDIS_API_PASSWORD, "api-counters");
  const rateLimitRedis = createRedis(
    env.REDIS_RATELIMIT_URL,
    "api",
    env.REDIS_RATELIMIT_API_PASSWORD,
    "api-ratelimit",
  );
  const queue = createEmailQueue(redisConnection(env.REDIS_URL, "api", env.REDIS_API_PASSWORD));
  const warn = (message: string) => console.warn(message);
  const error = (message: string) => console.error(message);
  const recordEvent = createSecurityEvents(db, env.IP_HMAC_KEY, () =>
    error("security_event non écrit"),
  );
  const auth = createAuth({
    env,
    db,
    rateLimitRedis,
    countersRedis,
    sendMail: createSendMail(queue),
    recordEvent,
    log: { warn, error },
  });
  const app = await buildApp({ env, db, auth, rateLimitRedis, logger });
  await app.listen({ host: env.API_HOST, port: env.API_PORT });

  const shutdown = async () => {
    await app.close();
    await queue.close();
    countersRedis.disconnect();
    rateLimitRedis.disconnect();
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
