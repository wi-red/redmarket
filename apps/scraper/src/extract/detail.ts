import * as cheerio from "cheerio";
import { readJsonLd } from "./jsonld.ts";
import { type Identifiers, validGtin } from "./types.ts";

const text = (value: unknown): string | undefined => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const name = (value as { name?: unknown }).name;
    return typeof name === "string" && name.trim() ? name.trim() : undefined;
  }
  return undefined;
};

export function parseDetailJsonLd(html: string): Identifiers {
  const $ = cheerio.load(html);
  const found: Identifiers = {};
  for (const product of readJsonLd($)) {
    const gtin = text(
      product.gtin13 ?? product.gtin ?? product.gtin14 ?? product.gtin12 ?? product.gtin8,
    )?.replace(/\D/g, "");
    if (gtin && validGtin(gtin) && !found.ean) found.ean = gtin;
    const mpn = text(product.mpn);
    if (mpn && !found.mpn) found.mpn = mpn;
    const brand = text(product.brand);
    if (brand && !found.brand) found.brand = brand;
  }
  return found;
}

export function parseDetailMeta(html: string): Identifiers {
  const $ = cheerio.load(html);
  const found: Identifiers = {};
  const gtin = (
    $('[itemprop^="gtin"]').first().attr("content") ?? $('[itemprop^="gtin"]').first().text()
  ).replace(/\D/g, "");
  if (gtin && validGtin(gtin)) found.ean = gtin;
  const mpn = (
    $('[itemprop="mpn"]').first().attr("content") ?? $('[itemprop="mpn"]').first().text()
  ).trim();
  if (mpn) found.mpn = mpn;
  return found;
}

export function parseDetail(html: string): Identifiers {
  return { ...parseDetailMeta(html), ...parseDetailJsonLd(html) };
}
