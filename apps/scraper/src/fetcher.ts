import { NetError, type SafeClient, type SafeResponse } from "@redmarket/net";
import { type BlockVerdict, detectBlock } from "./block.ts";
import { isAllowed, parseRobots, type RobotsRules } from "./robots.ts";

export type FetchResult =
  | { kind: "ok"; response: SafeResponse; text: string }
  | { kind: "blocked"; reason: string }
  | { kind: "robots"; path: string }
  | { kind: "budget" }
  | { kind: "error"; message: string };

export type PoliteFetcherOptions = {
  client: SafeClient;
  origin: string;
  spacingMs: number;
  budget: number;
  robotsTtlMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const robotsCache = new Map<string, { rules: RobotsRules; at: number }>();

export function clearRobotsCache() {
  robotsCache.clear();
}

export function createPoliteFetcher(options: PoliteFetcherOptions) {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const ttl = options.robotsTtlMs ?? 24 * 3_600_000;
  let used = 0;
  let last = 0;

  async function pace() {
    const wait = last + options.spacingMs - now();
    if (last !== 0 && wait > 0) await sleep(wait);
    last = now();
    used += 1;
  }

  async function rawGet(url: string): Promise<FetchResult> {
    await pace();
    try {
      const response = await options.client.get(url, {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "fr-FR,fr;q=0.9",
      });
      const text = response.text();
      const verdict: BlockVerdict = detectBlock(response.status, text);
      if (verdict.blocked) return { kind: "blocked", reason: verdict.reason };
      if (response.status >= 400) return { kind: "error", message: `HTTP ${response.status}` };
      return { kind: "ok", response, text };
    } catch (error) {
      if (error instanceof NetError)
        return { kind: "error", message: `${error.code} : ${error.message}` };
      return { kind: "error", message: "erreur inconnue" };
    }
  }

  async function robotsFor(): Promise<RobotsRules | FetchResult> {
    const cached = robotsCache.get(options.origin);
    if (cached && now() - cached.at < ttl) return cached.rules;
    if (used >= options.budget) return { kind: "budget" };
    const result = await rawGet(`${options.origin}/robots.txt`);
    if (result.kind === "ok") {
      const rules = parseRobots(result.text);
      robotsCache.set(options.origin, { rules, at: now() });
      return rules;
    }
    if (result.kind === "error" && result.message.startsWith("HTTP 404")) {
      const rules = { rules: [] };
      robotsCache.set(options.origin, { rules, at: now() });
      return rules;
    }
    return result;
  }

  async function get(url: string): Promise<FetchResult> {
    const parsed = new URL(url);
    const robots = await robotsFor();
    if (!("rules" in robots)) return robots;
    if (!isAllowed(robots, parsed.pathname + parsed.search)) {
      return { kind: "robots", path: parsed.pathname };
    }
    if (used >= options.budget) return { kind: "budget" };
    return rawGet(url);
  }

  return { get, requestsUsed: () => used, remaining: () => options.budget - used };
}

export type PoliteFetcher = ReturnType<typeof createPoliteFetcher>;
