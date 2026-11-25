import { readdirSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { expect, test } from "@playwright/test";

const reaches = (host: string, port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: 3000 });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(false));
  });

const keyFiles = (directory: string, skip: Set<string>): string[] => {
  const found: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry);
    if (skip.has(full)) continue;
    let stats: ReturnType<typeof statSync>;
    try {
      stats = statSync(full, { throwIfNoEntry: false }) as ReturnType<typeof statSync>;
    } catch {
      continue;
    }
    if (!stats) continue;
    if (stats.isDirectory()) {
      found.push(...keyFiles(full, skip));
    } else if (entry.endsWith(".key")) {
      found.push(full);
    }
  }
  return found;
};

test.describe("isolation du réseau e2e-clients", () => {
  test("web, api, PostgreSQL, Redis et Mailpit (SMTP) sont injoignables", async () => {
    const targets: Array<[string, number]> = [
      ["web", 3000],
      ["172.29.10.11", 3000],
      ["api", 3001],
      ["postgres", 5432],
      ["redis", 6379],
      ["redis-ratelimit", 6379],
      ["172.29.10.10", 8444],
    ];
    for (const [host, port] of targets) {
      expect(await reaches(host, port), `${host}:${port} ne doit pas être joignable`).toBe(false);
    }
  });

  test("caddy est joignable par son adresse sur e2e-clients", async () => {
    expect(await reaches("redmarket.test", 8444)).toBe(true);
  });

  test("aucun fichier *.key dans le conteneur Playwright", async () => {
    const skip = new Set(["/proc", "/sys", "/dev", "/work/node_modules", "/ms-playwright"]);
    expect(keyFiles("/", skip)).toEqual([]);
  });

  test("le volume de CA ne contient que root.crt", async () => {
    expect(readdirSync("/ca")).toEqual(["root.crt"]);
  });
});
