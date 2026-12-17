import * as cheerio from "cheerio";
import { parseDetail } from "../../extract/detail.ts";
import { availabilityFrom, parsePriceCents } from "../../extract/price.ts";
import type { Candidate } from "../../extract/types.ts";
import type { MerchantAdapter } from "../types.ts";

const ORIGIN = "https://www.alternate.fr";

const skuFromUrl = (url: string) => /\/html\/product\/(\d{5,12})(?:$|[?#])/.exec(url)?.[1];

function parseList(html: string): Candidate[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  $("a.productBox").each((_, element) => {
    const box = $(element);
    const href = box.attr("href");
    if (!href) return;
    const url = new URL(href, ORIGIN).toString();
    const sku = skuFromUrl(url);
    if (!sku || seen.has(sku)) return;
    seen.add(sku);
    const name = box.find(".product-name").first();
    const brand = name.find("span").first().text().trim();
    const bullets = box
      .find(".product-bullet-list li")
      .map((_, li) => $(li).text().trim())
      .get()
      .join(" ; ");
    const sub = box.find(".product-name-sub").first().text().trim();
    out.push({
      sku,
      title: name.text().replace(/\s+/g, " "),
      subtitle: [sub, bullets].filter(Boolean).join(" ; ") || undefined,
      brand: brand || undefined,
      url,
      priceCents: parsePriceCents(box.find("span.price").first().text()),
      currency: "EUR",
      availability: availabilityFrom(box.find(".delivery-info").first().text()),
    });
  });
  return out;
}

export const alternate: MerchantAdapter = {
  slug: "alternate",
  origin: ORIGIN,
  hosts: ["www.alternate.fr"],
  lists: [
    { category: "gpu", url: `${ORIGIN}/Cartes-graphiques` },
    { category: "cpu", url: `${ORIGIN}/Processeurs` },
    { category: "ssd", url: `${ORIGIN}/SSD` },
    { category: "motherboard", url: `${ORIGIN}/Cartes-mères` },
    { category: "ram", url: `${ORIGIN}/Mémoire-vive` },
    { category: "hdd", url: `${ORIGIN}/Disques-durs` },
    { category: "psu", url: `${ORIGIN}/Alimentations` },
    { category: "case", url: `${ORIGIN}/Boîtiers-PC` },
    { category: "cooler", url: `${ORIGIN}/Refroidisseurs-CPU` },
    { category: "aio-cooler", url: `${ORIGIN}/Watercooling` },
    { category: "case-fan", url: `${ORIGIN}/Ventilateurs-de-boîtier` },
  ],
  skuFromUrl,
  parseList,
  parseDetail,
};
