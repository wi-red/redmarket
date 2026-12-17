import * as cheerio from "cheerio";
import { candidatesFromJsonLd } from "../../extract/jsonld.ts";
import type { Candidate } from "../../extract/types.ts";

export function parseLdlcFamilyList(
  html: string,
  baseUrl: string,
  skuFromUrl: (url: string) => string | undefined,
  options: { subtitle: (li: ReturnType<cheerio.CheerioAPI>) => string | undefined },
): Candidate[] {
  const $ = cheerio.load(html);
  const marketplace = new Set<string>();
  const subtitles = new Map<string, string>();
  $("li.pdt-item").each((_, element) => {
    const li = $(element);
    const href = li.find("a[href]").first().attr("href");
    if (!href) return;
    let sku: string | undefined;
    try {
      sku = skuFromUrl(new URL(href, baseUrl).toString());
    } catch {
      return;
    }
    if (!sku) return;
    if (li.find('[data-is-marketplace="1"]').length > 0) marketplace.add(sku);
    const subtitle = options.subtitle(li);
    if (subtitle) subtitles.set(sku, subtitle);
  });
  return candidatesFromJsonLd($, baseUrl, skuFromUrl)
    .filter((candidate) => candidate.sku !== undefined && !marketplace.has(String(candidate.sku)))
    .map((candidate) => ({ ...candidate, subtitle: subtitles.get(String(candidate.sku)) }));
}
