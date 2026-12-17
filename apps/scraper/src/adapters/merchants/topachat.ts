import * as cheerio from "cheerio";
import { parseDetail } from "../../extract/detail.ts";
import { availabilityFrom, parsePriceCents } from "../../extract/price.ts";
import type { Candidate } from "../../extract/types.ts";
import type { MerchantAdapter } from "../types.ts";

const ORIGIN = "https://www.topachat.com";
const LIST = `${ORIGIN}/pages/produits_cat_est_micro_puis_rubrique_est_`;

const skuFromUrl = (url: string) => /_ref_est_(in\d{6,12})\.html/.exec(url)?.[1];

const AVAILABILITY_CODES: Record<string, Candidate["availability"]> = {
  available: "in_stock",
  unavailable: "out_of_stock",
  out_of_stock: "out_of_stock",
};

function parseList(html: string): Candidate[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const out: Candidate[] = [];
  $(".product-list__product-wrapper").each((_, element) => {
    const wrapper = $(element);
    const href = wrapper.find("a[href]").first().attr("href");
    if (!href) return;
    const url = new URL(href, ORIGIN).toString();
    const sku = skuFromUrl(url);
    if (!sku || seen.has(sku)) return;
    seen.add(sku);
    const availability = wrapper.find(".product__availability").first();
    const code = availability.attr("data-code") ?? "";
    out.push({
      sku,
      title: wrapper.find(".product__label").first().text(),
      subtitle: wrapper.find(".product__sublabel").first().text() || undefined,
      url,
      priceCents: parsePriceCents(wrapper.find(".product__price").first().text()),
      currency: "EUR",
      availability: AVAILABILITY_CODES[code] ?? availabilityFrom(availability.text()),
    });
  });
  return out;
}

function nextPage(html: string, currentUrl: string): string | null {
  const current = Number(/_puis_page_est_(\d+)\.html/.exec(currentUrl)?.[1] ?? 1);
  const wanted = `_puis_page_est_${current + 1}.html`;
  const $ = cheerio.load(html);
  const href = $("a[href]")
    .map((_, element) => $(element).attr("href") ?? "")
    .get()
    .find((value) => value.endsWith(wanted));
  return href ? new URL(href, ORIGIN).toString() : null;
}

export const topachat: MerchantAdapter = {
  slug: "topachat",
  origin: ORIGIN,
  hosts: ["www.topachat.com"],
  lists: [
    { category: "gpu", url: `${LIST}wgfx_pcie.html` },
    { category: "cpu", url: `${LIST}wpr.html` },
    { category: "ssd", url: `${LIST}w_ssd.html` },
    { category: "motherboard", url: `${LIST}w_cm_am5.html` },
    { category: "motherboard", url: `${LIST}w_cm_1700.html` },
    { category: "motherboard", url: `${LIST}w_cm_1851.html` },
    { category: "motherboard", url: `${LIST}w_cm_am4.html` },
    { category: "ram", url: `${LIST}wme_ddr5.html` },
    { category: "ram", url: `${LIST}wme_ddr4.html` },
    { category: "hdd", url: `${LIST}wdi_sata.html` },
    { category: "psu", url: `${LIST}w_ali.html` },
    { category: "case", url: `${LIST}w_boi_sa.html` },
    { category: "cooler", url: `${LIST}w_ven.html` },
    { category: "thermal-paste", url: `${LIST}w_path.html` },
    {
      category: "monitor",
      url: `${ORIGIN}/pages/produits_cat_est_peripheriques_puis_rubrique_est_w_moni.html`,
    },
  ],
  skuFromUrl,
  parseList,
  parseDetail,
  nextPage,
};
