import * as cheerio from "cheerio";
import { parseDetail } from "../../extract/detail.ts";
import { candidatesFromJsonLd } from "../../extract/jsonld.ts";
import type { Candidate } from "../../extract/types.ts";
import type { MerchantAdapter } from "../types.ts";

const ORIGIN = "https://www.cdiscount.com";

const skuFromUrl = (url: string) => /\/f-\d+-([a-z0-9]+)\.html/i.exec(url)?.[1];

const SELLER_ID = /tc_vars\["pr_sellerId"\]="(\d+)"/;

function tileConditions($: cheerio.CheerioAPI): Map<string, "refurbished" | "used"> {
  const conditions = new Map<string, "refurbished" | "used">();
  $('article[data-e2e="offer-item"]').each((_, element) => {
    const tile = $(element);
    const sku = tile.find("[data-product-id]").first().attr("data-product-id");
    if (!sku) return;
    const text = tile.text();
    if (/reconditionn/i.test(text)) conditions.set(sku, "refurbished");
    else if (/occasion/i.test(text)) conditions.set(sku, "used");
  });
  return conditions;
}

export const cdiscount: MerchantAdapter = {
  slug: "cdiscount",
  origin: ORIGIN,
  hosts: ["www.cdiscount.com"],
  requiresDetail: true,
  lists: [
    { category: "gpu", url: `${ORIGIN}/informatique/cartes-graphiques/l-10767.html` },
    { category: "cpu", url: `${ORIGIN}/informatique/processeurs/l-10764.html` },
    { category: "ssd", url: `${ORIGIN}/informatique/ssd/l-10703.html` },
    {
      category: "motherboard",
      url: `${ORIGIN}/informatique/gaming/composants/cartes-meres/l-107140201.html`,
    },
    { category: "ram", url: `${ORIGIN}/informatique/memoire-ram/l-10716.html` },
    {
      category: "psu",
      url: `${ORIGIN}/informatique/gaming/composants/alimentations/l-107140206.html`,
    },
    {
      category: "case-fan",
      url: `${ORIGIN}/informatique/ventilation-refroidissement/ventilateurs-boitiers/l-1078902.html`,
    },
  ],
  skuFromUrl,
  parseList: (html) => {
    const $ = cheerio.load(html);
    const conditions = tileConditions($);
    return candidatesFromJsonLd($, ORIGIN, skuFromUrl).map(
      (candidate): Candidate => ({
        ...candidate,
        condition: conditions.get(String(candidate.sku)) ?? candidate.condition,
      }),
    );
  },
  parseDetail: (html) => {
    const seller = SELLER_ID.exec(html)?.[1];
    return {
      ...parseDetail(html),
      ...(seller === undefined ? {} : { marketplace: seller !== "0" }),
    };
  },
};
