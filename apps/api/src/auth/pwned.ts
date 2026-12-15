import { createHash } from "node:crypto";

export type PwnedResult = "compromised" | "clean" | "unavailable";

export const PWNED_RANGE_URL = "https://api.pwnedpasswords.com/range/";
export const PWNED_TIMEOUT_MS = 3_000;
export const PWNED_MAX_BYTES = 1_048_576;

export type PwnedFailure = "timeout" | "http_status" | "too_large" | "network";

async function readLimited(response: Response, limit: number): Promise<string | undefined> {
  if (!response.body) {
    return "";
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function checkPassword(
  password: string,
  options: {
    fetchImpl?: typeof fetch;
    baseUrl?: string;
    timeoutMs?: number;
    maxBytes?: number;
    onUnavailable?: (cause: PwnedFailure) => void;
  } = {},
): Promise<PwnedResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const response = await fetchImpl(`${options.baseUrl ?? PWNED_RANGE_URL}${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "redmarket-password-check" },
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? PWNED_TIMEOUT_MS),
    });
    if (!response.ok) {
      options.onUnavailable?.("http_status");
      return "unavailable";
    }
    const text = await readLimited(response, options.maxBytes ?? PWNED_MAX_BYTES);
    if (text === undefined) {
      options.onUnavailable?.("too_large");
      return "unavailable";
    }
    for (const line of text.split(/\r?\n/)) {
      const [candidate, count] = line.split(":");
      if (candidate?.toUpperCase() === suffix && Number(count) > 0) {
        return "compromised";
      }
    }
    return "clean";
  } catch (error) {
    const name = (error as Error | undefined)?.name;
    options.onUnavailable?.(
      name === "TimeoutError" || name === "AbortError" ? "timeout" : "network",
    );
    return "unavailable";
  }
}
