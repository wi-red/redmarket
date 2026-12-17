import { parseDetail } from "../../extract/detail.ts";
import type { MerchantAdapter } from "../types.ts";
import { parseLdlcFamilyList } from "./ldlc-family.ts";

const ORIGIN = "https://www.rueducommerce.fr";

const skuFromUrl = (url: string) => /\/p\/(r\d{8,14})\.html/.exec(url)?.[1];

export const rueducommerce: MerchantAdapter = {
  slug: "rueducommerce",
  origin: ORIGIN,
  paginated: false,
  hosts: ["www.rueducommerce.fr"],
  lists: [
    { category: "gpu", url: `${ORIGIN}/r/70156/carte-graphique/` },
    { category: "cpu", url: `${ORIGIN}/r/70155/processeur/` },
    { category: "ssd", url: `${ORIGIN}/rayon/composants-16/ssd-interne-1989` },
    { category: "motherboard", url: `${ORIGIN}/r/70157/carte-mere/` },
    { category: "ram", url: `${ORIGIN}/r/70161/ram-pc/` },
    { category: "psu", url: `${ORIGIN}/r/70162/alimentation-pc/` },
    { category: "case", url: `${ORIGIN}/r/70160/boitier-pc/` },
    { category: "cooler", url: `${ORIGIN}/r/70170/refroidissement/` },
    { category: "aio-cooler", url: `${ORIGIN}/r/70171/watercooling/` },
  ],
  skuFromUrl,
  parseList: (html) =>
    parseLdlcFamilyList(html, ORIGIN, skuFromUrl, {
      subtitle: (li) =>
        li
          .find("a.listing-product__desc")
          .first()
          .text()
          .replace(/^\s*-\s*/, ""),
    }),
  parseDetail,
};
