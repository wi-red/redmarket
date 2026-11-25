import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { clientIpPlugin } from "../src/plugins/client-ip.ts";
import { csrfPlugin, isRequestSameOrigin } from "../src/plugins/csrf.ts";
import { errorsPlugin, HttpError } from "../src/plugins/errors.ts";
import { hostCheckPlugin } from "../src/plugins/host-check.ts";
import { securityHeadersPlugin } from "../src/plugins/security-headers.ts";

const ORIGIN = "https://redmarket.test:8443";

async function build(trustProxy: string[] = ["10.0.0.5", "10.0.0.6"]) {
  const app = Fastify({ trustProxy });
  await app.register(errorsPlugin);
  await app.register(securityHeadersPlugin);
  await app.register(hostCheckPlugin, { allowedHosts: ["127.0.0.1:3001"] });
  await app.register(clientIpPlugin);
  await app.register(csrfPlugin, { appOrigin: ORIGIN });
  app.get("/api/health", async () => ({ status: "ok" }));
  app.get("/api/ip", async (request) => ({
    ip: request.ip,
    key: request.clientIp,
    header: request.headers["x-rm-client-ip"],
  }));
  app.get("/api/auth/ping", async (request) => ({ key: request.clientIp }));
  app.post("/api/auth/ping", async () => ({ ok: true }));
  app.post("/api/thing", async () => ({ ok: true }));
  app.put("/api/thing", async () => ({ ok: true }));
  app.patch("/api/thing", async () => ({ ok: true }));
  app.delete("/api/thing", async () => ({ ok: true }));
  app.get("/api/boom", async () => {
    throw new Error("secret interne");
  });
  app.get("/api/http", async () => {
    throw new HttpError(401, "unauthorized", "Non authentifié");
  });
  return app;
}

const HOST = { host: "127.0.0.1:3001" };

