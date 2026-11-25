import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hmacHex, normalizeEmail } from "../../src/lib/hmac.ts";
import {
  COMPROMISED_PASSWORD,
  createHarness,
  type Harness,
  integrationEnabled,
  randomIpv4,
  randomIpv6,
  STRONG_PASSWORD,
  uniqueEmail,
} from "./harness.ts";

describe.skipIf(!integrationEnabled)("protections HTTP", () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.shutdown();
  });

  describe("CSRF et origines", () => {
    const targets: [string, string][] = [
      ["POST", "/api/auth/sign-in/email"],
      ["POST", "/api/auth/sign-up/email"],
      ["POST", "/api/auth/request-password-reset"],
      ["PATCH", "/api/me/settings"],
    ];

    it.each(targets)("refuse un %s cross-site sur %s", async (method, url) => {
      const c = h.client();
      const reply = await c.request(method, url, {
        body: {},
        fetchSite: "cross-site",
        headers: { origin: "https://evil.test" },
      });
      expect(reply.status).toBe(403);
    });

    it("refuse Sec-Fetch-Site: same-site, Origin: null, et l'absence des deux, y compris sur /api/auth/*", async () => {
      const c = h.client();
      const body = { email: uniqueEmail(), password: STRONG_PASSWORD };
      expect(
        (await c.request("POST", "/api/auth/sign-in/email", { body, fetchSite: "same-site" }))
          .status,
      ).toBe(403);
      expect(
        (
          await c.request("POST", "/api/auth/sign-in/email", {
            body,
            fetchSite: null,
            headers: { origin: "null" },
          })
        ).status,
      ).toBe(403);
      expect(
        (await c.request("POST", "/api/auth/sign-in/email", { body, fetchSite: null })).status,
      ).toBe(403);
    });

    it("refuse un POST venant d'une autre origine du même domaine (autre port)", async () => {
      const origin = new URL(h.env.APP_URL);
      origin.port = origin.port === "8443" ? "8444" : "8443";
      const c = h.client();
      const reply = await c.request("POST", "/api/auth/sign-in/email", {
        body: { email: uniqueEmail(), password: STRONG_PASSWORD },
        fetchSite: null,
        headers: { origin: origin.origin },
      });
      expect(reply.status).toBe(403);
    });

    it("accepte l'Origin exacte quand Sec-Fetch-Site est absent", async () => {
      const c = h.client();
      const reply = await c.request("POST", "/api/auth/sign-in/email", {
        body: { email: uniqueEmail(), password: STRONG_PASSWORD },
        fetchSite: null,
        headers: { origin: new URL(h.env.APP_URL).origin },
      });
      expect(reply.status).toBe(401);
    });

    it("refuse un Host inattendu", async () => {
      const c = h.client();
      const reply = await c.request("GET", "/api/me", { headers: { host: "evil.test" } });
      expect(reply.status).toBe(421);
      expect(
        (await c.request("GET", "/api/health", { headers: { host: "evil.test" } })).status,
      ).toBe(200);
    });

    it("trustedOrigins vaut exactement [APP_URL] et les cookies sont sécurisés partout", async () => {
      const context = await h.auth.$context;
      expect(context.options.trustedOrigins).toEqual([h.env.APP_URL]);
      expect(JSON.stringify(context.options.trustedOrigins)).not.toMatch(/localhost|http:/);
      expect(context.options.advanced?.useSecureCookies).toBe(true);
    });

    it("refuse les redirections ouvertes pour chaque paramètre", async () => {
      const evil = [
        "https://evil.test",
        "//evil.test",
        "/\\evil.test",
        "https://app.evil.test",
        "javascript:alert(1)",
      ];
      for (const value of evil) {
        const c = h.client();
        const verification = await c.request("POST", "/api/auth/send-verification-email", {
          body: { email: uniqueEmail(), callbackURL: value },
        });
        expect(verification.status, `callbackURL ${value}`).toBe(403);
        const reset = await h.client().request("POST", "/api/auth/request-password-reset", {
          body: { email: uniqueEmail(), redirectTo: value },
        });
        expect(reset.status, `redirectTo ${value}`).toBe(403);
        const signIn = await h.client().request("POST", "/api/auth/sign-in/email", {
          body: { email: uniqueEmail(), password: STRONG_PASSWORD, callbackURL: value },
        });
        expect(signIn.status, `sign-in callbackURL ${value}`).toBe(403);
      }
      const ok = await h.client().request("POST", "/api/auth/request-password-reset", {
        body: { email: uniqueEmail(), redirectTo: "/reinitialisation" },
      });
      expect(ok.status).toBe(200);
    });
  });

  describe("routes d'authentification coupées", () => {
    it.each([
      ["GET", "/api/auth/verify-email?token=x"],
      ["GET", "/api/auth/reset-password/abc?callbackURL=/x"],
      ["GET", "/api/auth/delete-user/callback?token=x"],
      ["POST", "/api/auth/update-user"],
      ["POST", "/api/auth/link-social"],
    ])("%s %s répond 404", async (method, url) => {
      const reply = await h
        .client()
        .request(method, url, { body: method === "POST" ? {} : undefined });
      expect(reply.status).toBe(404);
    });

    it("GET /api/auth/verify-email ne modifie rien", async () => {
      const account = await h.register();
      const token = h.tokenOf(h.mailsTo(account.email, "verify_email").at(-1));
      const reply = await h
        .client()
        .request("GET", `/api/auth/verify-email?token=${token}&callbackURL=/verification`);
      expect(reply.status).toBe(404);
      const row = await h.pool.query('select email_verified from "user" where email = $1', [
        account.email,
      ]);
      expect(row.rows[0].email_verified).toBe(false);
    });

    it("le plugin bearer est absent et un jeton Bearer n'ouvre aucune session", async () => {
      const account = await h.registerVerified();
      const { client } = await h.signIn(account.email, account.password);
      const session = await h.pool.query(
        `select s.token from session s join "user" u on u.id = s.user_id where u.email = $1`,
        [account.email],
      );
      const context = await h.auth.$context;
      const plugins = (context.options as { plugins?: { id: string }[] }).plugins ?? [];
      expect(plugins.some((item) => item.id === "bearer")).toBe(false);
      void client;
      const reply = await h.client().request("GET", "/api/me", {
        headers: { authorization: `Bearer ${session.rows[0].token}` },
      });
      expect(reply.status).toBe(401);
    });
  });

  describe("limitation de débit", () => {
    const attempt = (c: ReturnType<Harness["client"]>, extra: Record<string, string> = {}) =>
      c.request("POST", "/api/auth/sign-in/email", {
        body: { email: uniqueEmail(), password: STRONG_PASSWORD },
        headers: extra,
      });

    it("une rotation d'adresses dans un même /64 est bloquée", async () => {
      const prefix = randomIpv6().split("::")[0];
      let blocked = false;
      for (let i = 0; i < 30; i++) {
        const reply = await attempt(
          h.client(`${prefix}:${i.toString(16)}:aaaa:bbbb:${i.toString(16)}`),
        );
        if (reply.status === 429) {
          blocked = true;
          break;
        }
      }
      expect(blocked).toBe(true);
    });

    it("deux clients d'IP distinctes ont des compteurs séparés", async () => {
      const a = h.client(randomIpv4());
      const b = h.client(randomIpv4());
      for (let i = 0; i < 25; i++) {
        await attempt(a);
      }
      expect((await attempt(a)).status).toBe(429);
      expect((await attempt(b)).status).toBe(401);
    });

    it("un X-Forwarded-For ou x-rm-client-ip forgé ne contourne pas la limite", async () => {
      const real = randomIpv4();
      const c = h.client(real);
      for (let i = 0; i < 25; i++) {
        await attempt(c, { "x-rm-client-ip": randomIpv4() });
      }
      const forged = await c.request("POST", "/api/auth/sign-in/email", {
        body: { email: uniqueEmail(), password: STRONG_PASSWORD },
        headers: {
          "x-rm-client-ip": "198.18.0.1",
          "x-forwarded-for": `198.18.0.2, ${real}, 10.0.0.6`,
        },
      });
      expect(forged.status).toBe(429);
    });

    it("la limite par IP vaut aussi hors /api/auth/* (rate limit Fastify)", async () => {
      const limited = await createHarness({ appRateLimit: { max: 3, windowMs: 60_000 } });
      try {
        const c = limited.client(randomIpv4());
        const statuses = [];
        for (let i = 0; i < 5; i++) {
          statuses.push((await c.request("GET", "/api/me")).status);
        }
        expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
        expect(statuses.slice(3)).toEqual([429, 429]);
        expect((await c.request("GET", "/api/health")).status).toBe(200);
      } finally {
        await limited.shutdown();
      }
    });

    it("redis-ratelimit indisponible : /api/auth/* et /api/me répondent 503", async () => {
      const broken = await createHarness({ rateLimitRedisUrl: "redis://127.0.0.1:1" });
      try {
        const c = broken.client();
        expect((await c.request("GET", "/api/auth/get-session")).status).toBe(503);
        expect((await attempt(c)).status).toBe(503);
        expect((await c.request("GET", "/api/me")).status).toBe(503);
        expect((await c.request("GET", "/api/health")).status).toBe(200);
      } finally {
        await broken.shutdown();
      }
    });

    it("IP cliente absente sur /api/auth/* : 400", async () => {
      const reply = await h.app.inject({
        method: "GET",
        url: "/api/auth/get-session",
        remoteAddress: "garbage",
        headers: { host: "127.0.0.1:3001" },
      });
      expect(reply.statusCode).toBe(400);
    });
  });

  describe("verrouillage par compte", () => {
    it("freine la 11e tentative, même avec le bon mot de passe, avec la réponse générique", async () => {
      const account = await h.registerVerified();
      const reference = await h.signIn(account.email, "mauvais-mot-de-passe-1", h.client());
      const wrong: number[] = [];
      for (let i = 0; i < 9; i++) {
        wrong.push(
          (await h.signIn(account.email, `mauvais-mot-de-passe-${i}`, h.client())).response.status,
        );
      }
      expect(wrong.every((status) => status === 401)).toBe(true);
      const eleventh = await h.signIn(account.email, account.password, h.client());
      expect(eleventh.response.status).toBe(401);
      expect(eleventh.response.body).toEqual(reference.response.body);
      expect(eleventh.response.setCookie).toHaveLength(0);
    });

    it("les compteurs par compte sont dans redis et absents de redis-ratelimit", async () => {
      const account = await h.registerVerified();
      for (let i = 0; i < 10; i++) {
        await h.signIn(account.email, `mauvais-${i}-mot-de-passe`, h.client());
      }
      const hash = hmacHex(h.env.EMAIL_HMAC_KEY, normalizeEmail(account.email));
      expect(await h.countersRedis.exists(`rm:acct:lock:${hash}`)).toBe(1);
      const inRateLimit = await h.rateLimitRedis
        .exists(`rm:acct:lock:${hash}`, `rm:acct:fail:${hash}`, `rm:acct:level:${hash}`)
        .catch((error: Error) => (/NOPERM/.test(error.message) ? 0 : Promise.reject(error)));
      expect(inRateLimit).toBe(0);
    });

    it("un échec sur un email inconnu ne crée aucune clé dans redis", async () => {
      const email = uniqueEmail("inconnu");
      for (let i = 0; i < 3; i++) {
        await h.signIn(email, "mauvais-mot-de-passe-xx", h.client());
      }
      const hash = hmacHex(h.env.EMAIL_HMAC_KEY, normalizeEmail(email));
      expect(
        await h.countersRedis.exists(
          `rm:acct:fail:${hash}`,
          `rm:acct:lock:${hash}`,
          `rm:acct:level:${hash}`,
        ),
      ).toBe(0);
    });
  });

  describe("énumération", () => {
    const shape = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        return value.map(shape);
      }
      if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)]));
      }
      return value === null ? "null" : typeof value;
    };

    it("inscription : même statut et même forme que l'email existe ou non", async () => {
      const existing = await h.registerVerified();
      const fresh = await h.register();
      const duplicate = await h.client().request("POST", "/api/auth/sign-up/email", {
        body: { email: existing.email, password: STRONG_PASSWORD, name: "Mallory" },
      });
      expect(duplicate.status).toBe(fresh.response.status);
      expect(shape(duplicate.body)).toEqual(shape(fresh.response.body));
      expect(h.mailsTo(existing.email, "signup_attempt")).toHaveLength(1);
      expect(duplicate.text).not.toContain(existing.client.ip);
    });

    it("reset : réponse identique que l'email existe ou non", async () => {
      const existing = await h.registerVerified();
      const a = await h
        .client()
        .request("POST", "/api/auth/request-password-reset", { body: { email: existing.email } });
      const b = await h
        .client()
        .request("POST", "/api/auth/request-password-reset", { body: { email: uniqueEmail() } });
      expect(a.status).toBe(b.status);
      expect(a.body).toEqual(b.body);
      expect(h.mailsTo(existing.email, "reset_password")).toHaveLength(1);
    });

    it("changement d'email : réponse identique vers une adresse prise ou libre, et mail informatif au titulaire", async () => {
      const owner = await h.registerVerified();
      const taken = await h.registerVerified();
      const { client } = await h.signIn(owner.email);
      const toTaken = await client.request("POST", "/api/auth/change-email", {
        body: { newEmail: taken.email, callbackURL: "/compte" },
      });
      const toFree = await client.request("POST", "/api/auth/change-email", {
        body: { newEmail: uniqueEmail("libre"), callbackURL: "/compte" },
      });
      expect(toTaken.status).toBe(toFree.status);
      expect(toTaken.body).toEqual(toFree.body);
      expect(h.mailsTo(taken.email, "email_taken")).toHaveLength(1);
    });

    it("connexion : même réponse pour un email inconnu et un mauvais mot de passe", async () => {
      const account = await h.registerVerified();
      const wrong = await h.signIn(account.email, "mauvais-mot-de-passe-1");
      const unknown = await h.signIn(uniqueEmail("inconnu"), "mauvais-mot-de-passe-1");
      expect(wrong.response.status).toBe(unknown.response.status);
      expect(wrong.response.body).toEqual(unknown.response.body);
    });

    it("temps de réponse : écart médian inférieur à 200 ms (marge large)", async () => {
      const account = await h.registerVerified();
      const measure = async (email: string) => {
        const times: number[] = [];
        for (let i = 0; i < 30; i++) {
          const start = performance.now();
          await h.signIn(email, "mauvais-mot-de-passe-1", h.client(randomIpv6()));
          times.push(performance.now() - start);
        }
        return times.sort((x, y) => x - y)[15] as number;
      };
      const known = await measure(account.email);
      const unknown = await measure(uniqueEmail("inconnu"));
      expect(Math.abs(known - unknown)).toBeLessThan(200);
    }, 60_000);
  });

  describe("mots de passe", () => {
    it("refuse un mot de passe de moins de 12 caractères, de plus de 128 et un mot de passe compromis", async () => {
      const post = (password: string) =>
        h.client().request("POST", "/api/auth/sign-up/email", {
          body: { email: uniqueEmail(), password, name: "Alice" },
        });
      expect((await post("court")).status).toBe(400);
      expect((await post("a".repeat(129))).status).toBe(400);
      expect((await post(COMPROMISED_PASSWORD)).status).toBe(400);
      expect((await post(STRONG_PASSWORD)).status).toBe(200);
    });

    it("laisse passer l'inscription quand Pwned Passwords est injoignable", async () => {
      const down = await createHarness({ pwnedDown: true });
      try {
        const reply = await down.client().request("POST", "/api/auth/sign-up/email", {
          body: { email: uniqueEmail(), password: COMPROMISED_PASSWORD, name: "Alice" },
        });
        expect(reply.status).toBe(200);
      } finally {
        await down.shutdown();
      }
    });

    it("refuse un nom hors des règles et ne le met dans aucun email", async () => {
      for (const name of [
        "<script>alert(1)</script>",
        "https://evil.test",
        "",
        "x".repeat(51),
        "Bob 42",
      ]) {
        const reply = await h.client().request("POST", "/api/auth/sign-up/email", {
          body: { email: uniqueEmail(), password: STRONG_PASSWORD, name },
        });
        expect(reply.status, name).toBe(400);
      }
      const account = await h.register(uniqueEmail(), STRONG_PASSWORD, "Zébulon");
      expect(JSON.stringify(h.mailsTo(account.email))).not.toContain("Zébulon");
    });

    it("refuse une image fournie à l'inscription, que l'email existe ou non", async () => {
      const existing = await h.registerVerified();
      for (const email of [uniqueEmail(), existing.email]) {
        const reply = await h.client().request("POST", "/api/auth/sign-up/email", {
          body: {
            email,
            password: STRONG_PASSWORD,
            name: "Alice",
            image: "https://evil.test/x.png",
          },
        });
        expect(reply.status).toBe(400);
      }
    });
  });
});
