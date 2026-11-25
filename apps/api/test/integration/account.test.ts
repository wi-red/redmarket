import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness, type Harness, integrationEnabled } from "./harness.ts";

describe.skipIf(!integrationEnabled)("compte et RGPD", () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.shutdown();
  });

  it("GET /api/me et PATCH /api/me/settings", async () => {
    const account = await h.registerVerified();
    const { client } = await h.signIn(account.email);
    const me = await client.request("GET", "/api/me");
    expect(me.status).toBe(200);
    expect(me.body.settings).toEqual({ emailNotifications: true, pushNotifications: false });
    const patched = await client.request("PATCH", "/api/me/settings", {
      body: { pushNotifications: true },
    });
    expect(patched.body.settings.pushNotifications).toBe(true);
    expect(
      (await client.request("PATCH", "/api/me/settings", { body: { role: "admin" } })).status,
    ).toBe(400);
    expect((await h.client().request("PATCH", "/api/me/settings", { body: {} })).status).toBe(401);
  });

  it("l'export ne contient ni mot de passe, ni jeton, ni ip_hash", async () => {
    const account = await h.registerVerified();
    const { client } = await h.signIn(account.email);
    const token = (
      await h.pool.query(
        `select s.token from session s join "user" u on u.id = s.user_id where u.email = $1`,
        [account.email],
      )
    ).rows[0].token as string;
    const hash = (
      await h.pool.query(
        `select a.password from account a join "user" u on u.id = a.user_id where u.email = $1`,
        [account.email],
      )
    ).rows[0].password as string;
    const reply = await client.request("GET", "/api/me/export");
    expect(reply.status).toBe(200);
    expect(reply.headers["content-disposition"]).toContain("attachment");
    expect(reply.body.user.email).toBe(account.email);
    expect(reply.text).not.toContain(token);
    expect(reply.text).not.toContain(hash);
    expect(reply.text).not.toMatch(/password|ip_hash|ipHash|"token"/i);
  });

  it("la suppression sans confirmation par email est refusée", async () => {
    const account = await h.registerVerified();
    const { client } = await h.signIn(account.email);
    const withoutPassword = await client.request("POST", "/api/auth/delete-user", { body: {} });
    expect(withoutPassword.status).toBe(400);
    const requested = await client.request("POST", "/api/auth/delete-user", {
      body: { password: account.password },
    });
    expect(requested.status).toBe(200);
    expect(requested.body.message).toBe("Verification email sent");
    expect(h.mailsTo(account.email, "delete_account")).toHaveLength(1);
    const still = await h.pool.query(`select count(*)::int as n from "user" where email = $1`, [
      account.email,
    ]);
    expect(still.rows[0].n).toBe(1);
    const fake = await client.request("POST", "/api/auth/delete-user", {
      body: { password: account.password, token: "jeton-invente" },
    });
    expect(fake.status).toBeGreaterThanOrEqual(400);
    expect(
      (
        await h.pool.query(`select count(*)::int as n from "user" where email = $1`, [
          account.email,
        ])
      ).rows[0].n,
    ).toBe(1);
  });

  it("la suppression confirmée supprime en cascade et anonymise security_event", async () => {
    const account = await h.registerVerified();
    const { client } = await h.signIn(account.email);
    const userId = (await h.pool.query(`select id from "user" where email = $1`, [account.email]))
      .rows[0].id as string;
    await client.request("POST", "/api/auth/delete-user", { body: { password: account.password } });
    const token = h.tokenOf(h.mailsTo(account.email, "delete_account").at(-1));
    const deleted = await client.request("POST", "/api/auth/delete-user", {
      body: { password: account.password, token },
    });
    expect(deleted.status).toBe(200);
    for (const table of ["session", "account", "user_settings"]) {
      const left = await h.pool.query(
        `select count(*)::int as n from ${table} where user_id = $1`,
        [userId],
      );
      expect(left.rows[0].n, table).toBe(0);
    }
    expect(
      (await h.pool.query(`select count(*)::int as n from "user" where id = $1`, [userId])).rows[0]
        .n,
    ).toBe(0);
    const events = await h.pool.query(`select user_id from security_event where user_id = $1`, [
      userId,
    ]);
    expect(events.rowCount).toBe(0);
    expect(
      (await h.client().request("GET", "/api/me", { headers: { cookie: client.cookieHeader() } }))
        .status,
    ).toBe(401);
    const deletion = await h.pool.query(
      `select count(*)::int as n from security_event where type = 'account_deletion'`,
    );
    expect(deletion.rows[0].n).toBeGreaterThan(0);
  });

  it("refuse la suppression avec une session de plus de 10 minutes", async () => {
    const account = await h.registerVerified();
    const { client } = await h.signIn(account.email);
    await h.pool.query(
      `update session set created_at = now() - interval '11 minutes' where user_id = (select id from "user" where email = $1)`,
      [account.email],
    );
    const reply = await client.request("POST", "/api/auth/delete-user", {
      body: { password: account.password },
    });
    expect(reply.status).toBe(400);
    expect(h.mailsTo(account.email, "delete_account")).toHaveLength(0);
  });
});
