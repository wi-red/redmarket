import { describe, expect, it } from "vitest";
import { normalizeIp } from "../src/lib/ip.ts";

describe("normalizeIp", () => {
  it("garde une IPv4 telle quelle", () => {
    expect(normalizeIp("203.0.113.7")).toBe("203.0.113.7");
  });

  it("démappe une IPv4 mappée en IPv6", () => {
    expect(normalizeIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(normalizeIp("::ffff:cb00:7107")).toBe("203.0.113.7");
    expect(normalizeIp("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("deux adresses du même /64 donnent la même clé", () => {
    const a = normalizeIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    const b = normalizeIp("2001:db8:1:2::1");
    const c = normalizeIp("2001:0db8:0001:0002:ffff:ffff:ffff:ffff");
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it("deux /64 voisins donnent deux clés distinctes", () => {
    const a = normalizeIp("2001:db8:1:2::1");
    const b = normalizeIp("2001:db8:1:3::1");
    const c = normalizeIp("2001:db8:1:1::1");
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it("n'est pas tronqué à /48 ni constant", () => {
    expect(normalizeIp("2001:db8:1:2::1")).not.toBe(normalizeIp("2001:db8:1:3::1"));
    expect(normalizeIp("2001:db8:1:2::1")).not.toBe(normalizeIp("2001:db8:9:9::1"));
  });

  it("traite ::1 et fe80::", () => {
    expect(normalizeIp("::1")).toBe("0:0:0:0::");
    expect(normalizeIp("fe80::1")).toBe("fe80:0:0:0::");
    expect(normalizeIp("fe80::abcd:1%eth0")).toBe("fe80:0:0:0::");
  });

  it("refuse les valeurs invalides", () => {
    for (const value of [
      "",
      undefined,
      null,
      "abc",
      "1.2.3",
      "2001:db8::1::2",
      "2001:db8:::1",
      "999.1.1.1",
      "1.2.3.4/24",
    ]) {
      expect(normalizeIp(value as string)).toBeUndefined();
    }
  });
});
