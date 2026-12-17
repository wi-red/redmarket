import type { Database } from "@redmarket/db";
import type { ApiEnv } from "@redmarket/shared";
import Fastify, { type FastifyServerOptions } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import type { Auth } from "./auth/auth.ts";
import { registerAuthRoutes } from "./auth/route.ts";
import { createCatalogRepository } from "./modules/catalog/repository.ts";
import { registerCatalogRoutes } from "./modules/catalog/routes.ts";
import { registerE2eRoutes } from "./modules/e2e/routes.ts";
import { registerEmailRoutes } from "./modules/email/routes.ts";
import { createMeRepository } from "./modules/me/repository.ts";
import { registerMeRoutes } from "./modules/me/routes.ts";
import { createMeService } from "./modules/me/service.ts";
import { clientIpPlugin } from "./plugins/client-ip.ts";
import { csrfPlugin } from "./plugins/csrf.ts";
import { errorsPlugin } from "./plugins/errors.ts";
import { HEALTH_PATH, hostCheckPlugin } from "./plugins/host-check.ts";
import { rateLimitPlugin } from "./plugins/rate-limit.ts";
import { securityHeadersPlugin } from "./plugins/security-headers.ts";
import { sessionPlugin } from "./plugins/session.ts";

export type AppDeps = {
  env: ApiEnv;
  db: Database;
  auth: Auth;
  rateLimitRedis: Redis;
  logger?: FastifyServerOptions["logger"];
  rateLimit?: { max?: number; windowMs?: number };
};

export const LOG_REDACT_PATHS = [
  "req.headers.cookie",
  "req.headers.authorization",
  "res.headers['set-cookie']",
  "*.password",
  "*.newPassword",
  "*.currentPassword",
  "*.token",
  "*.email",
  "*.to",
];

export function defaultLogger(level = "info"): FastifyServerOptions["logger"] {
  return {
    level,
    redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" },
    serializers: {
      req: (request: { id?: string; method?: string; url?: string }) => ({
        id: request.id,
        method: request.method,
        path: request.url?.split("?")[0],
      }),
      res: (reply: { statusCode?: number }) => ({ statusCode: reply.statusCode }),
    },
  };
}

export async function buildApp(deps: AppDeps) {
  const { env } = deps;
  const app = Fastify({
    logger: deps.logger ?? false,
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 65_536,
    routerOptions: { maxParamLength: 200 },
    exposeHeadRoutes: false,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(errorsPlugin);
  await app.register(securityHeadersPlugin);
  await app.register(hostCheckPlugin, { allowedHosts: [new URL(env.API_INTERNAL_URL).host] });
  await app.register(clientIpPlugin);
  await app.register(csrfPlugin, { appOrigin: new URL(env.APP_URL).origin });
  await app.register(rateLimitPlugin, {
    redis: deps.rateLimitRedis,
    max: env.RATE_LIMIT_API_MAX,
    ...deps.rateLimit,
  });
  await app.register(sessionPlugin, { auth: deps.auth, db: deps.db });

  app.get(HEALTH_PATH, { config: { rateLimit: false } }, async () => ({ status: "ok" }));

  await registerAuthRoutes(app, {
    auth: deps.auth,
    origin: new URL(env.APP_URL).origin,
    rateLimitRedis: deps.rateLimitRedis,
  });
  await registerEmailRoutes(app, { auth: deps.auth, db: deps.db });
  await registerMeRoutes(app, createMeService(createMeRepository(deps.db)));

  await registerCatalogRoutes(app, createCatalogRepository(deps.db));

  if (env.E2E_DIAGNOSTICS) {
    await registerE2eRoutes(app, { trustProxy: env.TRUST_PROXY });
  }

  return app;
}
