type Rule = { allow: boolean; pattern: string };

export type RobotsRules = { rules: Rule[]; crawlDelayMs?: number };

const AGENT = "redmarket";

export function parseRobots(text: string): RobotsRules {
  const groups: { agents: string[]; rules: Rule[]; delay?: number }[] = [];
  let current: { agents: string[]; rules: Rule[]; delay?: number } | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds > 0) current.delay = seconds;
    } else if (key === "allow" || key === "disallow") {
      current.rules.push({ allow: key === "allow", pattern: value });
    }
  }
  const specific = groups.filter((group) =>
    group.agents.some((agent) => agent !== "*" && AGENT.includes(agent)),
  );
  const chosen =
    specific.length > 0 ? specific : groups.filter((group) => group.agents.includes("*"));
  const delay = Math.max(0, ...chosen.map((group) => group.delay ?? 0));
  return {
    rules: chosen.flatMap((group) => group.rules),
    ...(delay > 0 ? { crawlDelayMs: Math.min(delay, 120) * 1000 } : {}),
  };
}

function toRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\\\$$/, "$");
  return new RegExp(`^${escaped}`);
}

export function isAllowed(robots: RobotsRules, pathAndQuery: string): boolean {
  let best: { length: number; allow: boolean } | null = null;
  for (const rule of robots.rules) {
    if (rule.pattern === "") continue;
    if (!toRegex(rule.pattern).test(pathAndQuery)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) {
      best = { length, allow: rule.allow };
    }
  }
  return best ? best.allow : true;
}
