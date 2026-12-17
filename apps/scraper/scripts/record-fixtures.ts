import { writeFile } from "node:fs/promises";
import { createSafeClient } from "@redmarket/net";
import { createPoliteFetcher } from "../src/fetcher.ts";

type Target = { file: string; url: string };

const sites: { origin: string; targets: Target[] }[] = [
  {
    origin: "https://www.ldlc.com",
    targets: [
      {
        file: "ldlc-gpu.html",
        url: "https://www.ldlc.com/informatique/pieces-informatique/carte-graphique-interne/c4684/",
      },
      {
        file: "ldlc-cpu.html",
        url: "https://www.ldlc.com/informatique/pieces-informatique/processeur/c4300/",
      },
      {
        file: "ldlc-ssd.html",
        url: "https://www.ldlc.com/informatique/pieces-informatique/disque-ssd/c4698/",
      },
    ],
  },
  {
    origin: "https://www.topachat.com",
    targets: [
      {
        file: "topachat-gpu.html",
        url: "https://www.topachat.com/pages/produits_cat_est_micro_puis_rubrique_est_wgfx_pcie.html",
      },
      {
        file: "topachat-cpu.html",
        url: "https://www.topachat.com/pages/produits_cat_est_micro_puis_rubrique_est_wpr.html",
      },
      {
        file: "topachat-ssd.html",
        url: "https://www.topachat.com/pages/produits_cat_est_micro_puis_rubrique_est_w_ssd.html",
      },
    ],
  },
  {
    origin: "https://www.alternate.fr",
    targets: [
      { file: "alternate-gpu.html", url: "https://www.alternate.fr/Cartes-graphiques" },
      { file: "alternate-cpu.html", url: "https://www.alternate.fr/Processeurs" },
      { file: "alternate-ssd.html", url: "https://www.alternate.fr/SSD" },
    ],
  },
  {
    origin: "https://www.rueducommerce.fr",
    targets: [
      {
        file: "rueducommerce-gpu.html",
        url: "https://www.rueducommerce.fr/r/70156/carte-graphique/",
      },
      { file: "rueducommerce-cpu.html", url: "https://www.rueducommerce.fr/r/70155/processeur/" },
      {
        file: "rueducommerce-ssd.html",
        url: "https://www.rueducommerce.fr/rayon/composants-16/ssd-interne-1989",
      },
    ],
  },
];

const only = process.argv[2];
const onlyCategory = process.argv[3];
const dir = new URL("../test/fixtures/", import.meta.url);

for (const site of sites) {
  if (only && !site.origin.includes(only)) continue;
  const host = new URL(site.origin).hostname;
  const client = createSafeClient({ allowedHosts: [host], maxBytes: 6_000_000 });
  const fetcher = createPoliteFetcher({
    client,
    origin: site.origin,
    spacingMs: 12_000,
    budget: 5,
  });
  for (const target of site.targets) {
    if (onlyCategory && !target.file.includes(`-${onlyCategory}.`)) continue;
    const result = await fetcher.get(target.url);
    if (result.kind !== "ok") {
      console.log(target.file, result.kind, "reason" in result ? result.reason : "");
      if (result.kind === "blocked") break;
      continue;
    }
    await writeFile(new URL(target.file, dir), result.text);
    console.log(target.file, result.response.status, result.text.length);
  }
  await client.close();
}
