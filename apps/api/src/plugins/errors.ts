import type { FastifyError, FastifyInstance } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { plugin } from "../lib/plugin.ts";
import { isRedisUnavailable } from "../lib/redis.ts";

export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = "HttpError";
  }
}

export const errorsPlugin = plugin(async (app: FastifyInstance) => {
  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: "Introuvable" } }),
  );

  app.setErrorHandler((error: FastifyError | HttpError, request, reply) => {
    if (error instanceof HttpError) {
      return reply
        .status(error.statusCode)
        .send({ error: { code: error.code, message: error.message } });
    }
    if (hasZodFastifySchemaValidationErrors(error) || error.code === "FST_ERR_VALIDATION") {
      return reply
        .status(400)
        .send({ error: { code: "validation_error", message: "Requête invalide" } });
    }
    if (isRedisUnavailable(error)) {
      request.log.error({ err: { name: error.name } }, "redis indisponible");
      return reply
        .status(503)
        .send({ error: { code: "service_unavailable", message: "Service indisponible" } });
    }
    const status = typeof error.statusCode === "number" ? error.statusCode : 500;
    if (status === 429) {
      return reply
        .status(429)
        .send({ error: { code: "rate_limited", message: "Trop de requêtes" } });
    }
    if (status >= 400 && status < 500) {
      return reply
        .status(status)
        .send({ error: { code: error.code ?? "bad_request", message: "Requête invalide" } });
    }
    request.log.error({ err: { name: error.name, code: error.code } }, "erreur interne");
    return reply.status(500).send({ error: { code: "internal_error", message: "Erreur interne" } });
  });
});
