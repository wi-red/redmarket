import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import { ensureRedisReady, isRedisUnavailable, RedisUnavailableError } from "../lib/redis.ts";
import { AUTH_BASE_PATH, type Auth } from "./auth.ts";

const ALLOWED: Record<string, Set<string>> = {
  POST: new Set([
    "/sign-up/email",
    "/sign-in/email",
    "/sign-in/social",
    "/sign-out",
    "/send-verification-email",
    "/request-password-reset",
    "/reset-password",
    "/change-password",
    "/change-email",
    "/delete-user",
    "/revoke-other-sessions",
  ]),
  GET: new Set(["/get-session", "/list-sessions"]),
};

const OAUTH_CALLBACK = /^\/callback\/(google|discord)$/;

export function isAllowedAuthRequest(method: string, path: string): boolean {
  if (method === "GET" && OAUTH_CALLBACK.test(path)) {
    return true;
  }
  return ALLOWED[method]?.has(path) ?? false;
}

function stripTokens(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripTokens);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "token")
        .map(([key, item]) => [key, stripTokens(item)]),
    );
  }
  return value;
}

function toWebRequest(request: FastifyRequest, origin: string): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || name === "content-length" || name === "transfer-encoding") {
      continue;
    }
    headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody && typeof request.body === "string" ? request.body : undefined;
  return new Request(`${origin}${request.url}`, { method: request.method, headers, body });
}

async function sendWebResponse(reply: FastifyReply, response: Response): Promise<void> {
  reply.status(response.status);
  const cookies = response.headers.getSetCookie();
  response.headers.forEach((value, name) => {
    if (name === "set-cookie" || name === "content-length" || name === "content-encoding") {
      return;
    }
    reply.header(name, value);
  });
  if (cookies.length > 0) {
    reply.header("set-cookie", cookies);
  }
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json") && text.length > 0) {
    try {
      await reply.send(JSON.stringify(stripTokens(JSON.parse(text))));
      return;
    } catch {
      await reply.send(text);
      return;
    }
  }
  await reply.send(text.length > 0 ? text : undefined);
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  options: { auth: Auth; origin: string; rateLimitRedis: Redis },
) {
  await app.register(async (scope) => {
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "string", bodyLimit: 16_384 },
      (_request, body, done) => done(null, body),
    );
    scope.addContentTypeParser("*", (_request, _payload, done) => done(null, undefined));

    scope.route({
      method: ["GET", "POST"],
      url: `${AUTH_BASE_PATH}/*`,
      bodyLimit: 16_384,
      config: { rateLimit: false },
      handler: async (request, reply) => {
        const path = request.url.slice(AUTH_BASE_PATH.length).split("?")[0] ?? "";
        if (!isAllowedAuthRequest(request.method, path)) {
          return reply.status(404).send({ error: { code: "not_found", message: "Introuvable" } });
        }
        await ensureRedisReady(options.rateLimitRedis);
        try {
          const response = await options.auth.handler(toWebRequest(request, options.origin));
          return await sendWebResponse(reply, response);
        } catch (error) {
          if (error instanceof RedisUnavailableError || isRedisUnavailable(error)) {
            throw new RedisUnavailableError({ cause: error });
          }
          throw error;
        }
      },
    });
  });
}
