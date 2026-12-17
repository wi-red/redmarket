export type PacerRedis = {
  set: (key: string, value: string, px: "PX", ms: number, nx: "NX") => Promise<string | null>;
  pttl: (key: string) => Promise<number>;
};

export type Pacer = { wait: (minMs?: number) => Promise<void> };

export const SPACING_MIN_MS = 15_000;
export const SPACING_MAX_MS = 20_000;

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createRedisPacer(
  redis: PacerRedis,
  key: string,
  options: { minMs?: number; maxMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Pacer {
  const min = options.minMs ?? SPACING_MIN_MS;
  const max = options.maxMs ?? SPACING_MAX_MS;
  const sleep = options.sleep ?? sleepFor;
  return {
    async wait(minMs = 0) {
      const delay = Math.max(minMs, Math.round(min + Math.random() * (max - min)));
      for (;;) {
        if ((await redis.set(key, "1", "PX", delay, "NX")) === "OK") return;
        const remaining = await redis.pttl(key);
        await sleep(Math.max(remaining, 200) + Math.round(Math.random() * 500));
      }
    },
  };
}

export const noPacer: Pacer = { wait: async () => undefined };

export function createMemoryPacer(
  options: { minMs?: number; maxMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Pacer {
  const min = options.minMs ?? SPACING_MIN_MS;
  const max = options.maxMs ?? SPACING_MAX_MS;
  const sleep = options.sleep ?? sleepFor;
  let last = 0;
  return {
    async wait(minMs = 0) {
      const delay = Math.max(minMs, Math.round(min + Math.random() * (max - min)));
      const remaining = last + delay - Date.now();
      if (last !== 0 && remaining > 0) await sleep(remaining);
      last = Date.now();
    },
  };
}
