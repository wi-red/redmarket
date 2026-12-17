import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkPassword, PWNED_RANGE_URL } from "../src/auth/pwned.ts";
import { drainViolations } from "./setup/no-external-network.ts";

const RECORDED = readFileSync(new URL("./fixtures/pwned-range-5BAA6.txt", import.meta.url), "utf8");
const PASSWORD_LINE = /^1E4C9B93F3F0682250B6CF8331B7EE68FD8:\d+\r?$/m;

const PASSWORD = "mot-de-passe-de-test-12";
const HASH = createHash("sha1").update(PASSWORD).digest("hex").toUpperCase();

function realisticBody(suffix: string | undefined, count = "1", lines = 2_700): string {
  const rows: string[] = [];
  for (let i = 0; i < lines; i++) {
    const row = createHash("sha1").update(`filler-${i}`).digest("hex").toUpperCase().slice(5);
    rows.push(`${row}:${i % 7 === 0 ? 0 : i + 1}`);
  }
  if (suffix) {
    rows.splice(1_234, 0, `${suffix}:${count}`);
  }
  return `${rows.join("\r\n")}\r\n`;
}

describe("Pwned Passwords", () => {
  let server: Server;
  let baseUrl = "";
  const seen: IncomingMessage[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      seen.push(request);
      const path = request.url ?? "";
      if (path.startsWith("/clean/")) {
        response.end(
          "0000000000000000000000000000000000A:3\r\n1111111111111111111111111111111111B:0\r\n",
        );
      } else if (path.startsWith("/pwned/")) {
        response.end(`${HASH.slice(5)}:42\r\n0000000000000000000000000000000000A:3\r\n`);
      } else if (path.startsWith("/padded/")) {
        response.end(`${HASH.slice(5)}:0\r\n`);
      } else if (path.startsWith("/recorded/5BAA6")) {
        response.end(RECORDED);
      } else if (path.startsWith("/recorded-absent/")) {
        response.end(RECORDED.replace(PASSWORD_LINE, ""));
      } else if (path.startsWith("/recorded-padded/")) {
        response.end(RECORDED.replace(PASSWORD_LINE, "1E4C9B93F3F0682250B6CF8331B7EE68FD8:0"));
      } else if (path.startsWith("/real-pwned/")) {
        response.end(realisticBody(HASH.slice(5), "42"));
      } else if (path.startsWith("/real-clean/")) {
        response.end(realisticBody(undefined));
      } else if (path.startsWith("/real-padded/")) {
        response.end(realisticBody(HASH.slice(5), "0"));
      } else if (path.startsWith("/real-over/")) {
        response.end(realisticBody(HASH.slice(5), "42", 30_000));
      } else if (path.startsWith("/slow/")) {
        setTimeout(() => response.end("x:1"), 1_000);
      } else if (path.startsWith("/huge/")) {
        response.write("A".repeat(1_500_000));
        response.end();
      } else if (path.startsWith("/redirect/")) {
        response.writeHead(302, { location: "/pwned/" });
        response.end();
      } else {
        response.writeHead(500);
        response.end("erreur");
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("utilise une URL fixe en https", () => {
    expect(PWNED_RANGE_URL).toBe("https://api.pwnedpasswords.com/range/");
  });

  it("reconnaît un mot de passe absent, compromis, ou à compteur nul (bourrage)", async () => {
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/clean/` })).toBe("clean");
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/pwned/` })).toBe("compromised");
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/padded/` })).toBe("clean");
  });

  it("réponse réelle enregistrée : présent, absent du même préfixe, bourrage à 0", async () => {
    expect(RECORDED).toMatch(PASSWORD_LINE);
    expect(await checkPassword("password", { baseUrl: `${baseUrl}/recorded/` })).toBe(
      "compromised",
    );
    expect(await checkPassword("password", { baseUrl: `${baseUrl}/recorded-absent/` })).toBe(
      "clean",
    );
    expect(await checkPassword("password", { baseUrl: `${baseUrl}/recorded-padded/` })).toBe(
      "clean",
    );
  });

  it("la garde réseau refuse un hôte non local", () => {
    expect(() => net.connect({ host: "example.com", port: 443 })).toThrow(/interdite/);
    expect(drainViolations()).toEqual(["example.com"]);
  });

  it("traite une réponse réaliste de plus de 100 Ko", async () => {
    expect(realisticBody(undefined).length).toBeGreaterThan(100_000);
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/real-pwned/` })).toBe(
      "compromised",
    );
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/real-clean/` })).toBe("clean");
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/real-padded/` })).toBe("clean");
  });

  it("refuse une réponse au-delà de la limite de 1 Mio", async () => {
    expect(realisticBody(HASH.slice(5), "42", 30_000).length).toBeGreaterThan(1_048_576);
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/real-over/` })).toBe("unavailable");
  });

  it("indique la cause de l'échec ouvert", async () => {
    const causes: string[] = [];
    const onUnavailable = (cause: string) => causes.push(cause);
    await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/slow/`, timeoutMs: 100, onUnavailable });
    await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/boom/`, onUnavailable });
    await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/huge/`, onUnavailable });
    await checkPassword(PASSWORD, { baseUrl: "http://127.0.0.1:1/", onUnavailable });
    expect(causes).toEqual(["timeout", "http_status", "too_large", "network"]);
  });

  it("n'envoie que le préfixe de 5 caractères et l'en-tête Add-Padding", async () => {
    seen.length = 0;
    await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/clean/` });
    const request = seen[0];
    expect(request?.url).toBe(`/clean/${HASH.slice(0, 5)}`);
    expect(request?.headers["add-padding"]).toBe("true");
    expect(JSON.stringify(request?.headers)).not.toContain(HASH.slice(5, 15));
    expect(request?.url).not.toContain(PASSWORD);
  });

  it("échoue ouvert sur lenteur, réponse énorme, redirection et erreur 500", async () => {
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/slow/`, timeoutMs: 100 })).toBe(
      "unavailable",
    );
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/huge/` })).toBe("unavailable");
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/redirect/` })).toBe("unavailable");
    expect(await checkPassword(PASSWORD, { baseUrl: `${baseUrl}/boom/` })).toBe("unavailable");
  });

  it("échoue ouvert quand le serveur est injoignable", async () => {
    expect(await checkPassword(PASSWORD, { baseUrl: "http://127.0.0.1:1/" })).toBe("unavailable");
  });
});
