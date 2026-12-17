import { NetError, type SafeClient, type SafeResponse } from "@redmarket/net";
import { type BlockVerdict, detectBlock } from "./block.ts";
import type { Pacer } from "./pacer.ts";
import { isAllowed, parseRobots, type RobotsRules } from "./robots.ts";

export type FetchResult =
  | { kind: "ok"; response: SafeResponse; text: string }
  | { kind: "blocked"; reason: string }
  | { kind: "robots"; path: string }
  | { kind: "error"; message: string; status?: number };

export type PoliteFetcherOptions = {
  client: SafeClient;
  origin: string;
  pacer: Pacer;
  robotsTtlMs?: number;
  now?: () => number;
};

const robotsCache = new Map<string, { rules: RobotsRules; at: number }>();

export function clearRobotsCache() {
  robotsCache.clear();
}

export function createPoliteFetcher(options: PoliteFetcherOptions) {
  const now = options.now ?? Date.now;
  const ttl = options.robotsTtlMs ?? 24 * 3_600_000;
  let crawlDelayMs = 0;

  async function rawGet(url: string): Promise<FetchResult> {
    await options.pacer.wait(crawlDelayMs);
    try {
      const response = await options.client.get(url, {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "fr-FR,fr;q=0.9",
      });
      const text = response.text();
      const verdict: BlockVerdict = detectBlock(response.status, text);
      if (verdict.blocked) return { kind: "blocked", reason: verdict.reason };
      if (response.status >= 400) {
        return { kind: "error", message: `HTTP ${response.status}`, status: response.status };
      }
      return { kind: "ok", response, text };
    } catch (error) {
      if (error instanceof NetError) {
        return { kind: "error", message: `${error.code} : ${error.message}` };
      }
      return { kind: "error", message: "erreur inconnue" };
    }
  }

  async function robotsFor(): Promise<RobotsRules | FetchResult> {
    const cached = robotsCache.get(options.origin);
    if (cached && now() - cached.at < ttl) {
      crawlDelayMs = cached.rules.crawlDelayMs ?? 0;
      return cached.rules;
    }
    const result = await rawGet(`${options.origin}/robots.txt`);
    if (result.kind === "ok") {
      const rules = parseRobots(result.text);
      robotsCache.set(options.origin, { rules, at: now() });
      crawlDelayMs = rules.crawlDelayMs ?? 0;
      return rules;
    }
    if (result.kind === "error" && result.status === 404) {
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
    return rawGet(url);
  }

  return { get };
}

export type PoliteFetcher = ReturnType<typeof createPoliteFetcher>;
