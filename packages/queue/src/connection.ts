import { parseRedisUrl } from "@redmarket/shared";
import { Redis } from "ioredis";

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

export function createRedisClient(connection: RedisConnectionOptions) {
  return new Redis({ ...connection, maxRetriesPerRequest: 2 });
}
