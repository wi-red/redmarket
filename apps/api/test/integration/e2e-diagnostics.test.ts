import { afterAll, describe, expect, it } from "vitest";
import {
  createHarness,
  type Harness,
  integrationEnabled,
  PROXY_CADDY,
  randomIpv4,
} from "./harness.ts";

describe.skipIf(!integrationEnabled)("route de diagnostic e2e", () => {
  const harnesses: Harness[] = [];
  afterAll(async () => {
    await Promise.all(harnesses.map((item) => item.shutdown()));
  });

  it("n'existe pas sans E2E_DIAGNOSTICS=1", async () => {
    const h = await createHarness();
    harnesses.push(h);
    const c = h.client();
    expect((await c.request("GET", "/api/_e2e/echo")).status).toBe(404);
    expect((await c.request("POST", "/api/_e2e/echo", { body: {} })).status).toBe(404);
  });

  it("renvoie les en-têtes de chaîne d'IP et rien de sensible quand elle est activée", async () => {
    const h = await createHarness({ envOverrides: { E2E_DIAGNOSTICS: "1" } });
    harnesses.push(h);
    const ip = randomIpv4();
    const c = h.client(ip);
    const get = await c.request("GET", "/api/_e2e/echo", {
      headers: {
        cookie: "secret=valeur",
        authorization: "Bearer secret",
        "x-rm-client-ip": "9.9.9.9",
      },
    });
    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({
      ip,
      clientIp: ip,
      xRmClientIp: ip,
      xForwardedFor: `${ip}, ${PROXY_CADDY}`,
      secFetchSite: "same-origin",
      origin: null,
    });
    expect(get.text).not.toMatch(/secret|valeur|Bearer/);
    const post = await c.request("POST", "/api/_e2e/echo", {
      body: { motDePasse: "ne-pas-renvoyer" },
    });
    expect(post.status).toBe(200);
    expect(post.text).not.toContain("ne-pas-renvoyer");
    const cross = await c.request("POST", "/api/_e2e/echo", { body: {}, fetchSite: "cross-site" });
    expect(cross.status).toBe(403);
    const badHost = await c.request("GET", "/api/_e2e/echo", { headers: { host: "evil.test" } });
    expect(badHost.status).toBe(421);
  });

  it("RATE_LIMIT_API_MAX abaisse la limite globale", async () => {
    const h = await createHarness({
      envOverrides: { E2E_DIAGNOSTICS: "1", RATE_LIMIT_API_MAX: "5" },
      appRateLimit: {},
    });
    harnesses.push(h);
    const c = h.client(randomIpv4());
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await c.request("GET", "/api/_e2e/echo")).status);
    }
    expect(statuses.slice(0, 5).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(5)).toEqual([429, 429]);
  });
});
