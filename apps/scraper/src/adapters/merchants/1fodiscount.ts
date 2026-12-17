import * as cheerio from "cheerio";
import { parseDetail } from "../../extract/detail.ts";
import { availabilityFrom, parsePriceCents } from "../../extract/price.ts";
import type { Candidate, CategorySlug } from "../../extract/types.ts";
import { classifyTitle } from "../../normalize/specs.ts";
import type { MerchantAdapter } from "../types.ts";

const ORIGIN = "https://www.1fodiscount.com";

const skuFromUrl = (url: string) => /\/p(\d+)-[a-z0-9-]+\/?$/i.exec(url)?.[1];

const lists: { category: CategorySlug; url: string }[] = [
  { category: "gpu", url: `${ORIGIN}/f7-carte-graphique/` },
  { category: "cpu", url: `${ORIGIN}/f1-processeur/` },
  { category: "ssd", url: `${ORIGIN}/f6-stockage/s633-disque-ssd-m2-nvme-pcie/` },
];

export const fodiscount: MerchantAdapter = {
  slug: "1fodiscount",
  origin: ORIGIN,
  hosts: ["www.1fodiscount.com"],
  lists,
  skuFromUrl,
  parseList: (html) => {
    const $ = cheerio.load(html);
    const candidates: Candidate[] = [];
    $("div.productTile").each((_, element) => {
      const tile = $(element);
      const href = tile.find("a.title").first().attr("href");
      if (!href) return;
      const url = new URL(href, ORIGIN).toString();
      const title = tile.find("a.title h3").first().text().replace(/\s+/g, " ").trim();
      if (!classifyTitle(title)) return;
      const priceCents = parsePriceCents(
        tile.find(".product-tile_buybox_offers_offer_price").first().text().replace(/\s+/g, ""),
      );
      if (!priceCents) return;
      candidates.push({
        sku: skuFromUrl(url),
        title,
        url,
        priceCents,
        currency: "EUR",
        availability: availabilityFrom(tile.find(".product-tile_stock_state").first().text()),
      });
    });
    return candidates;
  },
  parseDetail,
};
