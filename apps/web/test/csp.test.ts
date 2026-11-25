import { describe, expect, it } from "vitest";
import { buildCsp, generateNonce, referrerPolicyFor } from "@/lib/csp";

describe("buildCsp", () => {
  const csp = buildCsp({ nonce: "abc", dev: false, upgradeInsecure: true });

  it("applique les directives exigées", () => {
    for (const directive of [
      "default-src 'self'",
      "script-src 'self' 'nonce-abc' 'strict-dynamic'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "connect-src 'self'",
      "worker-src 'self'",
      "font-src 'self'",
      "upgrade-insecure-requests",
    ]) {
      expect(csp.split("; ")).toContain(directive);
    }
  });

  it("n'autorise ni unsafe-eval ni unsafe-inline en production", () => {
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("unsafe-inline");
  });

  it("autorise unsafe-eval seulement en développement", () => {
    const dev = buildCsp({ nonce: "abc", dev: true, upgradeInsecure: false });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
});

describe("generateNonce", () => {
  it("produit un nonce différent à chaque appel", () => {
    expect(generateNonce()).not.toBe(generateNonce());
    expect(generateNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});

describe("referrerPolicyFor", () => {
  it("coupe le referrer sur les pages à jeton", () => {
    for (const path of [
      "/reinitialisation",
      "/verification",
      "/compte-supprime",
      "/confirmation-email",
      "/confirmation-suppression",
    ]) {
      expect(referrerPolicyFor(path)).toBe("no-referrer");
    }
  });

  it("garde strict-origin-when-cross-origin ailleurs", () => {
    expect(referrerPolicyFor("/connexion")).toBe("strict-origin-when-cross-origin");
  });
});
