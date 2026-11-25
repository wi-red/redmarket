import type { FastifyInstance } from "fastify";
import { plugin } from "../lib/plugin.ts";

export const HEALTH_PATH = "/api/health";

export function pathOf(url: string): string {
  const index = url.indexOf("?");
  return index === -1 ? url : url.slice(0, index);
}

export const hostCheckPlugin = plugin(
  async (app: FastifyInstance, options: { allowedHosts: string[] }) => {
    const allowed = new Set(options.allowedHosts.map((host) => host.toLowerCase()));
    app.addHook("onRequest", async (request, reply) => {
      if (pathOf(request.url) === HEALTH_PATH) {
        return;
      }
      const host = request.headers.host?.toLowerCase();
      if (!host || !allowed.has(host)) {
        return reply
          .status(421)
          .send({ error: { code: "invalid_host", message: "Hôte non autorisé" } });
      }
    });
  },
);