describe("CSRF", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "refuse un %s cross-site",
    async (method) => {
      const app = await build();
      const response = await app.inject({
        method,
        url: "/api/thing",
        headers: { ...HOST, "sec-fetch-site": "cross-site", origin: "https://evil.test" },
      });
      expect(response.statusCode).toBe(403);
    },
  );

  it("refuse Sec-Fetch-Site: same-site et none", async () => {
    const app = await build();
    for (const value of ["same-site", "none"]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/thing",
        headers: { ...HOST, "sec-fetch-site": value, origin: ORIGIN },
      });
      expect(response.statusCode).toBe(403);
    }
  });

  it("refuse Origin: null et l'absence des deux en-têtes", async () => {
    const app = await build();
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/thing",
          headers: { ...HOST, origin: "null" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: "POST", url: "/api/thing", headers: HOST })).statusCode,
    ).toBe(403);
  });

  it("refuse une origine voisine (autre port, sous-domaine, schéma)", async () => {
    const app = await build();
    for (const origin of [
      "https://redmarket.test:8444",
      "https://redmarket.test",
      "http://redmarket.test:8443",
      "https://app.redmarket.test:8443",
      `${ORIGIN}.evil.test`,
    ]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/thing",
        headers: { ...HOST, origin },
      });
      expect(response.statusCode, origin).toBe(403);
    }
  });

  it("accepte same-origin et l'Origin exacte", async () => {
    const app = await build();
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/thing",
          headers: { ...HOST, "sec-fetch-site": "same-origin" },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/thing",
          headers: { ...HOST, origin: ORIGIN },
        })
      ).statusCode,
    ).toBe(200);
  });

  it("s'applique aussi à /api/auth/*", async () => {
    const app = await build();
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/ping",
      headers: { ...HOST, "sec-fetch-site": "same-site" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("ne bloque pas les méthodes sûres", async () => {
    const app = await build();
    const response = await app.inject({
      method: "GET",
      url: "/api/ip",
      headers: { ...HOST, "sec-fetch-site": "cross-site" },
    });
    expect(response.statusCode).toBe(200);
  });

  it("isRequestSameOrigin : Sec-Fetch-Site prime sur Origin", () => {
    expect(isRequestSameOrigin({ "sec-fetch-site": "cross-site", origin: ORIGIN }, ORIGIN)).toBe(
      false,
    );
    expect(isRequestSameOrigin({ origin: ORIGIN }, ORIGIN)).toBe(true);
  });
});

describe("contrôle de l'en-tête Host", () => {
  it("refuse un Host inattendu", async () => {
    const app = await build();
    for (const host of ["evil.test", "127.0.0.1:3002", "localhost:3001", "127.0.0.1"]) {
      const response = await app.inject({ method: "GET", url: "/api/ip", headers: { host } });
      expect(response.statusCode, host).toBe(421);
    }
  });

  it("accepte le Host attendu et exempte /api/health", async () => {
    const app = await build();
    expect((await app.inject({ method: "GET", url: "/api/ip", headers: HOST })).statusCode).toBe(
      200,
    );
    expect(
      (await app.inject({ method: "GET", url: "/api/health", headers: { host: "autre" } }))
        .statusCode,
    ).toBe(200);
  });
});

describe("plugin client-ip", () => {
  it("écrase x-rm-client-ip envoyé par le client", async () => {
    const app = await build();
    const response = await app.inject({
      method: "GET",
      url: "/api/ip",
      remoteAddress: "10.0.0.5",
      headers: { ...HOST, "x-rm-client-ip": "9.9.9.9", "x-forwarded-for": "203.0.113.7, 10.0.0.6" },
    });
    const body = response.json();
    expect(body.key).toBe("203.0.113.7");
    expect(body.header).toBe("203.0.113.7");
  });

  it("un X-Forwarded-For forgé depuis un pair non fiable est ignoré", async () => {
    const app = await build();
    const response = await app.inject({
      method: "GET",
      url: "/api/ip",
      remoteAddress: "198.51.100.9",
      headers: { ...HOST, "x-forwarded-for": "1.2.3.4" },
    });
    expect(response.json().key).toBe("198.51.100.9");
  });

  it("un XFF forgé avant l'IP posée par Caddy n'est pas retenu", async () => {
    const app = await build();
    const response = await app.inject({
      method: "GET",
      url: "/api/ip",
      remoteAddress: "10.0.0.5",
      headers: { ...HOST, "x-forwarded-for": "1.2.3.4, 203.0.113.7, 10.0.0.6" },
    });
    expect(response.json().key).toBe("203.0.113.7");
  });

  it("deux clients d'IP distinctes ont des clés distinctes", async () => {
    const app = await build();
    const keys = new Set<string>();
    for (const ip of ["203.0.113.7", "203.0.113.8"]) {
      const response = await app.inject({
        method: "GET",
        url: "/api/ip",
        remoteAddress: "10.0.0.5",
        headers: { ...HOST, "x-forwarded-for": `${ip}, 10.0.0.6` },
      });
      keys.add(response.json().key);
    }
    expect(keys.size).toBe(2);
  });

  it("une rotation dans un /64 donne une seule clé", async () => {
    const app = await build();
    const keys = new Set<string>();
    for (const address of [
      "2001:db8:1:2::1",
      "2001:db8:1:2:aaaa:bbbb:cccc:dddd",
      "2001:db8:1:2:ffff:ffff:ffff:ffff",
      "2001:db8:1:2:0:0:0:7",
    ]) {
      const response = await app.inject({
        method: "GET",
        url: "/api/ip",
        remoteAddress: "10.0.0.5",
        headers: { ...HOST, "x-forwarded-for": `${address}, 10.0.0.6` },
      });
      keys.add(response.json().key);
    }
    expect(keys.size).toBe(1);
  });

  it("répond 400 sur /api/auth/* quand l'IP est absente", async () => {
    const app = await build();
    const response = await app.inject({
      method: "GET",
      url: "/api/auth/ping",
      remoteAddress: "not-an-ip",
      headers: HOST,
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("erreurs et en-têtes", () => {
  it("ne divulgue pas le message d'une erreur interne", async () => {
    const app = await build();
    const response = await app.inject({ method: "GET", url: "/api/boom", headers: HOST });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("secret interne");
    expect(response.json()).toEqual({
      error: { code: "internal_error", message: "Erreur interne" },
    });
  });

  it("renvoie le format d'erreur commun", async () => {
    const app = await build();
    const response = await app.inject({ method: "GET", url: "/api/http", headers: HOST });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("unauthorized");
    expect(
      (await app.inject({ method: "GET", url: "/api/nope", headers: HOST })).json().error.code,
    ).toBe("not_found");
  });

  it("pose les en-têtes de sécurité sur les succès, 4xx et 5xx", async () => {
    const app = await build();
    for (const url of ["/api/ip", "/api/nope", "/api/boom"]) {
      const response = await app.inject({ method: "GET", url, headers: HOST });
      expect(response.headers["x-content-type-options"], url).toBe("nosniff");
      expect(response.headers["referrer-policy"], url).toBe("no-referrer");
      expect(response.headers["content-security-policy"], url).toBe(
        "default-src 'none';frame-ancestors 'none'",
      );
      expect(response.headers["cache-control"], url).toBe("no-store");
      expect(response.headers["strict-transport-security"], url).toBeUndefined();
      expect(response.headers["x-powered-by"], url).toBeUndefined();
    }
  });

  it("pose les en-têtes même sur un rejet du contrôle Host ou CSRF", async () => {
    const app = await build();
    const host = await app.inject({
      method: "GET",
      url: "/api/ip",
      headers: { host: "evil.test" },
    });
    const csrf = await app.inject({ method: "POST", url: "/api/thing", headers: HOST });
    for (const response of [host, csrf]) {
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["cache-control"]).toBe("no-store");
    }
  });
});
