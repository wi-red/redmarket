import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function tokenFingerprint(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type EmailTokenPayload = {
  email?: string;
  updateTo?: string;
  requestType?: string;
  userId?: string;
  exp?: number;
};

export function verifySignedToken(secret: string, token: string): EmailTokenPayload | undefined {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return undefined;
  }
  const [header, payload, signature] = parts as [string, string, string];
  try {
    const expected = createHmac("sha256", secret).update(`${header}.${payload}`).digest();
    const given = Buffer.from(signature, "base64url");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return undefined;
    }
    const head = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as { alg?: string };
    if (head.alg !== "HS256") {
      return undefined;
    }
    const body = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as EmailTokenPayload;
    if (typeof body.exp === "number" && body.exp * 1000 < Date.now()) {
      return undefined;
    }
    return body;
  } catch {
    return undefined;
  }
}

export function decodeTokenPayload(token: string): EmailTokenPayload | undefined {
  const payload = token.split(".")[1];
  if (!payload) {
    return undefined;
  }
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as EmailTokenPayload;
  } catch {
    return undefined;
  }
}
