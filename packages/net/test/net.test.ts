import { MockAgent } from "undici";
import { describe, expect, it } from "vitest";
import { createSafeClient, isBlockedAddress, type NetError } from "../src/index.ts";

function mock() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  return agent;
}

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as NetError;
  }
  throw new Error("aucune erreur");
}

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.29.20.11",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "fe80::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "64:ff9b::7f00:1",
    "0.0.0.0",
    "pas-une-ip",
  ])("refuse %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"])(
    "accepte %s",
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );
});

describe("client sûr", () => {
  it("refuse une résolution vers une IP privée à la connexion", async () => {
    const client = createSafeClient({ allowedHosts: ["localhost"], maxBytes: 1000 });
    const error = await failure(client.get("https://localhost/"));
    expect(error.code).toBe("blocked_ip");
    await client.close();
  });

  it("refuse http, un autre port, une IP littérale et un hôte hors allowlist", async () => {
    const client = createSafeClient({
      allowedHosts: ["a.example", "127.0.0.1"],
      maxBytes: 1000,
      dispatcher: mock(),
    });
    expect((await failure(client.get("http://a.example/"))).code).toBe("bad_url");
    expect((await failure(client.get("https://a.example:8443/"))).code).toBe("bad_url");
    expect((await failure(client.get("https://127.0.0.1/"))).code).toBe("blocked_host");
    expect((await failure(client.get("https://b.example/"))).code).toBe("blocked_host");
  });

  it("suit une redirection dans l'allowlist et refuse celle qui en sort", async () => {
    const agent = mock();
    const pool = agent.get("https://a.example");
    pool.intercept({ path: "/ok" }).reply(302, "", { headers: { location: "/final" } });
    pool.intercept({ path: "/final" }).reply(200, "bonjour");
    pool
      .intercept({ path: "/evil" })
      .reply(302, "", { headers: { location: "https://evil.example/" } });
    const client = createSafeClient({
      allowedHosts: ["a.example"],
      maxBytes: 1000,
      dispatcher: agent,
    });
    const ok = await client.get("https://a.example/ok");
    expect(ok.text()).toBe("bonjour");
    expect(ok.url).toBe("https://a.example/final");
    expect((await failure(client.get("https://a.example/evil"))).code).toBe("blocked_host");
  });

  it("limite les redirections à 3 sauts", async () => {
    const agent = mock();
    const pool = agent.get("https://a.example");
    for (const [from, to] of [
      ["/0", "/1"],
      ["/1", "/2"],
      ["/2", "/3"],
      ["/3", "/4"],
    ] as const) {
      pool.intercept({ path: from }).reply(302, "", { headers: { location: to } });
    }
    const client = createSafeClient({
      allowedHosts: ["a.example"],
      maxBytes: 1000,
      dispatcher: agent,
    });
    expect((await failure(client.get("https://a.example/0"))).code).toBe("too_many_redirects");
  });

  it("abandonne quand la taille décodée dépasse le maximum", async () => {
    const agent = mock();
    agent.get("https://a.example").intercept({ path: "/gros" }).reply(200, "x".repeat(5000));
    const client = createSafeClient({
      allowedHosts: ["a.example"],
      maxBytes: 1000,
      dispatcher: agent,
    });
    expect((await failure(client.get("https://a.example/gros"))).code).toBe("too_large");
  });

  it("renvoie le statut sans lever d'erreur pour un 403", async () => {
    const agent = mock();
    agent.get("https://a.example").intercept({ path: "/" }).reply(403, "interdit");
    const client = createSafeClient({
      allowedHosts: ["a.example"],
      maxBytes: 1000,
      dispatcher: agent,
    });
    const response = await client.get("https://a.example/");
    expect(response.status).toBe(403);
  });
});
