import type * as cheerio from "cheerio";
import { conditionFromSchemaOrg } from "./exclusion.ts";
import { availabilityFrom, parsePriceCents } from "./price.ts";
import type { Candidate } from "./types.ts";

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];

const typeOf = (node: Node): string[] =>
  asArray(node["@type"]).map((type) => String(type).toLowerCase());

function collect(value: unknown, out: Node[], depth = 0): void {
  if (depth > 8) return;
  if (Array.isArray(value)) {
    for (const entry of value) collect(entry, out, depth + 1);
    return;
  }
  if (!isNode(value)) return;
  const types = typeOf(value);
  if (types.includes("product")) out.push(value);
  if (types.includes("itemlist")) collect(value.itemListElement, out, depth + 1);
  if (types.includes("listitem")) collect(value.item, out, depth + 1);
  if (value["@graph"]) collect(value["@graph"], out, depth + 1);
  if (value.mainEntity) collect(value.mainEntity, out, depth + 1);
}

export function readJsonLd($: cheerio.CheerioAPI): Node[] {
  const products: Node[] = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    const raw = $(element).text();
    try {
      collect(JSON.parse(raw), products);
    } catch {}
  });
  return products;
}

function firstString(value: unknown): string | undefined {
  for (const entry of asArray(value)) {
    if (typeof entry === "string" && entry.trim()) return entry.trim();
    if (typeof entry === "number") return String(entry);
    if (isNode(entry) && typeof entry.name === "string") return entry.name;
  }
  return undefined;
}

function offerOf(product: Node): Node | undefined {
  const offers = asArray(product.offers).filter(isNode);
  return offers[0];
}

export function productToCandidate(
  product: Node,
  baseUrl: string,
  skuFromUrl: (url: string) => string | undefined,
): Candidate | null {
  const rawUrl = firstString(product.url) ?? firstString(offerOf(product)?.url);
  if (!rawUrl) return null;
  let url: string;
  try {
    url = new URL(rawUrl, baseUrl).toString();
  } catch {
    return null;
  }
  const offer = offerOf(product);
  const price = offer?.price ?? offer?.lowPrice;
  const gtin = firstString(
    product.gtin13 ?? product.gtin ?? product.gtin12 ?? product.gtin14 ?? product.gtin8,
  );
  return {
    sku: skuFromUrl(url) ?? firstString(product.sku),
    title: firstString(product.name),
    url,
    priceCents: parsePriceCents(
      typeof price === "number" || typeof price === "string" ? price : null,
    ),
    currency: firstString(offer?.priceCurrency) ?? "EUR",
    availability: availabilityFrom(firstString(offer?.availability)),
    condition:
      conditionFromSchemaOrg(
        firstString(offer?.itemCondition) ?? firstString(product.itemCondition),
      ) ?? undefined,
    brand: firstString(product.brand),
    ean: gtin?.replace(/\D/g, ""),
    mpn: firstString(product.mpn),
  };
}

export function candidatesFromJsonLd(
  $: cheerio.CheerioAPI,
  baseUrl: string,
  skuFromUrl: (url: string) => string | undefined,
): Candidate[] {
  return readJsonLd($)
    .map((product) => productToCandidate(product, baseUrl, skuFromUrl))
    .filter((entry): entry is Candidate => entry !== null);
}
