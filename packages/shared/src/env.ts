import { isIP } from "node:net";
import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());

const secret = z.string().min(32).max(512);

const password = z.string().min(1).max(512);

const nodeEnv = z.enum(["development", "test", "production"]);

const LOOPBACK_V4 = /^127\./;

function isLoopback(address: string): boolean {
  return LOOPBACK_V4.test(address) || address === "::1";
}

function isUnspecified(address: string): boolean {
  return address === "0.0.0.0" || address === "::";
}

export const trustProxySchema = z.string().transform((value, ctx) => {
  const parts = value.split(",").map((part) => part.trim());
  if (parts.length < 1 || parts.length > 2) {
    ctx.addIssue({ code: "custom", message: "TRUST_PROXY : 1 ou 2 adresses IP littérales" });
    return z.NEVER;
  }
  for (const part of parts) {
    if (/[/%\s-]/.test(part) || isIP(part) === 0 || isUnspecified(part)) {
      ctx.addIssue({
        code: "custom",
        message:
          "TRUST_PROXY : adresse IP littérale exacte exigée (ni sous-réseau, ni plage, ni nom)",
      });
      return z.NEVER;
    }
  }
  if (new Set(parts).size !== parts.length) {
    ctx.addIssue({ code: "custom", message: "TRUST_PROXY : adresses dupliquées" });
    return z.NEVER;
  }
  return parts;
});

export const appUrlSchema = z
  .url({ protocol: /^https$/ })
  .refine((value) => {
    const url = new URL(value);
    return (
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === "" &&
      url.username === "" &&
      url.password === ""
    );
  }, "APP_URL : origine seule (https://hôte[:port])")
  .transform((value) => new URL(value).origin);

function databaseUrl(role: string) {
  return z
    .url({ protocol: /^postgres(ql)?$/ })
    .refine(
      (value) => new URL(value).username === `redmarket_${role}`,
      `DATABASE_URL_${role.toUpperCase()} : le rôle doit être redmarket_${role}`,
    );
}

const redisUrl = z.url({ protocol: /^rediss?$/ }).refine((value) => {
  const url = new URL(value);
  return (
    url.username === "" && url.password === "" && (url.pathname === "" || url.pathname === "/")
  );
}, "URL Redis sans identifiants ni base (le mot de passe vient d'une clé dédiée)");

const base = {
  NODE_ENV: nodeEnv,
  APP_URL: appUrlSchema,
};

const server = {
  ...base,
  TRUST_PROXY: trustProxySchema,
};

function productionGuards(env: { NODE_ENV: string; TRUST_PROXY?: string[] }, ctx: z.RefinementCtx) {
  if (env.NODE_ENV === "production" && env.TRUST_PROXY?.some(isLoopback)) {
    ctx.addIssue({
      code: "custom",
      path: ["TRUST_PROXY"],
      message: "TRUST_PROXY : adresse loopback refusée en production",
    });
  }
}

export function isTestHostname(appUrl: string) {
  try {
    return new URL(appUrl).hostname.toLowerCase().endsWith(".test");
  } catch {
    return false;
  }
}

export const migrateEnvSchema = z.object({
  NODE_ENV: nodeEnv,
  DATABASE_URL_MIGRATOR: databaseUrl("migrator"),
});

export const apiEnvSchema = z
  .object({
    ...server,
    API_HOST: z
      .string()
      .refine((value) => isIP(value) !== 0, "API_HOST : adresse IP littérale")
      .default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1024).max(65535).default(3001),
    API_INTERNAL_URL: z.url({ protocol: /^https?$/ }),
    DATABASE_URL_API: databaseUrl("api"),
    REDIS_URL: redisUrl,
    REDIS_API_PASSWORD: password,
    REDIS_RATELIMIT_URL: redisUrl,
    REDIS_RATELIMIT_API_PASSWORD: password,
    BETTER_AUTH_SECRET: secret,
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    DISCORD_CLIENT_ID: optionalString,
    DISCORD_CLIENT_SECRET: optionalString,
    IP_HMAC_KEY: secret,
    EMAIL_HMAC_KEY: secret,
    UNSUBSCRIBE_SECRET: secret,
    RATE_LIMIT_API_MAX: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(5).max(1000).default(300),
    ),
    E2E_DIAGNOSTICS: z
      .preprocess(emptyToUndefined, z.enum(["0", "1"]).default("0"))
      .transform((value) => value === "1"),
  })
  .superRefine((env, ctx) => {
    productionGuards(env, ctx);
    if (env.E2E_DIAGNOSTICS && !isTestHostname(env.APP_URL)) {
      ctx.addIssue({
        code: "custom",
        path: ["E2E_DIAGNOSTICS"],
        message: "E2E_DIAGNOSTICS=1 refusé : le nom d'hôte de APP_URL doit se terminer par .test",
      });
    }
  });

