import { expect, test } from "@playwright/test";
import { expectedIp, SOURCES, sameOriginHeaders, viaClient } from "../lib/clients.ts";
import { ECHO_PATH, parseEcho } from "../lib/echo.ts";

const forged = {
  "x-forwarded-for": "6.6.6.6, 7.7.7.7",
  "x-rm-client-ip": "8.8.8.8",
  forwarded: "for=9.9.9.9",
  "x-real-ip": "9.9.9.9",
};

const remoteClients = [SOURCES.a, SOURCES.b, SOURCES.c, SOURCES.d];

test.describe("chaîne d'IP à travers Caddy, Next et Fastify", () => {
  for (const source of remoteClients) {
    test(`${source.name} : request.ip égale son IP réelle, même avec des en-têtes forgés`, async () => {
      const plain = parseEcho(
        (await viaClient(source, { path: ECHO_PATH, headers: sameOriginHeaders() })).body,
      );
      expect(plain.ip).toBe(expectedIp(source));

      const withForged = parseEcho(
        (await viaClient(source, { path: ECHO_PATH, headers: sameOriginHeaders(forged) })).body,
      );
      expect(withForged.ip).toBe(expectedIp(source));
      expect(withForged.clientIp).toBe(plain.clientIp);
      expect(withForged.xRmClientIp).not.toBe("8.8.8.8");
      expect(withForged.xForwardedFor ?? "").not.toContain("6.6.6.6");
    });
  }

  test("deux clients IPv4 distincts donnent deux request.ip distincts", async () => {
    const a = parseEcho((await viaClient(SOURCES.a, { path: ECHO_PATH })).body);
    const b = parseEcho((await viaClient(SOURCES.b, { path: ECHO_PATH })).body);
    expect(a.ip).toBe(SOURCES.a.ipv4);
    expect(b.ip).toBe(SOURCES.b.ipv4);
    expect(a.clientIp).not.toBe(b.clientIp);
  });

  test("deux clients IPv6 du même /64 ont la même clé de rate limiting", async () => {
    const c = parseEcho((await viaClient(SOURCES.c, { path: ECHO_PATH })).body);
    const d = parseEcho((await viaClient(SOURCES.d, { path: ECHO_PATH })).body);
    expect(c.ip).toBe(SOURCES.c.ipv6);
    expect(d.ip).toBe(SOURCES.d.ipv6);
    expect(c.clientIp).toBe(d.clientIp);
  });

  test("playwright (navigateur, IPv4) : request.ip égale son IP réelle", async ({ page }) => {
    await page.goto("/");
    const result = await page.evaluate(
      async ({ path, headers }) => {
        const response = await fetch(path, { headers });
        return { status: response.status, text: await response.text() };
      },
      { path: ECHO_PATH, headers: { "x-forwarded-for": "6.6.6.6", "x-rm-client-ip": "8.8.8.8" } },
    );
    expect(result.status).toBe(200);
    expect(parseEcho(result.text).ip).toBe(SOURCES.playwright.ipv4);
  });

  test("aucune IP de client de test ne figure dans trustProxy", async () => {
    const echo = parseEcho((await viaClient(SOURCES.a, { path: ECHO_PATH })).body);
    expect(echo.trustProxy.length).toBe(2);
    for (const source of Object.values(SOURCES)) {
      expect(echo.trustProxy).not.toContain(source.ipv4);
      expect(echo.trustProxy).not.toContain(source.ipv6);
    }
    for (const entry of echo.trustProxy) {
      expect(entry).toMatch(/^[0-9a-f.:]+$/i);
      expect(entry).not.toContain("/");
    }
  });
});
