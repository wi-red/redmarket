import type { Redis } from "ioredis";

export const LOGIN_FAILURE_LIMIT = 10;
export const LOGIN_FAILURE_WINDOW_SECONDS = 900;
const LOCK_BASE_SECONDS = 900;
const LOCK_MAX_SECONDS = 14_400;
const LEVEL_TTL_SECONDS = 86_400;

const RECORD_FAILURE = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if count >= tonumber(ARGV[2]) then
  local level = redis.call('INCR', KEYS[3])
  redis.call('EXPIRE', KEYS[3], ARGV[5])
  local duration = math.min(tonumber(ARGV[3]) * (2 ^ (level - 1)), tonumber(ARGV[4]))
  redis.call('SET', KEYS[2], '1', 'EX', math.floor(duration))
  redis.call('DEL', KEYS[1])
  return { count, math.floor(duration) }
end
return { count, 0 }
`;

function keys(hash: string) {
  return {
    fail: `rm:acct:fail:${hash}`,
    lock: `rm:acct:lock:${hash}`,
    level: `rm:acct:level:${hash}`,
  };
}

export async function isAccountLocked(redis: Redis, hash: string): Promise<boolean> {
  return (await redis.exists(keys(hash).lock)) === 1;
}

export async function recordLoginFailure(
  redis: Redis,
  hash: string,
): Promise<{ count: number; lockedForSeconds: number }> {
  const k = keys(hash);
  const [count, lockedForSeconds] = (await redis.eval(
    RECORD_FAILURE,
    3,
    k.fail,
    k.lock,
    k.level,
    LOGIN_FAILURE_WINDOW_SECONDS,
    LOGIN_FAILURE_LIMIT,
    LOCK_BASE_SECONDS,
    LOCK_MAX_SECONDS,
    LEVEL_TTL_SECONDS,
  )) as [number, number];
  return { count, lockedForSeconds };
}

export async function clearLoginFailures(redis: Redis, hash: string): Promise<void> {
  await redis.del(keys(hash).fail);
}