const apiJobsObject = z.object({
  ...base,
  DATABASE_URL_API: databaseUrl("api"),
  REDIS_URL: redisUrl,
  REDIS_API_JOBS_PASSWORD: password,
  EMAIL_HMAC_KEY: secret,
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  MAIL_FROM: z.email(),
  SMTP_REQUIRE_TLS: z.preprocess(emptyToUndefined, z.enum(["true", "false"]).optional()),
});

export const apiJobsEnvSchema = apiJobsObject
  .transform((env) => ({
    ...env,
    SMTP_REQUIRE_TLS: env.SMTP_REQUIRE_TLS
      ? env.SMTP_REQUIRE_TLS === "true"
      : env.NODE_ENV === "production",
  }))
  .superRefine((env, ctx) => {
    if (!env.SMTP_REQUIRE_TLS && !isTestHostname(env.APP_URL)) {
      ctx.addIssue({
        code: "custom",
        path: ["SMTP_REQUIRE_TLS"],
        message:
          "SMTP_REQUIRE_TLS=false refusé : le nom d'hôte de APP_URL doit se terminer par .test",
      });
    }
  });

export const scraperEnvSchema = z.object({
  NODE_ENV: nodeEnv,
  DATABASE_URL_SCRAPER: databaseUrl("scraper"),
  REDIS_URL: redisUrl,
  REDIS_SCRAPER_PASSWORD: password,
});

export const alertsEnvSchema = z.object({
  NODE_ENV: nodeEnv,
  DATABASE_URL_ALERTS: databaseUrl("alerts"),
  REDIS_URL: redisUrl,
  REDIS_ALERTS_PASSWORD: password,
  VAPID_PUBLIC_KEY: z.string().min(1),
  VAPID_PRIVATE_KEY: z.string().min(1),
  VAPID_SUBJECT: z.string().regex(/^(mailto:|https:\/\/)/),
});

export type MigrateEnv = z.infer<typeof migrateEnvSchema>;
export type ApiEnv = z.infer<typeof apiEnvSchema>;
export type ApiJobsEnv = z.infer<typeof apiJobsEnvSchema>;
export type ScraperEnv = z.infer<typeof scraperEnvSchema>;
export type AlertsEnv = z.infer<typeof alertsEnvSchema>;

export const envSchemas = {
  migrate: migrateEnvSchema,
  api: apiEnvSchema,
  apiJobs: apiJobsEnvSchema,
  scraper: scraperEnvSchema,
  alerts: alertsEnvSchema,
};

export function schemaKeys(schema: z.ZodType): string[] {
  const source = (schema as unknown as { in?: z.ZodType }).in ?? schema;
  const shape = (source as unknown as { shape?: Record<string, unknown> }).shape;
  return shape ? Object.keys(shape) : [];
}

export function allEnvKeys(): string[] {
  return [...new Set(Object.values(envSchemas).flatMap(schemaKeys))].sort();
}

export function loadEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${issue.path.join(".")} : ${issue.message}`);
    throw new Error(`Environnement invalide\n${issues.join("\n")}`);
  }
  return result.data;
}

export function parseRedisUrl(
  url: string,
  username: string,
  password: string,
): { host: string; port: number; username: string; password: string; tls?: object } {
  const parsed = new URL(url);
  return {
    host: parsed.hostname.replace(/^\[|\]$/g, ""),
    port: parsed.port ? Number(parsed.port) : 6379,
    username,
    password,
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
  };
}
