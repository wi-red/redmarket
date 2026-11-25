import { writeFile } from "node:fs/promises";
import { createDb } from "@redmarket/db";
import {
  createEmailWorker,
  createMaintenanceQueue,
  createMaintenanceWorker,
  redisConnection,
} from "@redmarket/queue";
import { apiJobsEnvSchema, loadEnv } from "@redmarket/shared";
import { createTransport } from "nodemailer";
import { createEmailConsumer } from "./jobs/email-consumer.ts";
import { createMailLimiter } from "./jobs/mail-limits.ts";
import { createMaintenance, MAINTENANCE_SCHEDULE } from "./jobs/maintenance.ts";
import { createRedis } from "./lib/redis.ts";

const HEARTBEAT_FILE = "/tmp/heartbeat";

async function main() {
  const env = loadEnv(apiJobsEnvSchema);
  const log = {
    info: (data: object, message: string) => console.info(message, JSON.stringify(data)),
    error: (data: object, message: string) => console.error(message, JSON.stringify(data)),
  };
  const { db, close } = createDb("api", process.env, { applicationName: "redmarket-api-jobs" });
  const countersRedis = createRedis(
    env.REDIS_URL,
    "api-jobs",
    env.REDIS_API_JOBS_PASSWORD,
    "api-jobs-counters",
  );
  const connection = redisConnection(env.REDIS_URL, "api-jobs", env.REDIS_API_JOBS_PASSWORD);

  const transport = createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    requireTLS: env.NODE_ENV === "production",
    auth:
      env.SMTP_USER && env.SMTP_PASSWORD
        ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
        : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  const consume = createEmailConsumer({
    limiter: createMailLimiter(countersRedis, env.EMAIL_HMAC_KEY),
    transport,
    from: env.MAIL_FROM,
    log,
  });
  const emailWorker = createEmailWorker(connection, async (payload) => {
    await consume(payload);
  });
  emailWorker.on("error", () => log.error({}, "worker notify.email"));

  const maintenance = createMaintenance(db);
  const maintenanceQueue = createMaintenanceQueue(connection);
  for (const [task, pattern] of Object.entries(MAINTENANCE_SCHEDULE)) {
    await maintenanceQueue.upsertJobScheduler(
      task,
      { pattern },
      { name: task, data: { task: task as never } },
    );
  }
  const maintenanceWorker = createMaintenanceWorker(connection, async (payload) => {
    const count = await maintenance(payload.task);
    log.info({ task: payload.task, count }, "maintenance");
  });
  maintenanceWorker.on("error", () => log.error({}, "worker maintenance"));

  const beat = () => writeFile(HEARTBEAT_FILE, String(Date.now())).catch(() => undefined);
  await beat();
  const timer = setInterval(beat, 30_000);

  const shutdown = async () => {
    clearInterval(timer);
    await emailWorker.close();
    await maintenanceWorker.close();
    await maintenanceQueue.close();
    countersRedis.disconnect();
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
