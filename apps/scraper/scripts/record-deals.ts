import { writeFile } from "node:fs/promises";
import { createSafeClient } from "@redmarket/net";
import { createPoliteFetcher } from "../src/fetcher.ts";

const url = process.argv[2] ?? "https://www.dealabs.com/rss/tous";
const file = process.argv[3] ?? "dealabs-rss.xml";
const client = createSafeClient({ allowedHosts: ["www.dealabs.com"], maxBytes: 3_000_000 });
const fetcher = createPoliteFetcher({
  client,
  origin: "https://www.dealabs.com",
  spacingMs: 12_000,
  budget: 3,
});
const result = await fetcher.get(url);
console.log(result.kind, "reason" in result ? result.reason : "");
if (result.kind === "ok") {
  await writeFile(new URL(`../test/fixtures/${file}`, import.meta.url), result.text);
  console.log(
    result.response.status,
    result.response.headers.get("content-type"),
    result.text.length,
  );
}
await client.close();
