import * as cheerio from "cheerio";
import { type Condition, conditionFromSchemaOrg } from "./exclusion.ts";
import { readJsonLd } from "./jsonld.ts";
import { availabilityFrom, parsePriceCents } from "./price.ts";
import { type Availability, type Identifiers, validGtin } from "./types.ts";

export type Detail = Identifiers & {
  marketplace?: boolean;
  priceCents?: number;
  availability?: Availability;
  condition?: Condition;
};

const text = (value: unknown): string | undefined => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const name = (value as { name?: unknown }).name;
    return typeof name === "string" && name.trim() ? name.trim() : undefined;
  }
  return undefined;
};

export function parseDetailJsonLd(html: string): Detail {
  const $ = cheerio.load(html);
  const found: Detail = {};
  for (const product of readJsonLd($)) {
    const offers = [product.offers]
      .flat()
      .filter(
        (entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null,
      );
    const first = offers[0];
    if (first && found.priceCents === undefined) {
      const price = first.price ?? first.lowPrice;
      const cents = parsePriceCents(
        typeof price === "number" || typeof price === "string" ? price : null,
      );
      if (cents) {
        found.priceCents = cents;
        found.availability = availabilityFrom(text(first.availability));
      }
    }
    const condition = conditionFromSchemaOrg(
      text(first?.itemCondition) ?? text(product.itemCondition),
    );
    if (condition && !found.condition) found.condition = condition;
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

export function parseDetail(html: string): Detail {
  return { ...parseDetailMeta(html), ...parseDetailJsonLd(html) };
}
