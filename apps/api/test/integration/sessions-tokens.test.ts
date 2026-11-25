import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createHarness,
  type Harness,
  integrationEnabled,
  STRONG_PASSWORD,
  uniqueEmail,
} from "./harness.ts";

const NEW_PASSWORD = "another-long-passphrase-99"; // gitleaks:allow

describe.skipIf(!integrationEnabled)("sessions et jetons", () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.shutdown();
  });

  describe("sessions", () => {
    it("le cookie change entre deux connexions, est httpOnly, Secure, SameSite=Lax et sans Domain", async () => {
      const account = await h.registerVerified();
      const first = await h.signIn(account.email);
      const second = await h.signIn(account.email, STRONG_PASSWORD, h.client(first.client.ip));
      expect(first.response.status).toBe(200);
      const [a] = first.response.setCookie;
      const [b] = second.response.setCookie;
      expect(a).toBeDefined();
      expect(a?.split(";")[0]).not.toBe(b?.split(";")[0]);
      for (const line of first.response.setCookie) {
        expect(line).toMatch(/HttpOnly/i);
        expect(line).toMatch(/Secure/i);
        expect(line).toMatch(/SameSite=Lax/i);
        expect(line).not.toMatch(/Domain=/i);
        expect(line).toMatch(/^__(Secure|Host)-/);
      }
    });

    it("la réponse de connexion ne contient pas le jeton de session", async () => {
      const account = await h.registerVerified();
      const { response } = await h.signIn(account.email);
      const token = (
        await h.pool.query(
          `select s.token from session s join "user" u on u.id = s.user_id where u.email = $1`,
          [account.email],
        )
      ).rows[0].token as string;
      expect(response.text).not.toContain(token);
      expect(response.body).not.toHaveProperty("token");
    });

    it("la session est supprimée en base après la déconnexion", async () => {
      const account = await h.registerVerified();
      const { client } = await h.signIn(account.email);
      expect((await client.request("GET", "/api/me")).status).toBe(200);
      const before = await h.pool.query(
        `select count(*)::int as n from session s join "user" u on u.id = s.user_id where u.email = $1`,
        [account.email],
      );
      expect(before.rows[0].n).toBe(1);
      const stolen = client.cookieHeader();
      expect((await client.request("POST", "/api/auth/sign-out", { body: {} })).status).toBe(200);
      const after = await h.pool.query(
        `select count(*)::int as n from session s join "user" u on u.id = s.user_id where u.email = $1`,
        [account.email],
      );
      expect(after.rows[0].n).toBe(0);
      const replay = await h.client().request("GET", "/api/me", { headers: { cookie: stolen } });
      expect(replay.status).toBe(401);
    });

    it("refuse une session de plus de 30 jours et la supprime", async () => {
      const account = await h.registerVerified();
      const { client } = await h.signIn(account.email);
      await h.pool.query(
        `update session set created_at = now() - interval '31 days', expires_at = now() + interval '5 days'
         where user_id = (select id from "user" where email = $1)`,
        [account.email],
      );
      expect((await client.request("GET", "/api/me")).status).toBe(401);
      const left = await h.pool.query(
        `select count(*)::int as n from session where user_id = (select id from "user" where email = $1)`,
        [account.email],
      );
      expect(left.rows[0].n).toBe(0);
    });

    it("get-session renvoie null pour une session de plus de 30 jours", async () => {
      const account = await h.registerVerified();
      const { client } = await h.signIn(account.email);
      await h.pool.query(
        `update session set created_at = now() - interval '31 days', expires_at = now() + interval '5 days'
         where user_id = (select id from "user" where email = $1)`,
        [account.email],
      );
      const reply = await client.request("GET", "/api/auth/get-session");
      expect(reply.status).toBe(200);
      expect(reply.body).toBeNull();
    });

    it("une ligne session seule ne permet pas de forger un cookie valide", async () => {
      const account = await h.registerVerified();
      const { client } = await h.signIn(account.email);
      const token = (
        await h.pool.query(
          `select s.token from session s join "user" u on u.id = s.user_id where u.email = $1`,
          [account.email],
        )
      ).rows[0].token as string;
      const cookieName = [...client.cookies.keys()][0] as string;
      for (const value of [
        token,
        `${token}.AAAA`,
        encodeURIComponent(`${token}.forgedsignature`),
      ]) {
        const reply = await h
          .client()
          .request("GET", "/api/me", { headers: { cookie: `${cookieName}=${value}` } });
        expect(reply.status).toBe(401);
      }
    });

    it("/api/me : 401 sans session, et chaque utilisateur ne voit que ses données", async () => {
      expect((await h.client().request("GET", "/api/me")).status).toBe(401);
      const a = await h.registerVerified();
      const b = await h.registerVerified();
      const sa = await h.signIn(a.email);
      const sb = await h.signIn(b.email);
      const meA = await sa.client.request(
        "GET",
        `/api/me?id=${(await sb.client.request("GET", "/api/me")).body.user.id}`,
      );
      expect(meA.body.user.email).toBe(a.email);
      const meB = await sb.client.request("GET", "/api/me");
      expect(meB.body.user.email).toBe(b.email);
      expect(meB.body.hasPassword).toBe(true);
    });
  });

  describe("jetons d'email", () => {
    it("le lien de vérification n'est utilisable qu'une fois et passe emailVerified à true", async () => {
      const account = await h.register();
      const token = h.tokenOf(h.mailsTo(account.email, "verify_email").at(-1));
      const first = await h.client().request("POST", "/api/email/verify", { body: { token } });
      expect(first.status).toBe(200);
      expect(first.body).toEqual({ status: "ok", purpose: "verify_email" });
      const replay = await h.client().request("POST", "/api/email/verify", { body: { token } });
      expect(replay.status).toBe(400);
      expect(replay.body.error.code).toBe("invalid_token");
      const row = await h.pool.query(`select email_verified from "user" where email = $1`, [
        account.email,
      ]);
      expect(row.rows[0].email_verified).toBe(true);
      const used = await h.pool.query(
        `select count(*)::int as n from email_token_use where purpose = 'verify_email'`,
      );
      expect(used.rows[0].n).toBeGreaterThan(0);
    });

    it("refuse un jeton falsifié sans rien écrire dans email_token_use", async () => {
      const before = await h.pool.query(`select count(*)::int as n from email_token_use`);
      const reply = await h.client().request("POST", "/api/email/verify", {
        body: {
          token: ["eyJhbGciOiJIUzI1NiJ9", "eyJlbWFpbCI6ImFAYi50ZXN0In0", "signaturebidon"].join(
            ".",
          ),
        },
      });
      expect(reply.status).toBe(400);
      const after = await h.pool.query(`select count(*)::int as n from email_token_use`);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    });

    it("connexion refusée tant que l'email n'est pas vérifié", async () => {
      const account = await h.register();
      const { response } = await h.signIn(account.email);
      expect(response.status).toBe(403);
      expect(response.setCookie).toHaveLength(0);
    });

    it("changement d'email en deux étapes, jetons à usage unique, autres sessions révoquées", async () => {
      const account = await h.registerVerified();
      const other = await h.signIn(account.email);
      const { client } = await h.signIn(account.email);
      const newEmail = uniqueEmail("nouveau");
      const request = await client.request("POST", "/api/auth/change-email", {
        body: { newEmail, callbackURL: "/compte" },
      });
      expect(request.status).toBe(200);
      const approveToken = h.tokenOf(h.mailsTo(account.email, "change_email_approve").at(-1));
      const approve = await client.request("POST", "/api/email/verify", {
        body: { token: approveToken },
      });
      expect(approve.body).toEqual({ status: "ok", purpose: "change_email_approve" });
      const confirmToken = h.tokenOf(h.mailsTo(newEmail, "change_email_confirm").at(-1));
      const confirm = await client.request("POST", "/api/email/verify", {
        body: { token: confirmToken },
      });
      expect(confirm.body).toEqual({ status: "ok", purpose: "change_email_confirm" });
      const row = await h.pool.query(`select email from "user" where email = $1`, [newEmail]);
      expect(row.rows).toHaveLength(1);
      for (const token of [approveToken, confirmToken]) {
        expect(
          (await client.request("POST", "/api/email/verify", { body: { token } })).status,
        ).toBe(400);
      }
      expect((await other.client.request("GET", "/api/me")).status).toBe(401);
      expect((await client.request("GET", "/api/me")).status).toBe(200);
    });

    it("reset : identifiants hachés en base, jeton à usage unique, révocation de toutes les sessions, emailVerified fixé", async () => {
      const account = await h.register();
      await h.client().request("POST", "/api/auth/request-password-reset", {
        body: { email: account.email, redirectTo: "/reinitialisation" },
      });
      const token = h.tokenOf(h.mailsTo(account.email, "reset_password").at(-1));
      const identifiers = await h.pool.query(`select identifier from verification`);
      expect(identifiers.rows.some((row) => String(row.identifier).includes(token))).toBe(false);

      const userId = (await h.pool.query(`select id from "user" where email = $1`, [account.email]))
        .rows[0].id as string;
      const context = await h.auth.$context;
      await context.internalAdapter.createSession(userId);
      await context.internalAdapter.createSession(userId);

      const reset = await h.client().request("POST", "/api/auth/reset-password", {
        body: { token, newPassword: NEW_PASSWORD },
      });
      expect(reset.status).toBe(200);
      const sessions = await h.pool.query(
        `select count(*)::int as n from session where user_id = $1`,
        [userId],
      );
      expect(sessions.rows[0].n).toBe(0);
      const row = await h.pool.query(`select email_verified from "user" where id = $1`, [userId]);
      expect(row.rows[0].email_verified).toBe(true);
      const replay = await h.client().request("POST", "/api/auth/reset-password", {
        body: { token, newPassword: "yet-another-passphrase-7" },
      });
      expect(replay.status).toBe(400);
      expect((await h.signIn(account.email, NEW_PASSWORD)).response.status).toBe(200);
      expect((await h.signIn(account.email, account.password)).response.status).toBe(401);
    });

    it("changePassword exige le mot de passe actuel et révoque les autres sessions", async () => {
      const account = await h.registerVerified();
      const other = await h.signIn(account.email);
      const { client } = await h.signIn(account.email);
      const wrong = await client.request("POST", "/api/auth/change-password", {
        body: { currentPassword: "mauvais-mot-de-passe-1", newPassword: NEW_PASSWORD },
      });
      expect(wrong.status).toBe(400);
      const changed = await client.request("POST", "/api/auth/change-password", {
        body: {
          currentPassword: account.password,
          newPassword: NEW_PASSWORD,
          revokeOtherSessions: false,
        },
      });
      expect(changed.status).toBe(200);
      expect((await other.client.request("GET", "/api/me")).status).toBe(401);
      expect((await client.request("GET", "/api/me")).status).toBe(200);
    });
  });

  describe("OAuth", () => {
    it("les jetons OAuth sont mis à null en base", async () => {
      const account = await h.registerVerified();
      const userId = (await h.pool.query(`select id from "user" where email = $1`, [account.email]))
        .rows[0].id as string;
      const context = await h.auth.$context;
      await context.internalAdapter.linkAccount({
        userId,
        providerId: "google",
        accountId: `g-${userId}`,
        accessToken: "access",
        refreshToken: "refresh",
        idToken: "id",
      });
      const row = await h.pool.query(
        `select access_token, refresh_token, id_token from account where user_id = $1 and provider_id = 'google'`,
        [userId],
      );
      expect(row.rows[0]).toEqual({ access_token: null, refresh_token: null, id_token: null });
    });

    it("la liaison sur un compte jamais vérifié supprime le mot de passe et révoque les sessions", async () => {
      const account = await h.register();
      const userId = (await h.pool.query(`select id from "user" where email = $1`, [account.email]))
        .rows[0].id as string;
      const context = await h.auth.$context;
      await context.internalAdapter.createSession(userId);
      await context.internalAdapter.linkAccount({
        userId,
        providerId: "discord",
        accountId: `d-${userId}`,
      });
      const credential = await h.pool.query(
        `select count(*)::int as n from account where user_id = $1 and provider_id = 'credential'`,
        [userId],
      );
      expect(credential.rows[0].n).toBe(0);
      const sessions = await h.pool.query(
        `select count(*)::int as n from session where user_id = $1`,
        [userId],
      );
      expect(sessions.rows[0].n).toBe(0);
    });

    it("la configuration refuse les emails différents et n'a aucun fournisseur de confiance", async () => {
      const context = await h.auth.$context;
      expect(context.options.account?.accountLinking?.allowDifferentEmails).toBe(false);
      expect(context.options.account?.accountLinking?.trustedProviders).toEqual([]);
      expect(context.options.verification?.storeIdentifier).toBe("hashed");
    });
  });

  describe("données de sécurité", () => {
    it("security_event ne contient ni email, ni jeton, ni adresse IP en clair", async () => {
      const account = await h.registerVerified();
      await h.signIn(account.email, "mauvais-mot-de-passe-1");
      await h.signIn(account.email);
      await h
        .client()
        .request("POST", "/api/auth/request-password-reset", { body: { email: account.email } });
      const rows = await h.pool.query(`select * from security_event`);
      expect(rows.rowCount).toBeGreaterThan(0);
      const dump = JSON.stringify(rows.rows);
      expect(dump).not.toContain("@");
      expect(dump).not.toContain(account.client.ip);
      expect(dump).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/);
      const types = new Set(rows.rows.map((row) => row.type));
      expect(types.has("login_failure")).toBe(true);
      expect(types.has("login_success")).toBe(true);
    });
  });
});
