import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  allEnvKeys,
  apiEnvSchema,
  apiJobsEnvSchema,
  isTestHostname,
  loadEnv,
  parseRedisUrl,
  trustProxySchema,
} from "../src/env.ts";

const valid = {
  NODE_ENV: "development",
  APP_URL: "https://redmarket.test:8443",
  TRUST_PROXY: "127.0.0.1",
  API_HOST: "127.0.0.1",
  API_PORT: "3001",
  API_INTERNAL_URL: "http://127.0.0.1:3001",
  DATABASE_URL_API: "postgres://redmarket_api:x@127.0.0.1:5432/redmarket",
  REDIS_URL: "redis://127.0.0.1:6379",
  REDIS_API_PASSWORD: "x",
  REDIS_RATELIMIT_URL: "redis://127.0.0.1:6380",
  REDIS_RATELIMIT_API_PASSWORD: "x",
  BETTER_AUTH_SECRET: "a".repeat(32),
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  DISCORD_CLIENT_ID: "",
  DISCORD_CLIENT_SECRET: "",
  IP_HMAC_KEY: "b".repeat(32),
  EMAIL_HMAC_KEY: "c".repeat(32),
  UNSUBSCRIBE_SECRET: "d".repeat(32),
};

describe("TRUST_PROXY", () => {
  it.each([
    ["127.0.0.1", ["127.0.0.1"]],
    ["172.20.0.5", ["172.20.0.5"]],
    ["172.20.0.5, 172.21.0.2", ["172.20.0.5", "172.21.0.2"]],
    ["fd00::5", ["fd00::5"]],
  ])("accepte %s", (value, expected) => {
    expect(trustProxySchema.parse(value)).toEqual(expected);
  });

  it.each([
    "",
    "true",
    "false",
    "1",
    "172.20.0.0/16",
    "10.0.0.0/8",
    "fd00::/64",
    "172.20.0.2-172.20.0.9",
    "172.20.0.2 - 172.20.0.9",
    "caddy",
    "localhost",
    "web.internal",
    "1.1.1.1,2.2.2.2,3.3.3.3",
    "1.1.1.1,",
    ",1.1.1.1",
    "1.1.1.1,1.1.1.1",
    "0.0.0.0",
    "::",
    "fe80::1%eth0",
    "172.020.0.5",
    "256.1.1.1",
    "*",
  ])("refuse %j", (value) => {
    expect(trustProxySchema.safeParse(value).success).toBe(false);
  });
});

