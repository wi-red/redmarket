import type { FastifyInstance } from "fastify";
import { plugin } from "../lib/plugin.ts";

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isRequestSameOrigin(
  headers: { "sec-fetch-site"?: string | string[]; origin?: string | string[] },
  appOrigin: string,
): boolean {
  const fetchSite = headers["sec-fetch-site"];
  if (fetchSite !== undefined && fetchSite !== "") {
    return fetchSite === "same-origin";
  }
  const origin = headers.origin;
  if (typeof origin === "string" && origin !== "" && origin !== "null") {
    return origin === appOrigin;
  }
  return false;
}

export const csrfPlugin = plugin(async (app: FastifyInstance, options: { appOrigin: string }) => {
  app.addHook("onRequest", async (request, reply) => {
    if (!UNSAFE_METHODS.has(request.method)) {
      return;
    }
    if (!isRequestSameOrigin(request.headers, options.appOrigin)) {
      return reply.status(403).send({ error: { code: "csrf", message: "Requête refusée" } });
    }
  });
});
