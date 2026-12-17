import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import {
  createEmailQueue,
  createEmailWorker,
  type EmailJob,
  redisConnection,
} from "@redmarket/queue";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSendMail } from "../../src/auth/mail.ts";
import { createEmailConsumer } from "../../src/jobs/email-consumer.ts";
import { createMailLimiter } from "../../src/jobs/mail-limits.ts";
import { createMaintenance } from "../../src/jobs/maintenance.ts";
import { createRedis } from "../../src/lib/redis.ts";
import {
  createHarness,
  envForTests,
  type Harness,
  integrationEnabled,
  STRONG_PASSWORD,
  uniqueEmail,
  waitReady,
} from "./harness.ts";

const QUEUE_TEST_DB = 15;

const testQueueConnection = (...args: Parameters<typeof redisConnection>) =>
  Object.assign(redisConnection(...args), { db: QUEUE_TEST_DB });

describe.skipIf(!integrationEnabled)("api-jobs", () => {
  const env = integrationEnabled ? envForTests() : (undefined as never);
  const jobsPassword = process.env.REDIS_API_JOBS_PASSWORD as string;

  describe.skipIf(!jobsPassword)("limites d'email par destinataire", () => {
    it("le 4e email vers la même adresse en 1 h n'est pas envoyé", async () => {
      const redis = createRedis(env.REDIS_URL, "api-jobs", jobsPassword, "test-limits");
      await waitReady(redis);
      const sent: string[] = [];
      const consume = createEmailConsumer({
        limiter: createMailLimiter(redis, env.EMAIL_HMAC_KEY),
        transport: { sendMail: async (message) => void sent.push(message.to) },
        from: "noreply@redmarket.test",
        log: { info: () => undefined, error: () => undefined },
      });
      const to = uniqueEmail("limite");
      const job: EmailJob = { template: "email_taken", to };
      const results = [];
      for (let i = 0; i < 4; i++) {
        results.push(await consume(job));
      }
      expect(results).toEqual(["sent", "sent", "sent", "limited"]);
      expect(sent).toHaveLength(3);
      const other = await consume({ template: "email_taken", to: uniqueEmail("autre") });
      expect(other).toBe("sent");
      redis.disconnect();
    });

    it("la limite quotidienne de 10 s'applique tous types confondus", async () => {
      const redis = createRedis(env.REDIS_URL, "api-jobs", jobsPassword, "test-daily");
      await waitReady(redis);
      const limiter = createMailLimiter(redis, env.EMAIL_HMAC_KEY);
      const to = uniqueEmail("jour");
      const hash = limiter.hashOf(to);
      await redis.set(`rm:mail:d:${hash}`, "10", "EX", 60);
      expect(await limiter.reserve(to)).toBe(false);
      await limiter.release(to);
      redis.disconnect();
    });
  });

  describe.skipIf(!jobsPassword)("file notify.email réelle", () => {
    let h: Harness;
    const received: { to: string; at: number }[] = [];
    let worker: ReturnType<typeof createEmailWorker>;
    let queue: ReturnType<typeof createEmailQueue>;
    let countersRedis: ReturnType<typeof createRedis>;

    beforeAll(async () => {
      queue = createEmailQueue(testQueueConnection(env.REDIS_URL, "api", env.REDIS_API_PASSWORD));
      h = await createHarness({ sendMail: createSendMail(queue) });
      countersRedis = createRedis(env.REDIS_URL, "api-jobs", jobsPassword, "test-jobs");
      await waitReady(countersRedis);
      const consume = createEmailConsumer({
        limiter: createMailLimiter(countersRedis, env.EMAIL_HMAC_KEY),
        transport: {
          sendMail: async (message) => {
            await new Promise((resolve) => setTimeout(resolve, 2_000));
            received.push({ to: message.to, at: Date.now() });
          },
        },
        from: "noreply@redmarket.test",
        log: { info: () => undefined, error: () => undefined },
      });
      worker = createEmailWorker(
        testQueueConnection(env.REDIS_URL, "api-jobs", jobsPassword),
        async (payload) => {
          await consume(payload);
        },
      );
    });

    afterAll(async () => {
      await worker.close();
      await queue.close();
      countersRedis.disconnect();
      await h.shutdown();
    });

    it("aucun envoi SMTP dans le chemin de requête : réponse sous 500 ms avec un SMTP à 2 s", async () => {
      const email = uniqueEmail("lent");
      const start = Date.now();
      const reply = await h.client().request("POST", "/api/auth/sign-up/email", {
        body: { email, password: STRONG_PASSWORD, name: "Alice" },
      });
      const elapsed = Date.now() - start;
      expect(reply.status).toBe(200);
      expect(elapsed).toBeLessThan(500);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      expect(received.some((item) => item.to === email)).toBe(true);
    }, 20_000);
  });

  describe("purges", () => {
    it("supprime les données expirées et conserve le reste", async () => {
      const { db, pool, close } = createDbFromUrl(env.DATABASE_URL_API, { max: 2 });
      const run = createMaintenance(db);
      const stamp = randomBytes(4).toString("hex");
      try {
        await pool.query(
          `insert into security_event (type, created_at) values ('login_success', now() - interval '91 days'), ('login_success', now() - interval '1 day')`,
        );
        await pool.query(
          `insert into verification (identifier, value, expires_at) values ($1, 'v', now() - interval '1 hour'), ($2, 'v', now() + interval '1 hour')`,
          [`old-${stamp}`, `new-${stamp}`],
        );
        await pool.query(
          `insert into "user" (email, name, email_verified, created_at) values ($1, 'A', false, now() - interval '8 days'), ($2, 'B', false, now() - interval '1 day'), ($3, 'C', true, now() - interval '30 days')`,
          [`old-${stamp}@example.test`, `fresh-${stamp}@example.test`, `ok-${stamp}@example.test`],
        );
        await run("purge_security_events");
        await run("purge_verifications");
        await run("purge_unverified_accounts");
        const oldEvents = await pool.query(
          `select count(*)::int as n from security_event where created_at < now() - interval '90 days'`,
        );
        expect(oldEvents.rows[0].n).toBe(0);
        expect(
          (
            await pool.query(`select count(*)::int as n from verification where identifier = $1`, [
              `old-${stamp}`,
            ])
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await pool.query(`select count(*)::int as n from verification where identifier = $1`, [
              `new-${stamp}`,
            ])
          ).rows[0].n,
        ).toBe(1);
        const users = await pool.query(
          `select email from "user" where email like $1 order by email`,
          [`%-${stamp}@example.test`],
        );
        expect(users.rows.map((row) => row.email)).toEqual([
          `fresh-${stamp}@example.test`,
          `ok-${stamp}@example.test`,
        ]);
      } finally {
        await close();
      }
    });
  });
});
