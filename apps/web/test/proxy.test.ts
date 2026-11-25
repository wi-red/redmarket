import { unstable_doesMiddlewareMatch as unstable_doesProxyMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy as middleware } from "@/proxy";

const request = (path: string, host = "redmarket.test:8443") =>
  new NextRequest(`https://${host}${path}`, { headers: { host } });

describe("middleware", () => {
  it("pose CSP avec nonce et en-têtes de sécurité", () => {
    const response = middleware(request("/connexion"));
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(response.headers.get("strict-transport-security")).toContain("max-age=");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("permissions-policy")).toContain("camera=()");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it.each([
    "/verification",
    "/confirmation-email",
    "/confirmation-suppression",
    "/reinitialisation",
    "/compte-supprime",
  ])("utilise no-referrer sur %s", (path) => {
    expect(middleware(request(path)).headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("n'intervient pas sur /api/*", () => {
    for (const path of ["/api/me", "/api/auth/sign-in/email"]) {
      expect(unstable_doesProxyMatch({ config, url: path })).toBe(false);
    }
    expect(unstable_doesProxyMatch({ config, url: "/healthz" })).toBe(false);
    expect(unstable_doesProxyMatch({ config, url: "/connexion" })).toBe(true);
  });

  it("change de nonce à chaque requête", () => {
    const a = middleware(request("/")).headers.get("content-security-policy");
    const b = middleware(request("/")).headers.get("content-security-policy");
    expect(a).not.toBe(b);
  });

  it("refuse un hôte inattendu en développement", () => {
    expect(middleware(request("/", "evil.test")).status).toBe(421);
  });
});
