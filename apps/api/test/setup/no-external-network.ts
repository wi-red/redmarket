import net from "node:net";
import { afterEach, expect } from "vitest";

const violations: string[] = [];

const isLocal = (host: unknown) =>
  host === undefined ||
  host === "localhost" ||
  host === "127.0.0.1" ||
  host === "::1" ||
  host === "[::1]" ||
  (typeof host === "string" && host.startsWith("127."));

const originalConnect = net.Socket.prototype.connect;

net.Socket.prototype.connect = function guardedConnect(this: net.Socket, ...raw: unknown[]) {
  const args = Array.isArray(raw[0]) ? (raw[0] as unknown[]) : raw;
  const first = args[0];
  const options =
    typeof first === "object" && first !== null
      ? (first as { host?: string; path?: string })
      : undefined;
  const isSocketPath =
    Boolean(options?.path) || (typeof first === "string" && Number.isNaN(Number(first)));
  if (!isSocketPath) {
    const host = options ? options.host : typeof args[1] === "string" ? args[1] : undefined;
    if (!isLocal(host)) {
      violations.push(String(host));
      throw new Error(`connexion réseau externe interdite en test : ${String(host)}`);
    }
  }
  return (originalConnect as (...rest: unknown[]) => net.Socket).apply(this, raw);
} as typeof net.Socket.prototype.connect;

export const drainViolations = () => violations.splice(0);

afterEach(() => {
  const found = drainViolations();
  expect(found, "appel réseau vers un hôte non local").toEqual([]);
});
