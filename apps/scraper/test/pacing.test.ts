import { describe, expect, it } from "vitest";
import { createMemoryPacer, createRedisPacer } from "../src/pacer.ts";
import { isAllowed, parseRobots } from "../src/robots.ts";

describe("rythme des requêtes", () => {
  it("espace les requêtes de 15 à 20 s avec de l'aléa", async () => {
    let clock = 1_000_000;
    const waits: number[] = [];
    const realNow = Date.now;
    Date.now = () => clock;
    try {
      const pacer = createMemoryPacer({
        sleep: async (ms) => {
          waits.push(ms);
          clock += ms;
        },
      });
      for (let i = 0; i < 40; i++) await pacer.wait();
    } finally {
      Date.now = realNow;
    }
    expect(waits).toHaveLength(39);
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(15_000);
    expect(Math.max(...waits)).toBeLessThanOrEqual(20_000);
    expect(new Set(waits).size).toBeGreaterThan(10);
  });

  it("respecte le délai demandé par le site", async () => {
    let clock = 5_000_000;
    const waits: number[] = [];
    const realNow = Date.now;
    Date.now = () => clock;
    try {
      const pacer = createMemoryPacer({
        sleep: async (ms) => {
          waits.push(ms);
          clock += ms;
        },
      });
      await pacer.wait(30_000);
      await pacer.wait(30_000);
    } finally {
      Date.now = realNow;
    }
    expect(waits[0]).toBeGreaterThanOrEqual(30_000);
  });

  it("partage le rythme entre processus via Redis", async () => {
    const store = new Map<string, number>();
    let clock = 0;
    const redis = {
      set: async (key: string, _v: string, _px: "PX", ms: number) => {
        if ((store.get(key) ?? 0) > clock) return null;
        store.set(key, clock + ms);
        return "OK";
      },
      pttl: async (key: string) => Math.max((store.get(key) ?? 0) - clock, 0),
    };
    const sleep = async (ms: number) => {
      clock += ms;
    };
    const a = createRedisPacer(redis, "k", { sleep });
    const b = createRedisPacer(redis, "k", { sleep });
    await a.wait();
    const first = clock;
    await b.wait();
    expect(clock - first).toBeGreaterThanOrEqual(15_000);
  });

  it("lit Crawl-delay dans robots.txt", () => {
    const rules = parseRobots("User-agent: *\nCrawl-delay: 30\nDisallow: /x\n");
    expect(rules.crawlDelayMs).toBe(30_000);
    expect(isAllowed(rules, "/x")).toBe(false);
    expect(parseRobots("User-agent: *\nDisallow: /x\n").crawlDelayMs).toBeUndefined();
  });
});
