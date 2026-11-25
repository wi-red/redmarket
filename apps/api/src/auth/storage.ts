import type { Redis } from "ioredis";
import { RedisUnavailableError } from "../lib/redis.ts";

const CONSUME = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if count == 1 or ttl < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

export type RateLimitStorage = {
  consume: (
    key: string,
    rule: { window: number; max: number },
  ) => Promise<{ allowed: boolean; retryAfter: number | null }>;
};

export function createAuthRateLimitStorage(redis: Redis, prefix = "rm:rl:auth:"): RateLimitStorage {
  return {
    async consume(key, rule) {
      try {
        const result = (await redis.eval(CONSUME, 1, `${prefix}${key}`, rule.window)) as [
          number,
          number,
        ];
        const [count, ttl] = result;
        const allowed = count <= rule.max;
        return { allowed, retryAfter: allowed ? null : Math.max(ttl, 1) };
      } catch (error) {
        throw new RedisUnavailableError({ cause: error });
      }
    },
  };
}
