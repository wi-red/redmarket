import type { FastifyInstance, FastifyRequest } from "fastify";

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function registerE2eRoutes(app: FastifyInstance, options: { trustProxy: string[] }) {
  const echo = async (request: FastifyRequest) => ({
    ip: request.ip,
    clientIp: request.clientIp,
    xForwardedFor: first(request.headers["x-forwarded-for"]),
    xRmClientIp: first(request.headers["x-rm-client-ip"]),
    origin: first(request.headers.origin),
    secFetchSite: first(request.headers["sec-fetch-site"]),
    trustProxy: options.trustProxy,
  });
  app.get("/api/_e2e/echo", echo);
  app.post("/api/_e2e/echo", echo);
}
