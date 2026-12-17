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
  specsText?: string;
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

const SPEC_ROWS = "tr, .ps-preview-spec__row, .product-sheet_feature-bloc_feature";

export function parseSpecsText(html: string): string | undefined {
  const $ = cheerio.load(html);
  const rows: string[] = [];
  $(SPEC_ROWS).each((_, element) => {
    if (rows.length >= 120) return;
    const row = $(element);
    if (row.find("tr").length > 0) return;
    const cells = row.is("tr") ? row.children("th, td").toArray() : [];
    const raw = cells.length > 0 ? cells.map((cell) => $(cell).text()).join(" ") : row.text();
    const value = raw.replace(/\s+/g, " ").trim();
    if (value.length >= 3 && value.length <= 200) rows.push(value);
  });
  const joined = rows.join(" ; ").slice(0, 8000);
  return joined || undefined;
}

export function parseDetail(html: string): Detail {
  const specsText = parseSpecsText(html);
  return {
    ...parseDetailMeta(html),
    ...parseDetailJsonLd(html),
    ...(specsText ? { specsText } : {}),
  };
}
