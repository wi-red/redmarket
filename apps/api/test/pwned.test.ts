import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkPassword, PWNED_RANGE_URL } from "../src/auth/pwned.ts";

const PASSWORD = "mot-de-passe-de-test-12";
const HASH = createHash("sha1").update(PASSWORD).digest("hex").toUpperCase();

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
      } else if (path.startsWith("/slow/")) {
        setTimeout(() => response.end("x:1"), 1_000);
      } else if (path.startsWith("/huge/")) {
        response.write("A".repeat(200_000));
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
