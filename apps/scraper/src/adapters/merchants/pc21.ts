import * as cheerio from "cheerio";
import { type Detail, parseDetail } from "../../extract/detail.ts";
import { conditionFromSchemaOrg } from "../../extract/exclusion.ts";
import { availabilityFrom, parsePriceCents } from "../../extract/price.ts";
import { type Candidate, validGtin } from "../../extract/types.ts";
import { titleFitsCategory } from "../../normalize/specs.ts";
import type { MerchantAdapter } from "../types.ts";

const ORIGIN = "https://www.pc21.fr";

const skuFromUrl = (url: string) => /-i(\d+)\.html$/i.exec(url)?.[1];

const PRICE_TTC = /([\d\s]+,\d{2})\s*€\s*TTC/;

function variantSuffix(url: string): string {
  if (/version-tray|oem/i.test(url)) return " Tray";
  if (/version-boite|-box-|boxed/i.test(url)) return " Box";
  return "";
}

function parsePc21Detail(html: string): Detail {
  const $ = cheerio.load(html);
  const detail: Detail = { ...parseDetail(html) };
  const gtin = $('[itemprop="gtin13"]').first().text().replace(/\D/g, "");
  if (gtin && validGtin(gtin)) detail.ean = gtin;
  const mpn = $('[itemprop="mpn"]').first().text().split(":").pop()?.replace(/\s+/g, " ").trim();
  if (mpn) detail.mpn = mpn;
  const brand = $('[itemprop="brand"] meta[itemprop="name"]').first().attr("content")?.trim();
  if (brand) detail.brand = brand;
  const price = parsePriceCents($('[itemprop="offers"] meta[itemprop="price"]').attr("content"));
  if (price) detail.priceCents = price;
  const availability = $('[itemprop="offers"] link[itemprop="availability"]').attr("href");
  if (availability) detail.availability = availabilityFrom(availability);
  const condition = conditionFromSchemaOrg(
    $('[itemprop="offers"] link[itemprop="itemCondition"]').attr("href"),
  );
  if (condition) detail.condition = condition;
  return detail;
}

export const pc21: MerchantAdapter = {
  slug: "pc21",
  origin: ORIGIN,
  hosts: ["www.pc21.fr"],
  lists: [
    { category: "gpu", url: `${ORIGIN}/nouveautes/composant-pc/cartes-graphiques-videos/g113/` },
    { category: "cpu", url: `${ORIGIN}/composant-pc/processeurs/g40/` },
    { category: "ssd", url: `${ORIGIN}/nouveautes/composant-pc/disque-ssd-interne/g525/` },
    { category: "psu", url: `${ORIGIN}/composant-pc/alimentation-interne/g37/` },
  ],
  skuFromUrl,
  parseList: (html, category) => {
    const $ = cheerio.load(html);
    const candidates: Candidate[] = [];
    $("tr").each((_, element) => {
      const row = $(element);
      if (row.find("tr").length > 0) return;
      const link = row.find("h2.titre_produit_h a.lien_produit_recherche").first();
      const href = link.attr("href");
      if (!href) return;
      const url = new URL(href, ORIGIN).toString();
      const title = `${link.text().replace(/\s+/g, " ").trim()}${variantSuffix(url)}`;
      if (!titleFitsCategory(title, category)) return;
      const price = PRICE_TTC.exec(row.text().replace(/\s+/g, " "));
      const priceCents = parsePriceCents(price?.[1]);
      if (!priceCents) return;
      candidates.push({
        sku: skuFromUrl(url),
        title,
        url,
        priceCents,
        currency: "EUR",
        availability: availabilityFrom(
          row.find("td").last().prev().text().replace(/\s+/g, " ").trim(),
        ),
      });
    });
    return candidates;
  },
  parseDetail: parsePc21Detail,
};
