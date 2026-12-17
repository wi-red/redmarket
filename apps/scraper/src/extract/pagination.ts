import * as cheerio from "cheerio";

export const MAX_PAGES_PER_LIST = 50;

const NEXT_LABEL = /suivant|next/i;
const NOT_A_PAGE = /diapositive|slide|carrousel|carousel|produit/i;

function resolve(href: string | undefined, current: string): string | null {
  if (!href || href.startsWith("#") || href.startsWith("javascript:")) return null;
  try {
    const url = new URL(href, current);
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function findNextPage(html: string, current: string): string | null {
  const $ = cheerio.load(html);
  const attempts: (string | undefined)[] = [
    $('link[rel~="next"]').first().attr("href"),
    $('a[rel~="next"]').first().attr("href"),
    $("li.next a[href]").first().attr("href"),
  ];
  $("a[href]").each((_, element) => {
    const anchor = $(element);
    const label = `${anchor.attr("aria-label") ?? ""} ${anchor.attr("title") ?? ""}`;
    if (NEXT_LABEL.test(label) && !NOT_A_PAGE.test(label)) attempts.push(anchor.attr("href"));
  });
  attempts.push($("li.active + li a[href]").first().attr("href"));
  for (const href of attempts) {
    const next = resolve(href, current);
    if (next && next !== current) return next;
  }
  return null;
}
