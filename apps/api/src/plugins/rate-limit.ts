import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import { plugin } from "../lib/plugin.ts";
import { ensureRedisReady } from "../lib/redis.ts";
import { HEALTH_PATH, pathOf } from "./host-check.ts";

export const rateLimitPlugin = plugin(
  async (app: FastifyInstance, options: { redis: Redis; max?: number; windowMs?: number }) => {
    app.addHook("onRequest", async (request) => {
      if (pathOf(request.url) !== HEALTH_PATH) {
        await ensureRedisReady(options.redis, { ping: false });
      }
    });
    await app.register(rateLimit, {
      global: true,
      max: options.max ?? 300,
      timeWindow: options.windowMs ?? 60_000,
      redis: options.redis,
      nameSpace: "rm:rl:api:",
      skipOnError: false,
      keyGenerator: (request) => request.clientIp,
      allowList: (request) => pathOf(request.url) === HEALTH_PATH,
      errorResponseBuilder: (_request, context) => {
        const error = new Error("Trop de requêtes") as Error & { statusCode: number };
        error.statusCode = 429;
        void context;
        return error;
      },
    });
  },
);
