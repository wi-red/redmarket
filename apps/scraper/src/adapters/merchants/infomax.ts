import * as cheerio from "cheerio";
import { parseDetail } from "../../extract/detail.ts";
import { availabilityFrom, parsePriceCents } from "../../extract/price.ts";
import type { Candidate } from "../../extract/types.ts";
import type { MerchantAdapter } from "../types.ts";

const ORIGIN = "https://infomaxparis.com";

const skuFromUrl = (url: string) => /\/(\d+)-[a-z0-9-]+\.html$/i.exec(url)?.[1];

export const infomax: MerchantAdapter = {
  slug: "infomax",
  origin: ORIGIN,
  hosts: ["infomaxparis.com"],
  lists: [
    { category: "gpu", url: `${ORIGIN}/fr/123-carte-graphique-pc-gamer` },
    { category: "cpu", url: `${ORIGIN}/fr/124-processeur-pc-gamer` },
    { category: "ssd", url: `${ORIGIN}/fr/120-ssd-pc-gamer` },
    { category: "motherboard", url: `${ORIGIN}/fr/122-carte-mere-gamer` },
    { category: "ram", url: `${ORIGIN}/fr/30-memoire-ram` },
    { category: "hdd", url: `${ORIGIN}/fr/52-disque-dur-interne` },
    { category: "case", url: `${ORIGIN}/fr/109-boitier-pc-gamer` },
    { category: "cpu-air-cooler", url: `${ORIGIN}/fr/269-ventirad` },
    { category: "aio-cooler", url: `${ORIGIN}/fr/270-watercooling-aio` },
    { category: "case-fan", url: `${ORIGIN}/fr/110-ventilateur-pc-gamer` },
    { category: "monitor", url: `${ORIGIN}/fr/287-ecran-dalle-ips` },
  ],
  skuFromUrl,
  parseList: (html) => {
    const $ = cheerio.load(html);
    const candidates: Candidate[] = [];
    $("article.product-miniature").each((_, element) => {
      const tile = $(element);
      const href = tile.find("a.thumbnail").first().attr("href");
      if (!href) return;
      let url: string;
      try {
        url = new URL(href, ORIGIN).toString();
      } catch {
        return;
      }
      const flags = tile.find(".product-flag").text();
      candidates.push({
        sku: skuFromUrl(url),
        title: tile.find(".product-title h6").first().text(),
        url,
        priceCents: parsePriceCents(tile.find(".price").first().text()),
        currency: "EUR",
        availability: availabilityFrom(tile.find(".min-product--availability").first().text()),
        condition: /reconditionn/i.test(flags)
          ? "refurbished"
          : /occasion/i.test(flags)
            ? "used"
            : undefined,
      });
    });
    return candidates;
  },
  parseDetail,
};
