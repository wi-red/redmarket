import { apiJobsEnvSchema, loadEnv } from "@redmarket/shared";
import { createTransport } from "nodemailer";
import { describe, expect, it } from "vitest";
import { smtpTransportOptions } from "../src/jobs/smtp.ts";

const base = {
  DATABASE_URL_API: "postgres://redmarket_api:x@127.0.0.1:5432/redmarket",
  REDIS_URL: "redis://127.0.0.1:6379",
  REDIS_API_JOBS_PASSWORD: "x",
  EMAIL_HMAC_KEY: "c".repeat(32),
  SMTP_HOST: "mail.example.com",
  SMTP_PORT: "587",
  MAIL_FROM: "noreply@redmarket.test",
};

function expectCertificateChecked(options: ReturnType<typeof smtpTransportOptions>) {
  expect(options).not.toHaveProperty("ignoreTLS");
  expect(options.tls?.rejectUnauthorized).not.toBe(false);
  const transport = createTransport(options);
  const built = transport.options as {
    ignoreTLS?: boolean;
    tls?: { rejectUnauthorized?: boolean };
  };
  expect(built.ignoreTLS).toBeFalsy();
  expect(built.tls?.rejectUnauthorized).not.toBe(false);
  return transport;
}

describe("smtpTransportOptions", () => {
  it("production : STARTTLS exigé, certificat vérifié", () => {
    const env = loadEnv(apiJobsEnvSchema, {
      ...base,
      NODE_ENV: "production",
      APP_URL: "https://redmarket.com",
    });
    const options = smtpTransportOptions(env);
    expect(options.requireTLS).toBe(true);
    expect(options.secure).toBe(false);
    expect(expectCertificateChecked(options).options).toMatchObject({ requireTLS: true });
  });

  it("e2e : SMTP_REQUIRE_TLS=false, certificat jamais désactivé", () => {
    const env = loadEnv(apiJobsEnvSchema, {
      ...base,
      NODE_ENV: "production",
      APP_URL: "https://redmarket.test:8444",
      SMTP_REQUIRE_TLS: "false",
      SMTP_PORT: "1025",
    });
    const options = smtpTransportOptions(env);
    expect(options.requireTLS).toBe(false);
    expectCertificateChecked(options);
  });

  it("port 465 : connexion TLS implicite, délais conservés", () => {
    const env = loadEnv(apiJobsEnvSchema, {
      ...base,
      NODE_ENV: "production",
      APP_URL: "https://redmarket.com",
      SMTP_PORT: "465",
    });
    expect(smtpTransportOptions(env)).toMatchObject({
      secure: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  });
});
