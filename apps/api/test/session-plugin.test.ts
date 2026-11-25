import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { errorsPlugin } from "../src/plugins/errors.ts";
import { sessionPlugin } from "../src/plugins/session.ts";

const fakeAuth = (session: unknown) => ({ api: { getSession: async () => session } }) as never;

async function build(session: unknown, deleted: string[] = []) {
  const app = Fastify();
  await app.register(errorsPlugin);
  const db = {
    delete: () => ({
      where: async () => {
        deleted.push("deleted");
      },
    }),
  } as never;
  await app.register(sessionPlugin, { auth: fakeAuth(session), db });
  app.get("/p", { preHandler: app.requireSession }, async (request) => ({ id: request.user.id }));
  return app;
}

const user = { id: "u1", email: "a@b.test", emailVerified: true, name: "A", createdAt: new Date() };

describe("requireSession", () => {
  it("401 sans session", async () => {
    const app = await build(null);
    const reply = await app.inject({ method: "GET", url: "/p" });
    expect(reply.statusCode).toBe(401);
    expect(reply.json().error.code).toBe("unauthorized");
  });

  it("accepte une session récente", async () => {
    const app = await build({ user, session: { id: "s1", createdAt: new Date(), token: "t" } });
    const reply = await app.inject({ method: "GET", url: "/p" });
    expect(reply.json()).toEqual({ id: "u1" });
  });

  it("refuse et supprime une session de plus de 30 jours", async () => {
    const deleted: string[] = [];
    const old = new Date(Date.now() - 31 * 86_400_000);
    const app = await build({ user, session: { id: "s1", createdAt: old, token: "t" } }, deleted);
    const reply = await app.inject({ method: "GET", url: "/p" });
    expect(reply.statusCode).toBe(401);
    expect(deleted).toEqual(["deleted"]);
  });
});
