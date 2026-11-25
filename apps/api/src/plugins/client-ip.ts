import type { FastifyInstance } from "fastify";
import { normalizeIp } from "../lib/ip.ts";
import { plugin } from "../lib/plugin.ts";

declare module "fastify" {
  interface FastifyRequest {
    clientIp: string;
  }
}

export const CLIENT_IP_HEADER = "x-rm-client-ip";

export const clientIpPlugin = plugin(async (app: FastifyInstance) => {
  app.decorateRequest("clientIp", "");
  app.addHook("onRequest", async (request, reply) => {
    delete request.headers[CLIENT_IP_HEADER];
    const normalized = normalizeIp(request.ip);
    if (normalized) {
      request.clientIp = normalized;
      request.headers[CLIENT_IP_HEADER] = normalized;
      return;
    }
    if (request.url.startsWith("/api/auth/") || request.url === "/api/auth") {
      return reply
        .status(400)
        .send({ error: { code: "client_ip_missing", message: "Requête invalide" } });
    }
  });
});
