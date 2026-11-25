import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sanitizeProfileName } from "../src/auth/auth.ts";
import { isAllowedAuthRequest } from "../src/auth/route.ts";
import { tokenFingerprint, verifySignedToken } from "../src/auth/token.ts";

function sign(secret: string, payload: object, alg = "HS256") {
  const header = Buffer.from(JSON.stringify({ alg, typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

describe("jetons signés", () => {
  const secret = "s".repeat(40);

  it("accepte un jeton valide", () => {
    const token = sign(secret, { email: "a@b.test", exp: Math.floor(Date.now() / 1000) + 60 });
    expect(verifySignedToken(secret, token)?.email).toBe("a@b.test");
  });

  it("refuse un jeton expiré, mal signé ou d'un autre algorithme", () => {
    expect(verifySignedToken(secret, sign(secret, { exp: 1 }))).toBeUndefined();
    expect(
      verifySignedToken("autre".repeat(10), sign(secret, { exp: 9999999999 })),
    ).toBeUndefined();
    expect(verifySignedToken(secret, sign(secret, { exp: 9999999999 }, "none"))).toBeUndefined();
    expect(verifySignedToken(secret, "a.b")).toBeUndefined();
    expect(verifySignedToken(secret, "x.y.z")).toBeUndefined();
  });

  it("l'empreinte est un SHA-256 hexadécimal de 64 caractères", () => {
    expect(tokenFingerprint("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenFingerprint("abc")).not.toBe(tokenFingerprint("abd"));
  });
});

describe("routes d'authentification exposées", () => {
  it.each([
    ["POST", "/sign-in/email"],
    ["POST", "/delete-user"],
    ["GET", "/get-session"],
    ["GET", "/callback/google"],
    ["GET", "/callback/discord"],
  ])("autorise %s %s", (method, path) => {
    expect(isAllowedAuthRequest(method, path)).toBe(true);
  });

  it.each([
    ["GET", "/verify-email"],
    ["GET", "/reset-password/abc"],
    ["GET", "/delete-user/callback"],
    ["POST", "/update-user"],
    ["POST", "/link-social"],
    ["POST", "/revoke-session"],
    ["GET", "/callback/github"],
    ["POST", "/callback/google"],
    ["GET", "/sign-in/email"],
    ["DELETE", "/sign-out"],
    ["GET", "/ok"],
    ["GET", "/reference"],
  ])("refuse %s %s", (method, path) => {
    expect(isAllowedAuthRequest(method, path)).toBe(false);
  });
});

describe("sanitizeProfileName", () => {
  it("garde un nom valide", () => {
    expect(sanitizeProfileName("Jean-Pierre O'Neil")).toBe("Jean-Pierre O'Neil");
  });

  it("retire URL, balises et chiffres, et plafonne à 50", () => {
    expect(sanitizeProfileName("<script>alert(1)</script> Bob")).not.toMatch(/[<>()/\d]/);
    expect(sanitizeProfileName("a".repeat(80)).length).toBeLessThanOrEqual(50);
  });

  it("retombe sur une valeur par défaut", () => {
    expect(sanitizeProfileName("12345")).toBe("Utilisateur");
    expect(sanitizeProfileName(undefined)).toBe("Utilisateur");
  });
});