describe("apiEnvSchema", () => {
  it("accepte une configuration de développement", () => {
    const env = loadEnv(apiEnvSchema, valid);
    expect(env.TRUST_PROXY).toEqual(["127.0.0.1"]);
    expect(env.APP_URL).toBe("https://redmarket.test:8443");
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it("refuse 127.0.0.1 en production", () => {
    expect(() => loadEnv(apiEnvSchema, { ...valid, NODE_ENV: "production" })).toThrow(/loopback/);
  });

  it("refuse ::1 en production", () => {
    expect(() =>
      loadEnv(apiEnvSchema, { ...valid, NODE_ENV: "production", TRUST_PROXY: "::1" }),
    ).toThrow(/loopback/);
  });

  it("accepte des IP de conteneurs en production", () => {
    const env = loadEnv(apiEnvSchema, {
      ...valid,
      NODE_ENV: "production",
      TRUST_PROXY: "172.20.0.10,172.21.0.10",
    });
    expect(env.TRUST_PROXY).toHaveLength(2);
  });

  it.each([
    "http://redmarket.test:8443",
    "https://redmarket.test:8443/app",
    "https://redmarket.test:8443/?x=1",
    "https://user:pw@redmarket.test",
    "redmarket.test",
  ])("refuse APP_URL %s", (appUrl) => {
    expect(() => loadEnv(apiEnvSchema, { ...valid, APP_URL: appUrl })).toThrow();
  });

  it("normalise APP_URL en origine", () => {
    expect(
      loadEnv(apiEnvSchema, { ...valid, APP_URL: "https://redmarket.test:8443/" }).APP_URL,
    ).toBe("https://redmarket.test:8443");
  });

  it("refuse un secret trop court", () => {
    expect(() => loadEnv(apiEnvSchema, { ...valid, BETTER_AUTH_SECRET: "court" })).toThrow();
  });

  it("refuse une URL de base de données avec un autre rôle", () => {
    expect(() =>
      loadEnv(apiEnvSchema, {
        ...valid,
        DATABASE_URL_API: "postgres://postgres:x@127.0.0.1:5432/redmarket",
      }),
    ).toThrow(/redmarket_api/);
  });

  it("refuse une URL Redis avec identifiants", () => {
    expect(() =>
      loadEnv(apiEnvSchema, { ...valid, REDIS_URL: "redis://api:secret@127.0.0.1:6379" }),
    ).toThrow();
  });

  it("ne divulgue pas les valeurs dans le message d'erreur", () => {
    try {
      loadEnv(apiEnvSchema, { ...valid, BETTER_AUTH_SECRET: "secret-trop-court" });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain("secret-trop-court");
    }
  });
});

describe("apiJobsEnvSchema", () => {
  it("accepte Mailpit sans identifiants", () => {
    const env = loadEnv(apiJobsEnvSchema, {
      NODE_ENV: "development",
      APP_URL: "https://redmarket.test:8443",
      DATABASE_URL_API: valid.DATABASE_URL_API,
      REDIS_URL: valid.REDIS_URL,
      REDIS_API_JOBS_PASSWORD: "x",
      EMAIL_HMAC_KEY: valid.EMAIL_HMAC_KEY,
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "1025",
      SMTP_USER: "",
      SMTP_PASSWORD: "",
      MAIL_FROM: "noreply@redmarket.test",
    });
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.SMTP_USER).toBeUndefined();
  });

  const jobs = {
    NODE_ENV: "development",
    APP_URL: "https://redmarket.test:8443",
    DATABASE_URL_API: valid.DATABASE_URL_API,
    REDIS_URL: valid.REDIS_URL,
    REDIS_API_JOBS_PASSWORD: "x",
    EMAIL_HMAC_KEY: valid.EMAIL_HMAC_KEY,
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "1025",
    MAIL_FROM: "noreply@redmarket.test",
  };

  it("SMTP_REQUIRE_TLS : défaut true en production, false en développement", () => {
    const prod = { ...jobs, NODE_ENV: "production", APP_URL: "https://redmarket.com" };
    expect(loadEnv(apiJobsEnvSchema, prod).SMTP_REQUIRE_TLS).toBe(true);
    expect(loadEnv(apiJobsEnvSchema, { ...prod, SMTP_REQUIRE_TLS: "" }).SMTP_REQUIRE_TLS).toBe(
      true,
    );
    expect(loadEnv(apiJobsEnvSchema, jobs).SMTP_REQUIRE_TLS).toBe(false);
  });

  it("SMTP_REQUIRE_TLS=false : accepté seulement si le nom d'hôte de APP_URL finit par .test", () => {
    const off = { ...jobs, NODE_ENV: "production", SMTP_REQUIRE_TLS: "false" };
    expect(
      loadEnv(apiJobsEnvSchema, { ...off, APP_URL: "https://redmarket.test:8444" })
        .SMTP_REQUIRE_TLS,
    ).toBe(false);
    expect(() =>
      loadEnv(apiJobsEnvSchema, { ...off, APP_URL: "https://redmarket.com/?x=.test" }),
    ).toThrow(/APP_URL/);
    for (const appUrl of ["https://redmarket.com", "https://redmarket.test.evil.com"]) {
      expect(() => loadEnv(apiJobsEnvSchema, { ...off, APP_URL: appUrl })).toThrow(
        /SMTP_REQUIRE_TLS/,
      );
    }
  });

  it("SMTP_REQUIRE_TLS=true : accepté partout, autres valeurs refusées", () => {
    for (const appUrl of ["https://redmarket.com", "https://redmarket.test:8444"]) {
      expect(
        loadEnv(apiJobsEnvSchema, { ...jobs, APP_URL: appUrl, SMTP_REQUIRE_TLS: "true" })
          .SMTP_REQUIRE_TLS,
      ).toBe(true);
    }
    expect(() => loadEnv(apiJobsEnvSchema, { ...jobs, SMTP_REQUIRE_TLS: "1" })).toThrow();
  });
});

describe("parseRedisUrl", () => {
  it("construit les options ioredis", () => {
    expect(parseRedisUrl("redis://127.0.0.1:6380", "api", "pw")).toEqual({
      host: "127.0.0.1",
      port: 6380,
      username: "api",
      password: "pw",
    });
  });
});

const INFRA_ONLY_KEYS = [
  "APP_DOMAIN",
  "E2E_BETTER_AUTH_SECRET",
  "NEXT_TELEMETRY_DISABLED",
  "MP_UI_AUTH",
  "POSTGRES_ALERTS_PASSWORD",
  "POSTGRES_API_PASSWORD",
  "POSTGRES_MIGRATOR_PASSWORD",
  "POSTGRES_SCRAPER_PASSWORD",
  "POSTGRES_SUPERUSER_PASSWORD",
  "TURBO_TELEMETRY_DISABLED",
];

describe(".env.example", () => {
  it("contient exactement les clés du schéma d'env (hors clés d'infrastructure)", () => {
    const file = readFileSync(
      fileURLToPath(new URL("../../../.env.example", import.meta.url)),
      "utf8",
    );
    const keys = file
      .split("\n")
      .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
      .filter((key): key is string => key !== undefined)
      .sort();
    expect(keys).toEqual([...allEnvKeys(), ...INFRA_ONLY_KEYS].sort());
  });
});

describe("variables e2e et limite globale", () => {
  it("RATE_LIMIT_API_MAX : défaut 300, bornes 5 à 1000", () => {
    expect(loadEnv(apiEnvSchema, valid).RATE_LIMIT_API_MAX).toBe(300);
    expect(loadEnv(apiEnvSchema, { ...valid, RATE_LIMIT_API_MAX: "20" }).RATE_LIMIT_API_MAX).toBe(
      20,
    );
    expect(loadEnv(apiEnvSchema, { ...valid, RATE_LIMIT_API_MAX: "" }).RATE_LIMIT_API_MAX).toBe(
      300,
    );
    for (const value of ["4", "1001", "abc", "1.5"]) {
      expect(() => loadEnv(apiEnvSchema, { ...valid, RATE_LIMIT_API_MAX: value })).toThrow();
    }
  });

  it("E2E_DIAGNOSTICS : désactivé par défaut, 0 ou 1 seulement", () => {
    expect(loadEnv(apiEnvSchema, valid).E2E_DIAGNOSTICS).toBe(false);
    expect(loadEnv(apiEnvSchema, { ...valid, E2E_DIAGNOSTICS: "" }).E2E_DIAGNOSTICS).toBe(false);
    expect(loadEnv(apiEnvSchema, { ...valid, E2E_DIAGNOSTICS: "1" }).E2E_DIAGNOSTICS).toBe(true);
    expect(() => loadEnv(apiEnvSchema, { ...valid, E2E_DIAGNOSTICS: "true" })).toThrow();
  });

  it("E2E_DIAGNOSTICS=1 : seulement si le nom d'hôte de APP_URL se termine par .test", () => {
    const on = { ...valid, E2E_DIAGNOSTICS: "1" };
    expect(
      loadEnv(apiEnvSchema, {
        ...on,
        NODE_ENV: "production",
        TRUST_PROXY: "172.20.0.2",
        APP_URL: "https://redmarket.test:8444",
      }).E2E_DIAGNOSTICS,
    ).toBe(true);
    expect(
      loadEnv(apiEnvSchema, { ...on, APP_URL: "https://REDMARKET.TEST:8444" }).E2E_DIAGNOSTICS,
    ).toBe(true);
    for (const appUrl of [
      "https://redmarket.fr",
      "https://redmarket.test.evil.com",
      "https://localhost:8443",
      "https://example.com/?x=.test",
      "https://redmarket.com/?x=.test",
    ]) {
      expect(() => loadEnv(apiEnvSchema, { ...on, APP_URL: appUrl })).toThrow(/E2E_DIAGNOSTICS/);
    }
  });

  it("E2E_DIAGNOSTICS absent, vide ou 0 : accepté avec un domaine réel", () => {
    for (const extra of [{}, { E2E_DIAGNOSTICS: "" }, { E2E_DIAGNOSTICS: "0" }]) {
      expect(
        loadEnv(apiEnvSchema, { ...valid, ...extra, APP_URL: "https://redmarket.fr" })
          .E2E_DIAGNOSTICS,
      ).toBe(false);
    }
  });
});

describe("isTestHostname", () => {
  it("se fonde uniquement sur le nom d'hôte analysé", () => {
    for (const url of ["https://redmarket.test:8444", "https://REDMARKET.TEST"]) {
      expect(isTestHostname(url)).toBe(true);
    }
    for (const url of [
      "https://redmarket.com/?x=.test",
      "https://redmarket.com/#.test",
      "https://redmarket.com/a.test",
      "https://user.test@redmarket.com",
      "https://redmarket.test.evil.com",
      "pas une url",
    ]) {
      expect(isTestHostname(url)).toBe(false);
    }
  });
});
