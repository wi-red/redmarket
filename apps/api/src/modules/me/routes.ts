import { meResponseSchema, updateSettingsSchema } from "@redmarket/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { HttpError } from "../../plugins/errors.ts";
import type { MeService } from "./service.ts";

const meWithPassword = meResponseSchema.extend({ hasPassword: z.boolean() });

export async function registerMeRoutes(app: FastifyInstance, service: MeService) {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/api/me",
    { preHandler: app.requireSession, schema: { response: { 200: meWithPassword } } },
    async (request) => {
      const me = await service.getMe(request.user.id);
      if (!me) {
        throw new HttpError(404, "not_found", "Introuvable");
      }
      return me;
    },
  );

  typed.patch(
    "/api/me/settings",
    {
      preHandler: app.requireSession,
      schema: { body: updateSettingsSchema, response: { 200: meWithPassword } },
    },
    async (request) => {
      const me = await service.updateSettings(request.user.id, request.body);
      if (!me) {
        throw new HttpError(404, "not_found", "Introuvable");
      }
      return me;
    },
  );

  typed.get(
    "/api/me/export",
    {
      preHandler: app.requireSession,
      config: { rateLimit: { max: 5, timeWindow: 3_600_000 } },
    },
    async (request, reply) => {
      const data = await service.exportData(request.user.id);
      if (!data) {
        throw new HttpError(404, "not_found", "Introuvable");
      }
      reply.header("content-disposition", 'attachment; filename="redmarket-export.json"');
      return data;
    },
  );
}
