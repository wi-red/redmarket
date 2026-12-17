import { describe, expect, it } from "vitest";
import { fodiscount } from "../src/adapters/merchants/1fodiscount.ts";
import { alternate } from "../src/adapters/merchants/alternate.ts";
import { cdiscount } from "../src/adapters/merchants/cdiscount.ts";
import { infomax } from "../src/adapters/merchants/infomax.ts";
import { ldlc } from "../src/adapters/merchants/ldlc.ts";
import { pc21 } from "../src/adapters/merchants/pc21.ts";
import { rueducommerce } from "../src/adapters/merchants/rueducommerce.ts";
import { topachat } from "../src/adapters/merchants/topachat.ts";
import type { MerchantAdapter } from "../src/adapters/types.ts";
import { findNextPage } from "../src/extract/pagination.ts";
import { fixture } from "./helpers.ts";

const next = (adapter: MerchantAdapter, html: string, url: string) =>
  adapter.nextPage ? adapter.nextPage(html, url) : findNextPage(html, url);

const cases: [MerchantAdapter, string, string, string][] = [
  [
    topachat,
    "topachat-gpu",
    "https://www.topachat.com/pages/produits_cat_est_micro_puis_rubrique_est_wgfx_pcie_puis_page_est_2.html",
    "https://www.topachat.com/pages/produits_cat_est_micro_puis_rubrique_est_wgfx_pcie_puis_page_est_3.html",
  ],
  [
    alternate,
    "alternate-gpu",
    "https://www.alternate.fr/Cartes-graphiques?page=2",
    "https://www.alternate.fr/Cartes-graphiques?page=3",
  ],
  [
    cdiscount,
    "cdiscount-gpu",
    "https://www.cdiscount.com/informatique/cartes-graphiques/l-10767-2.html",
    "https://www.cdiscount.com/informatique/cartes-graphiques/l-10767-3.html",
  ],
  [
    infomax,
    "infomax-gpu",
    "https://infomaxparis.com/fr/123-carte-graphique-pc-gamer?page=2",
    "https://infomaxparis.com/fr/123-carte-graphique-pc-gamer?page=3",
  ],
  [
    fodiscount,
    "1fodiscount-gpu",
    "https://www.1fodiscount.com/f7-carte-graphique/?o=2pe48",
    "https://www.1fodiscount.com/f7-carte-graphique/?o=3pe48",
  ],
  [
    pc21,
    "pc21-gpu",
    "https://www.pc21.fr/nouveautes/composant-pc/cartes-graphiques-videos/g113p2/",
    "https://www.pc21.fr/nouveautes/composant-pc/cartes-graphiques-videos/g113p3/",
  ],
];

describe("pagination des listes sur les pages 2 enregistrées", () => {
  it.each(cases)("%s : page 2 lue, page 3 trouvée", (adapter, name, current, expected) => {
    const page1 = adapter.parseList(fixture(`${name}.html`));
    const html = fixture(`${name}-page2.html`);
    const page2 = adapter.parseList(html);
    expect(page2.length).toBeGreaterThan(4);
    const known = new Set(page1.map((candidate) => candidate.sku));
    expect(page2.some((candidate) => !known.has(candidate.sku))).toBe(true);
    expect(next(adapter, html, current)).toBe(expected);
    expect(adapter.hosts).toContain(new URL(expected).hostname);
  });

  it.each(cases)("%s : pas de lien suivant sur la page 1 enregistrée", (adapter, name) => {
    expect(next(adapter, fixture(`${name}.html`), adapter.lists[0]?.url ?? "")).toBeNull();
  });
});

describe("sites dont les pages suivantes n'ont pas de prix sans JavaScript", () => {
  it("LDLC et Rue du Commerce ne suivent pas la pagination", () => {
    expect(ldlc.paginated).toBe(false);
    expect(rueducommerce.paginated).toBe(false);
    for (const adapter of [alternate, cdiscount, fodiscount, infomax, pc21, topachat]) {
      expect(adapter.paginated).not.toBe(false);
    }
  });
});

describe("findNextPage", () => {
  const url = "https://www.example.test/liste";

  it("lit rel=next, li.next, libellé suivant et page active", () => {
    expect(findNextPage('<link rel="next" href="/liste?p=2">', url)).toBe(
      "https://www.example.test/liste?p=2",
    );
    expect(findNextPage('<a rel="next" href="/liste?p=2">2</a>', url)).toBe(
      "https://www.example.test/liste?p=2",
    );
    expect(findNextPage('<ul><li class="next"><a href="/liste/p2">&gt;</a></li></ul>', url)).toBe(
      "https://www.example.test/liste/p2",
    );
    expect(findNextPage('<a aria-label="Page suivante" href="/liste/p2">&gt;</a>', url)).toBe(
      "https://www.example.test/liste/p2",
    );
    expect(
      findNextPage('<ul><li class="active">1</li><li><a href="/liste/p2">2</a></li></ul>', url),
    ).toBe("https://www.example.test/liste/p2");
  });

  it("ignore les carrousels, les ancres et la page courante", () => {
    expect(findNextPage('<a aria-label="Diapositive suivante" href="/x">&gt;</a>', url)).toBeNull();
    expect(findNextPage('<a rel="next" href="#">&gt;</a>', url)).toBeNull();
    expect(findNextPage(`<a rel="next" href="${url}">&gt;</a>`, url)).toBeNull();
    expect(findNextPage("<p>rien</p>", url)).toBeNull();
  });
});
