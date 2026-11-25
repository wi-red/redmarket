import { expect, test } from "@playwright/test";
import {
  burstFromClient,
  expectedIp,
  SOURCES,
  sameOriginHeaders,
  viaClient,
} from "../lib/clients.ts";
import { ECHO_PATH, parseEcho } from "../lib/echo.ts";

const BURST = 40;
const request = { path: ECHO_PATH, headers: sameOriginHeaders() };

const expectIp = async (source: (typeof SOURCES)[keyof typeof SOURCES]) => {
  const response = await viaClient(source, request);
  expect(response.status, `${source.name} doit passer`).toBe(200);
  expect(parseEcho(response.body).ip).toBe(expectedIp(source));
};

test.describe("rate limiting par IP normalisée", () => {
  test("le blocage d'un client IPv4 ne bloque pas l'autre", async () => {
    await expectIp(SOURCES.a);
    await expectIp(SOURCES.b);

    const statuses = await burstFromClient(SOURCES.a, request, BURST);
    expect(statuses["429"] ?? 0).toBeGreaterThan(0);

    expect((await viaClient(SOURCES.a, request)).status).toBe(429);
    await expectIp(SOURCES.b);
  });

  test("un X-Forwarded-For ou x-rm-client-ip forgé ne contourne pas le blocage", async () => {
    for (const value of ["1.1.1.1", "2.2.2.2", "3.3.3.3"]) {
      const response = await viaClient(SOURCES.a, {
        path: ECHO_PATH,
        headers: sameOriginHeaders({ "x-forwarded-for": value, "x-rm-client-ip": value }),
      });
      expect(response.status).toBe(429);
    }
  });

  test("deux clients IPv6 du même /64 partagent le même compteur", async () => {
    await expectIp(SOURCES.c);

    const statuses = await burstFromClient(SOURCES.c, request, BURST);
    expect(statuses["429"] ?? 0).toBeGreaterThan(0);

    expect((await viaClient(SOURCES.c, request)).status).toBe(429);
    expect((await viaClient(SOURCES.d, request)).status).toBe(429);
  });

  test("un client IPv4 reste servi pendant que le /64 IPv6 est bloqué", async () => {
    await expectIp(SOURCES.b);
  });
});
