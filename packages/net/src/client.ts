import dns from "node:dns";
import { isIP } from "node:net";
import { Agent, type Dispatcher, fetch } from "undici";
import { NetError } from "./errors.ts";
import { isBlockedAddress } from "./ip.ts";

export const USER_AGENT = "RedMarket/0.1 (+https://github.com/wi-red/redmarket)";

export type SafeClientOptions = {
  allowedHosts: readonly string[];
  maxBytes: number;
  maxRedirects?: number;
  connectTimeoutMs?: number;
  headersTimeoutMs?: number;
  totalTimeoutMs?: number;
  userAgent?: string;
  dispatcher?: Dispatcher;
};

export type SafeResponse = {
  status: number;
  url: string;
  headers: Headers;
  body: Uint8Array;
  text: () => string;
};

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number,
) => void;

export function guardedLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: LookupCallback,
): void {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) {
      callback(error, "");
      return;
    }
    const list = addresses as dns.LookupAddress[];
    if (list.length === 0 || list.some((entry) => isBlockedAddress(entry.address))) {
      const refused = Object.assign(new Error("adresse refusée"), { code: "EBLOCKEDIP" });
      callback(refused as NodeJS.ErrnoException, "");
      return;
    }
    if (options.all) {
      callback(null, list);
      return;
    }
    const first = list[0] as dns.LookupAddress;
    callback(null, first.address, first.family);
  });
}

function hostAllowed(host: string, allowed: readonly string[]): boolean {
  return allowed.some((entry) => {
    const pattern = entry.toLowerCase();
    if (pattern.startsWith("*.")) {
      return host.endsWith(pattern.slice(1)) && host.length > pattern.length - 1;
    }
    return host === pattern;
  });
}

export function checkUrl(raw: string, allowed: readonly string[]): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new NetError("bad_url", "URL invalide");
  }
  if (url.protocol !== "https:") throw new NetError("bad_url", "https exigé");
  if (url.port !== "" && url.port !== "443") throw new NetError("bad_url", "port 443 exigé");
  if (url.username !== "" || url.password !== "") {
    throw new NetError("bad_url", "identifiants refusés");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0) {
    throw new NetError("blocked_host", "IP littérale refusée");
  }
  if (!hostAllowed(host, allowed)) {
    throw new NetError("blocked_host", `hôte hors allowlist : ${host}`);
  }
  return url;
}

async function readLimited(body: ReadableStream<Uint8Array> | null, maxBytes: number) {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new NetError("too_large", "taille maximale dépassée");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function decoderFor(contentType: string | null) {
  const label = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label);
  } catch {
    return new TextDecoder("utf-8");
  }
}

function classify(error: unknown): NetError {
  if (error instanceof NetError) return error;
  const chain: unknown[] = [];
  for (
    let current: unknown = error;
    current && chain.length < 5;
    current = (current as { cause?: unknown }).cause
  ) {
    chain.push(current);
  }
  const codes = chain.map((entry) => String((entry as { code?: string }).code ?? ""));
  const names = chain.map((entry) => String((entry as { name?: string }).name ?? ""));
  if (codes.includes("EBLOCKEDIP")) return new NetError("blocked_ip", "adresse IP refusée");
  if (
    names.includes("TimeoutError") ||
    names.includes("AbortError") ||
    codes.some((code) => code.includes("TIMEOUT"))
  ) {
    return new NetError("timeout", "délai dépassé");
  }
  return new NetError("network", "erreur réseau");
}

export function createSafeClient(options: SafeClientOptions) {
  const maxRedirects = options.maxRedirects ?? 3;
  const dispatcher =
    options.dispatcher ??
    new Agent({
      connect: { lookup: guardedLookup as never, timeout: options.connectTimeoutMs ?? 10_000 },
      headersTimeout: options.headersTimeoutMs ?? 20_000,
      bodyTimeout: options.headersTimeoutMs ?? 20_000,
    });

  async function get(
    rawUrl: string,
    extraHeaders: Record<string, string> = {},
  ): Promise<SafeResponse> {
    let current = checkUrl(rawUrl, options.allowedHosts);
    const signal = AbortSignal.timeout(options.totalTimeoutMs ?? 45_000);
    try {
      for (let hop = 0; ; hop++) {
        const response = await fetch(current, {
          method: "GET",
          redirect: "manual",
          dispatcher,
          signal,
          headers: { "user-agent": options.userAgent ?? USER_AGENT, ...extraHeaders },
        });
        if (REDIRECTS.has(response.status)) {
          await response.body?.cancel().catch(() => undefined);
          const location = response.headers.get("location");
          if (!location) throw new NetError("bad_redirect", "redirection sans destination");
          if (hop >= maxRedirects) throw new NetError("too_many_redirects", "trop de redirections");
          let next: string;
          try {
            next = new URL(location, current).toString();
          } catch {
            throw new NetError("bad_redirect", "destination invalide");
          }
          current = checkUrl(next, options.allowedHosts);
          continue;
        }
        const body = await readLimited(response.body, options.maxBytes);
        const decoder = decoderFor(response.headers.get("content-type"));
        return {
          status: response.status,
          url: current.toString(),
          headers: response.headers as unknown as Headers,
          body,
          text: () => decoder.decode(body),
        };
      }
    } catch (error) {
      throw classify(error);
    }
  }

  return { get, close: () => dispatcher.close() };
}

export type SafeClient = ReturnType<typeof createSafeClient>;
