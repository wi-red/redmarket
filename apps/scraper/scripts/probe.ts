import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createSafeClient } from "@redmarket/net";
import { createPoliteFetcher } from "../src/fetcher.ts";
import { createMemoryPacer } from "../src/pacer.ts";

const [slug, origin, ...pairs] = process.argv.slice(2);
if (!slug || !origin || pairs.length === 0 || pairs.length > 8) {
  console.error("usage : probe <slug> <origin> <fichier>=<url> ... (8 pages au plus)");
  process.exit(2);
}
const raw = new URL("../.probe/", import.meta.url);
await mkdir(raw, { recursive: true });
const robotsFile = new URL(`${slug}-robots.txt`, raw);

const host = new URL(origin).hostname;
const real = createSafeClient({ allowedHosts: [host], maxBytes: 8_000_000 });
let requests = 0;
const saved = await readFile(robotsFile, "utf8").catch(() => null);

const client = {
  get: async (url: string, headers?: Record<string, string>) => {
    if (url.endsWith("/robots.txt") && saved !== null) {
      return {
        status: 200,
        url,
        headers: new Headers(),
        body: new TextEncoder().encode(saved),
        text: () => saved,
      };
    }
    requests += 1;
    const response = await real.get(url, headers);
    if (url.endsWith("/robots.txt") && response.status === 200) {
      await writeFile(robotsFile, response.text());
    }
    return response;
  },
  close: () => real.close(),
};

const fetcher = createPoliteFetcher({
  client: client as never,
  origin,
  pacer: createMemoryPacer({ minMs: 12_000, maxMs: 14_000 }),
});

for (const pair of pairs) {
  const split = pair.indexOf("=");
  const file = pair.slice(0, split);
  const url = pair.slice(split + 1);
  if (!file || !url) continue;
  const result = await fetcher.get(url);
  if (result.kind !== "ok") {
    console.log(
      slug,
      file,
      result.kind,
      "reason" in result ? result.reason : "",
      "message" in result ? result.message : "",
      "path" in result ? result.path : "",
    );
    if (result.kind === "blocked") break;
    continue;
  }
  await writeFile(new URL(file, raw), result.text);
  console.log(slug, file, result.response.status, result.text.length);
}
console.log(slug, "requêtes réelles de ce passage :", requests);
await client.close();
