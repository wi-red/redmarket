import type { Redis } from "ioredis";
import { hmacHex, normalizeEmail } from "../lib/hmac.ts";

export const MAIL_LIMIT_PER_HOUR = 3;
export const MAIL_LIMIT_PER_DAY = 10;

const RESERVE = `
local hourly = tonumber(redis.call('GET', KEYS[1]) or '0')
local daily = tonumber(redis.call('GET', KEYS[2]) or '0')
if hourly >= tonumber(ARGV[1]) or daily >= tonumber(ARGV[2]) then return 0 end
if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], 3600) end
if redis.call('INCR', KEYS[2]) == 1 then redis.call('EXPIRE', KEYS[2], 86400) end
return 1
`;

const RELEASE = `
for i = 1, 2 do
  local value = redis.call('GET', KEYS[i])
  if value and tonumber(value) > 0 then redis.call('DECR', KEYS[i]) end
end
return 1
`;

function keys(hash: string): [string, string] {
  return [`rm:mail:h:${hash}`, `rm:mail:d:${hash}`];
}

export function createMailLimiter(redis: Redis, hmacKey: string) {
  const hashOf = (email: string) => hmacHex(hmacKey, normalizeEmail(email));
  return {
    hashOf,
    async reserve(email: string): Promise<boolean> {
      const [hourly, daily] = keys(hashOf(email));
      const result = await redis.eval(
        RESERVE,
        2,
        hourly,
        daily,
        MAIL_LIMIT_PER_HOUR,
        MAIL_LIMIT_PER_DAY,
      );
      return result === 1;
    },
    async release(email: string): Promise<void> {
      const [hourly, daily] = keys(hashOf(email));
      await redis.eval(RELEASE, 2, hourly, daily);
    },
  };
}

export type MailLimiter = ReturnType<typeof createMailLimiter>;
