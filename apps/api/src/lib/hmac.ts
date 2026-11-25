import { createHmac } from "node:crypto";

export function hmacHex(key: string, value: string, length = 32): string {
  return createHmac("sha256", key).update(value).digest("hex").slice(0, length);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
