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
    {
      category: "motherboard",
      url: `${ORIGIN}/informatique/pieces-informatique/carte-mere/c4293/`,
    },
    { category: "ram", url: `${ORIGIN}/informatique/pieces-informatique/memoire-pc/c4703/` },
    {
      category: "hdd",
      url: `${ORIGIN}/informatique/pieces-informatique/disque-dur-interne/c4697/`,
    },
    { category: "psu", url: `${ORIGIN}/informatique/pieces-informatique/alimentation-pc/c4289/` },
    { category: "case", url: `${ORIGIN}/informatique/pieces-informatique/boitier-pc/c4678/` },
    {
      category: "cpu-air-cooler",
      url: `${ORIGIN}/informatique/pieces-informatique/radiateur-processeur/c4712/`,
    },
    {
      category: "aio-cooler",
      url: `${ORIGIN}/informatique/pieces-informatique/watercooling/c4715/`,
    },
    {
      category: "thermal-paste",
      url: `${ORIGIN}/informatique/pieces-informatique/pate-thermique/c4707/`,
    },
    { category: "monitor", url: `${ORIGIN}/informatique/peripherique-pc/moniteur-pc/c4623/` },
  ],
  skuFromUrl,
  parseList: (html) =>
    parseLdlcFamilyList(html, ORIGIN, skuFromUrl, {
      subtitle: (li) => li.find("p.desc").first().text(),
    }),
  parseDetail,
};
