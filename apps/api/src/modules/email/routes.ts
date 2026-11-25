import type { Database } from "@redmarket/db";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { type Auth, revokeOtherSessions } from "../../auth/auth.ts";
import { decodeTokenPayload } from "../../auth/token.ts";
import { HttpError } from "../../plugins/errors.ts";

const bodySchema = z.strictObject({ token: z.string().min(10).max(2048) });

function purposeOf(
  token: string,
): "verify_email" | "change_email_approve" | "change_email_confirm" {
  const type = decodeTokenPayload(token)?.requestType;
  if (type === "change-email-confirmation") {
    return "change_email_approve";
  }
  if (type === "change-email-verification") {
    return "change_email_confirm";
  }
  return "verify_email";
}

export async function registerEmailRoutes(
  app: FastifyInstance,
  options: { auth: Auth; db: Database },
) {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/api/email/verify",
    {
      schema: { body: bodySchema },
      config: { rateLimit: { max: 20, timeWindow: 3_600_000 } },
    },
    async (request, reply) => {
      const { token } = request.body;
      const purpose = purposeOf(token);
      const headers = new Headers(request.headers as Record<string, string>);
      let result: { headers: Headers; response: unknown };
      try {
        result = (await options.auth.api.verifyEmail({
          query: { token },
          headers,
          returnHeaders: true,
        })) as { headers: Headers; response: unknown };
      } catch {
        throw new HttpError(400, "invalid_token", "Lien invalide ou expiré");
      }
      const cookies = result.headers.getSetCookie();
      if (cookies.length > 0) {
        reply.header("set-cookie", cookies);
      }
      if (purpose === "change_email_confirm") {
        const response = result.response as { user?: { id?: string } | null };
        const current = await options.auth.api.getSession({ headers });
        const userId = response.user?.id ?? current?.user.id;
        if (userId) {
          await revokeOtherSessions(options.db, userId, current?.session.token);
        }
      }
      return { status: "ok", purpose };
    },
  );
}
