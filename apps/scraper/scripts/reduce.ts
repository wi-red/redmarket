import { readFile, writeFile } from "node:fs/promises";
import * as cheerio from "cheerio";

const [input, output, tileSelector, ...extra] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage : reduce <entrée> <sortie> [sélecteur de tuile] [--keep=<regex>]...");
  process.exit(2);
}
const raw = [tileSelector ?? "", ...extra].includes("--raw");
const maxArg = [tileSelector ?? "", ...extra].find((arg) => arg.startsWith("--max="));
const max = maxArg ? Number(maxArg.slice(6)) : Number.POSITIVE_INFINITY;
const keep = [tileSelector ?? "", ...extra]
  .filter((arg) => arg.startsWith("--keep="))
  .map((arg) => new RegExp(arg.slice(7), "g"));
const KEEP_ATTRS = new Set([
  "class",
  "rel",
  "aria-label",
  "title",
  "data-page",
  "data-is-marketplace",
  "href",
  "data-e2e",
  "data-product-id",
  "data-sku",
  "data-id",
  "itemprop",
  "content",
]);

const $ = cheerio.load(await readFile(new URL(input, `file://${process.cwd()}/`), "utf8"));
const parts: string[] = [];

$('script[type="application/ld+json"]').each((_, element) => {
  const text = $(element).text();
  if (!/"@type"\s*:\s*"(?:product|itemlist)"/i.test(text)) return;
  try {
    const stripped = JSON.stringify(JSON.parse(text), (key, value) =>
      ["image", "description", "review", "aggregateRating", "hasPart", "shippingDetails"].includes(
        key,
      )
        ? undefined
        : value,
    );
    parts.push(
      `<script type="application/ld+json">${stripped.replaceAll("<", "\\u003c")}</script>`,
    );
  } catch {}
});

const CLEAN =
  "svg, img, picture, script, style, noscript, source, button, .tvproduct-hover-btn, .grid-2, .productTileFeatureContainer, .productTileFacetContainer, .action-cta";

function collect(selector: string, clean: boolean, limit: number) {
  let count = 0;
  $(selector).each((_, element) => {
    if (count >= limit) return;
    count += 1;
    const tile = $(element).clone();
    tile.find(CLEAN).remove();
    if (clean) {
      tile.find("*").each((__, node) => {
        for (const name of Object.keys(node.attribs ?? {})) {
          if (!raw && !KEEP_ATTRS.has(name)) delete node.attribs[name];
        }
        const href = node.attribs?.href;
        if (href && !raw) node.attribs.href = href.split("?")[0] as string;
      });
    }
    const html = $.html(tile).replace(/\s+/g, " ");
    parts.push(tile.is("tr") ? `<table><tbody>${html}</tbody></table>` : html);
  });
}

if (tileSelector && !tileSelector.startsWith("--")) {
  const [tiles, extras] = tileSelector.split("|||");
  if (tiles?.trim()) collect(tiles.trim(), true, max);
  if (extras?.trim()) collect(extras.trim(), false, Number.POSITIVE_INFINITY);
}

if (keep.length > 0) {
  const source = $.html();
  const found: string[] = [];
  for (const pattern of keep)
    for (const match of source.matchAll(pattern)) found.push(match[0].replaceAll("<", "&lt;"));
  parts.push(`<script type="text/plain" data-kept="1">${found.join("\n")}</script>`);
}

await writeFile(
  new URL(output, `file://${process.cwd()}/`),
  `<!doctype html><html><body>${parts.join("\n")}</body></html>\n`,
);
console.log(output, parts.join("").length);
