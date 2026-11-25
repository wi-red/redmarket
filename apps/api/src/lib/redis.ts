import { parseRedisUrl } from "@redmarket/shared";
import { Redis } from "ioredis";

export class RedisUnavailableError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("Redis indisponible", options);
    this.name = "RedisUnavailableError";
  }
}

export function createRedis(url: string, username: string, password: string, name: string): Redis {
  const client = new Redis({
    ...parseRedisUrl(url, username, password),
    connectionName: name,
    connectTimeout: 2_000,
    commandTimeout: 2_000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
    lazyConnect: false,
  });
  client.on("error", () => undefined);
  return client;
}

const UNAVAILABLE =
  /Connection is closed|ECONN|ETIMEDOUT|EPIPE|Command timed out|Stream isn't writeable|max retries|ENOTFOUND|Connection is not ready/i;

export function isRedisUnavailable(error: unknown): boolean {
  if (error instanceof RedisUnavailableError) {
    return true;
  }
  if (error instanceof Error) {
    return error.name === "MaxRetriesPerRequestError" || UNAVAILABLE.test(error.message);
  }
  return false;
}

export async function ensureRedisReady(
  client: Redis,
  options: { ping?: boolean } = {},
): Promise<void> {
  try {
    if (client.status !== "ready") {
      throw new RedisUnavailableError();
    }
    if (options.ping !== false) {
      await client.ping();
    }
  } catch (error) {
    throw new RedisUnavailableError({ cause: error });
  }
}
