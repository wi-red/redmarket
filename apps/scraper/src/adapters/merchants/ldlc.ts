import { parseDetail } from "../../extract/detail.ts";
import type { MerchantAdapter } from "../types.ts";
import { parseLdlcFamilyList } from "./ldlc-family.ts";

const ORIGIN = "https://www.ldlc.com";

const skuFromUrl = (url: string) => /\/fiche\/(PB\d{6,12})\.html/.exec(url)?.[1];

export const ldlc: MerchantAdapter = {
  slug: "ldlc",
  origin: ORIGIN,
  paginated: false,
  hosts: ["www.ldlc.com"],
  lists: [
    {
      category: "gpu",
      url: `${ORIGIN}/informatique/pieces-informatique/carte-graphique-interne/c4684/`,
    },
    { category: "cpu", url: `${ORIGIN}/informatique/pieces-informatique/processeur/c4300/` },
    { category: "ssd", url: `${ORIGIN}/informatique/pieces-informatique/disque-ssd/c4698/` },
  ],
  skuFromUrl,
  parseList: (html) =>
    parseLdlcFamilyList(html, ORIGIN, skuFromUrl, {
      subtitle: (li) => li.find("p.desc").first().text(),
    }),
  parseDetail,
};
