import { parseRedisUrl } from "@redmarket/shared";

export type RedisConnectionOptions = ReturnType<typeof parseRedisUrl> & {
  connectTimeout: number;
  enableOfflineQueue?: boolean;
};

export function redisConnection(
  url: string,
  username: string,
  password: string,
): RedisConnectionOptions {
  return { ...parseRedisUrl(url, username, password), connectTimeout: 5_000 };
}
