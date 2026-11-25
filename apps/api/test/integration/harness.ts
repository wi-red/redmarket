import { randomBytes } from "node:crypto";
import { createDbFromUrl } from "@redmarket/db";
import { runMigrations } from "@redmarket/db/migrate";
import type { EmailJob } from "@redmarket/queue";
import { type ApiEnv, apiEnvSchema, loadEnv } from "@redmarket/shared";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import { buildApp } from "../../src/app.ts";
import { createAuth } from "../../src/auth/auth.ts";
import { createSecurityEvents } from "../../src/auth/security-events.ts";
import { createRedis } from "../../src/lib/redis.ts";

export const API_HOST_HEADER = "127.0.0.1:3001";
export const PROXY_WEB = "10.0.0.5";
export const PROXY_CADDY = "10.0.0.6";
export const STRONG_PASSWORD = "correct-horse-battery-staple-42"; // gitleaks:allow
export const COMPROMISED_PASSWORD = "compromised-password-0000";

const REQUIRED = [
  "DATABASE_URL_API",
  "DATABASE_URL_MIGRATOR",
  "REDIS_URL",
  "REDIS_API_PASSWORD",
  "REDIS_RATELIMIT_URL",
  "REDIS_RATELIMIT_API_PASSWORD",
  "BETTER_AUTH_SECRET",
  "IP_HMAC_KEY",
  "EMAIL_HMAC_KEY",
  "UNSUBSCRIBE_SECRET",
];

export const integrationEnabled = REQUIRED.every((key) => Boolean(process.env[key]));

export function testDatabaseUrl(variable: string): string {
  const url = new URL(process.env[variable] as string);
  url.pathname = "/redmarket_test";
  return url.toString();
}

export function randomIpv6(): string {
  const part = () => randomBytes(2).toString("hex");
  return `2001:db8:${part()}:${part()}::${randomBytes(2).toString("hex")}`;
}

export function randomIpv4(): string {
  const byte = () => 1 + ((randomBytes(1)[0] ?? 1) % 253);
  return `198.${byte()}.${byte()}.${byte()}`;
}

export function uniqueEmail(prefix = "user"): string {
  return `${prefix}-${randomBytes(6).toString("hex")}@example.test`;
}

export function envForTests(overrides: Record<string, string> = {}): ApiEnv {
  return loadEnv(apiEnvSchema, {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL_API: testDatabaseUrl("DATABASE_URL_API"),
    TRUST_PROXY: `${PROXY_WEB},${PROXY_CADDY}`,
    API_HOST: "127.0.0.1",
    API_PORT: "3001",
    API_INTERNAL_URL: `http://${API_HOST_HEADER}`,
    ...overrides,
  });
}

export async function prepareDatabase(): Promise<void> {
  await runMigrations({
    NODE_ENV: "test",
    DATABASE_URL_MIGRATOR: testDatabaseUrl("DATABASE_URL_MIGRATOR"),
  });
}

