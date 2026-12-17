import { type Job, Queue, Worker } from "bullmq";
import type { RedisConnectionOptions } from "./connection.ts";
import { QUEUE_NAMES, QUEUE_PREFIX } from "./names.ts";
import {
  type EmailJob,
  emailJobSchema,
  type MaintenanceJob,
  maintenanceJobSchema,
  type ScrapeDealsJob,
  type ScrapeMerchantJob,
  scrapeDealsJobSchema,
  scrapeMerchantJobSchema,
} from "./payloads.ts";

export function createEmailQueue(connection: RedisConnectionOptions) {
  return new Queue<EmailJob>(QUEUE_NAMES.notifyEmail, {
    connection,
    prefix: QUEUE_PREFIX,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: { age: 3_600, count: 100 },
    },
  });
}

export function createMaintenanceQueue(connection: RedisConnectionOptions) {
  return new Queue<MaintenanceJob>(QUEUE_NAMES.maintenance, {
    connection,
    prefix: QUEUE_PREFIX,
    defaultJobOptions: { removeOnComplete: true, removeOnFail: { age: 86_400, count: 100 } },
  });
}

export async function publishEmail(queue: Queue<EmailJob>, job: EmailJob): Promise<void> {
  const payload = emailJobSchema.parse(job);
  await queue.add(payload.template, payload);
}

export function createEmailWorker(
  connection: RedisConnectionOptions,
  processor: (payload: EmailJob, job: Job<EmailJob>) => Promise<void>,
  options: { concurrency?: number } = {},
) {
  return new Worker<EmailJob>(
    QUEUE_NAMES.notifyEmail,
    async (job) => processor(emailJobSchema.parse(job.data), job),
    {
      connection,
      prefix: QUEUE_PREFIX,
      concurrency: options.concurrency ?? 1,
      removeOnComplete: { count: 0 },
      removeOnFail: { age: 3_600, count: 100 },
    },
  );
}

export function createMaintenanceWorker(
  connection: RedisConnectionOptions,
  processor: (payload: MaintenanceJob) => Promise<void>,
) {
  return new Worker<MaintenanceJob>(
    QUEUE_NAMES.maintenance,
    async (job) => processor(maintenanceJobSchema.parse(job.data)),
    { connection, prefix: QUEUE_PREFIX, concurrency: 1 },
  );
}

const scrapeJobOptions = {
  attempts: 1,
  removeOnComplete: { age: 86_400, count: 200 },
  removeOnFail: { age: 86_400, count: 200 },
};

export function createScrapeMerchantQueue(connection: RedisConnectionOptions) {
  return new Queue<ScrapeMerchantJob>(QUEUE_NAMES.scrapeMerchant, {
    connection,
    prefix: QUEUE_PREFIX,
    defaultJobOptions: scrapeJobOptions,
  });
}

export function createScrapeDealsQueue(connection: RedisConnectionOptions) {
  return new Queue<ScrapeDealsJob>(QUEUE_NAMES.scrapeDeals, {
    connection,
    prefix: QUEUE_PREFIX,
    defaultJobOptions: scrapeJobOptions,
  });
}

export function createScrapeMerchantWorker(
  connection: RedisConnectionOptions,
  processor: (payload: ScrapeMerchantJob) => Promise<void>,
  options: { concurrency?: number } = {},
) {
  return new Worker<ScrapeMerchantJob>(
    QUEUE_NAMES.scrapeMerchant,
    async (job) => processor(scrapeMerchantJobSchema.parse(job.data)),
    {
      connection,
      prefix: QUEUE_PREFIX,
      concurrency: options.concurrency ?? 4,
      lockDuration: 600_000,
    },
  );
}

export function createScrapeDealsWorker(
  connection: RedisConnectionOptions,
  processor: (payload: ScrapeDealsJob) => Promise<void>,
) {
  return new Worker<ScrapeDealsJob>(
    QUEUE_NAMES.scrapeDeals,
    async (job) => processor(scrapeDealsJobSchema.parse(job.data)),
    { connection, prefix: QUEUE_PREFIX, concurrency: 1 },
  );
}
