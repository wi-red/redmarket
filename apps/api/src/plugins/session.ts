import type { Database } from "@redmarket/db";
import { session as sessionTable } from "@redmarket/db";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Auth, SESSION_ABSOLUTE_MS } from "../auth/auth.ts";
import { plugin } from "../lib/plugin.ts";
import { HttpError } from "./errors.ts";

export type SessionUser = {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
  createdAt: Date;
};

declare module "fastify" {
  interface FastifyRequest {
    user: SessionUser;
    sessionId: string;
  }
}

export const sessionPlugin = plugin(
  async (app: FastifyInstance, options: { auth: Auth; db: Database }) => {
    app.decorateRequest("user");
    app.decorateRequest("sessionId", "");

    app.decorate("requireSession", async (request: FastifyRequest, _reply: FastifyReply) => {
      const current = await options.auth.api.getSession({
        headers: new Headers(request.headers as Record<string, string>),
      });
      if (!current) {
        throw new HttpError(401, "unauthorized", "Non authentifié");
      }
      const createdAt = new Date(current.session.createdAt).getTime();
      if (Date.now() - createdAt > SESSION_ABSOLUTE_MS) {
        await options.db.delete(sessionTable).where(eq(sessionTable.id, current.session.id));
        throw new HttpError(401, "unauthorized", "Non authentifié");
      }
      request.user = {
        id: current.user.id,
        email: current.user.email,
        emailVerified: current.user.emailVerified,
        name: current.user.name,
        createdAt: new Date(current.user.createdAt),
      };
      request.sessionId = current.session.id;
    });
  },
);

declare module "fastify" {
  interface FastifyInstance {
    requireSession: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