export async function waitReady(client: Redis): Promise<void> {
  for (let attempt = 0; attempt < 50 && client.status !== "ready"; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export interface ReplyBody {
  error: { code: string };
  message: string;
  user: { id: string; email: string };
  settings: { emailNotifications: boolean; pushNotifications: boolean };
  hasPassword: boolean;
}

export type Reply = {
  status: number;
  body: ReplyBody;
  text: string;
  headers: Record<string, string | string[] | number | undefined>;
  setCookie: string[];
};

export type Client = {
  ip: string;
  cookies: Map<string, string>;
  request: (
    method: string,
    url: string,
    options?: { body?: unknown; headers?: Record<string, string>; fetchSite?: string | null },
  ) => Promise<Reply>;
  cookieHeader: () => string;
};

export type Harness = Awaited<ReturnType<typeof createHarness>>;

export async function createHarness(
  options: {
    rateLimitRedisUrl?: string;
    pwnedDown?: boolean;
    sendMail?: (job: EmailJob) => Promise<void>;
    appRateLimit?: { max?: number; windowMs?: number };
    envOverrides?: Record<string, string>;
  } = {},
) {
  const env = envForTests(options.envOverrides);
  const { db, pool, close } = createDbFromUrl(env.DATABASE_URL_API, { max: 5 });
  const countersRedis = createRedis(env.REDIS_URL, "api", env.REDIS_API_PASSWORD, "test-counters");
  const rateLimitRedis = createRedis(
    options.rateLimitRedisUrl ?? env.REDIS_RATELIMIT_URL,
    "api",
    env.REDIS_RATELIMIT_API_PASSWORD,
    "test-ratelimit",
  );
  await waitReady(countersRedis);
  if (!options.rateLimitRedisUrl) {
    await waitReady(rateLimitRedis);
  }
  const mails: EmailJob[] = [];
  const logs: string[] = [];
  const pwnedFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    const prefix = url.split("/range/")[1] ?? "";
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha1").update(COMPROMISED_PASSWORD).digest("hex").toUpperCase();
    if (options.pwnedDown) {
      throw new Error("réseau coupé");
    }
    const body =
      prefix === hash.slice(0, 5)
        ? `${hash.slice(5)}:42\r\n0000000000000000000000000000000000A:1`
        : "0000000000000000000000000000000000A:1";
    return new Response(body, { status: 200 });
  }) as typeof fetch;

  const recordEvent = createSecurityEvents(db, env.IP_HMAC_KEY, () =>
    logs.push("security_event non écrit"),
  );
  const auth = createAuth({
    env,
    db,
    rateLimitRedis,
    countersRedis,
    sendMail: options.sendMail ?? (async (job) => void mails.push(job)),
    recordEvent,
    log: { warn: (message) => logs.push(message), error: (message) => logs.push(message) },
    fetchImpl: pwnedFetch,
  });
  const app: FastifyInstance = await buildApp({
    env,
    db,
    auth,
    rateLimitRedis,
    rateLimit: options.appRateLimit ?? { max: 100_000 },
  });
  await app.ready();

  function client(ip = randomIpv6()): Client {
    const cookies = new Map<string, string>();
    const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    return {
      ip,
      cookies,
      cookieHeader,
      async request(method, url, requestOptions = {}) {
        const headers: Record<string, string> = {
          host: API_HOST_HEADER,
          "x-forwarded-for": `${ip}, ${PROXY_CADDY}`,
          ...(requestOptions.fetchSite === null
            ? {}
            : { "sec-fetch-site": requestOptions.fetchSite ?? "same-origin" }),
          ...requestOptions.headers,
        };
        if (cookies.size > 0) {
          headers.cookie = cookieHeader();
        }
        if (requestOptions.body !== undefined) {
          headers["content-type"] = "application/json";
        }
        const response = await app.inject({
          method: method as "GET",
          url,
          headers,
          remoteAddress: PROXY_WEB,
          payload:
            requestOptions.body === undefined ? undefined : JSON.stringify(requestOptions.body),
        });
        const setCookie = ([] as string[]).concat(response.headers["set-cookie"] ?? []);
        for (const line of setCookie) {
          const [pair] = line.split(";");
          const index = pair?.indexOf("=") ?? -1;
          if (pair && index > 0) {
            const name = pair.slice(0, index);
            const value = pair.slice(index + 1);
            if (value === "" || /max-age=0/i.test(line)) {
              cookies.delete(name);
            } else {
              cookies.set(name, value);
            }
          }
        }
        let body = undefined as unknown as ReplyBody;
        try {
          body = (response.body ? JSON.parse(response.body) : undefined) as ReplyBody;
        } catch {
          body = undefined as unknown as ReplyBody;
        }
        return {
          status: response.statusCode,
          body,
          text: response.body,
          headers: response.headers,
          setCookie,
        };
      },
    };
  }

  function mailsTo(to: string, template?: string) {
    return mails.filter((job) => job.to === to && (!template || job.template === template));
  }

  function tokenOf(job: EmailJob | undefined): string {
    if (!job || !("url" in job)) {
      throw new Error("aucun lien dans l'email");
    }
    return new URL(job.url).searchParams.get("token") as string;
  }

  async function register(email = uniqueEmail(), password = STRONG_PASSWORD, name = "Alice") {
    const c = client();
    const response = await c.request("POST", "/api/auth/sign-up/email", {
      body: { email, password, name },
    });
    return { email, password, name, client: c, response };
  }

  async function registerVerified(email = uniqueEmail(), password = STRONG_PASSWORD) {
    const account = await register(email, password);
    const verify = await account.client.request("POST", "/api/email/verify", {
      body: { token: tokenOf(mailsTo(email, "verify_email").at(-1)) },
    });
    if (verify.status !== 200) {
      throw new Error(`vérification impossible (${verify.status})`);
    }
    return account;
  }

  async function signIn(email: string, password = STRONG_PASSWORD, c = client()) {
    const response = await c.request("POST", "/api/auth/sign-in/email", {
      body: { email, password },
    });
    return { client: c, response };
  }

  async function shutdown() {
    await app.close();
    countersRedis.disconnect();
    rateLimitRedis.disconnect();
    await close();
  }

  return {
    env,
    app,
    db,
    pool,
    auth,
    mails,
    logs,
    countersRedis,
    rateLimitRedis,
    client,
    mailsTo,
    tokenOf,
    register,
    registerVerified,
    signIn,
    shutdown,
  };
}
