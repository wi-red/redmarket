import { describe, expect, it } from "vitest";
import { alternate } from "../src/adapters/merchants/alternate.ts";
import { merchantAdapters } from "../src/adapters/merchants/index.ts";
import { ldlc } from "../src/adapters/merchants/ldlc.ts";
import { rueducommerce } from "../src/adapters/merchants/rueducommerce.ts";
import { topachat } from "../src/adapters/merchants/topachat.ts";
import { classifyCandidate, validateCandidate } from "../src/extract/classify.ts";
import { parseDetail } from "../src/extract/detail.ts";
import { detectCondition, isBundleOrComplete } from "../src/extract/exclusion.ts";
import { parsePriceCents } from "../src/extract/price.ts";
import { type ListCategory, rawOfferSchema, validGtin } from "../src/extract/types.ts";
import { fixture } from "./helpers.ts";

const MINIMUM: Record<string, Record<string, number>> = {
  ldlc: { gpu: 48, cpu: 47, ssd: 48 },
  topachat: { gpu: 50, cpu: 50, ssd: 48 },
  alternate: { gpu: 24, cpu: 24, ssd: 25 },
  rueducommerce: { gpu: 12, cpu: 8, ssd: 8 },
  cdiscount: { gpu: 40, cpu: 40, ssd: 40 },
  infomax: { gpu: 12, cpu: 12, ssd: 12 },
  "1fodiscount": { gpu: 30, cpu: 30, ssd: 30 },
  pc21: { gpu: 5, cpu: 25, ssd: 20 },
};

const REPEATED_SPONSORED = new Set(["cdiscount"]);

describe("extraction sur les pages enregistrées", () => {
  for (const adapter of Object.values(merchantAdapters)) {
    for (const list of adapter.lists) {
      it(`${adapter.slug} / ${list.category}`, () => {
        const candidates = adapter.parseList(
          fixture(`${adapter.slug}-${list.category}.html`),
          list.category,
        );
        const offers = candidates
          .map((candidate) => validateCandidate(adapter, candidate, list.category))
          .filter((offer) => offer !== null);
        expect(offers.length).toBeGreaterThanOrEqual(MINIMUM[adapter.slug]?.[list.category] ?? 1);
        expect(offers.length).toBe(
          candidates.filter(
            (candidate) => !isBundleOrComplete(String(candidate.title), list.category),
          ).length,
        );
        for (const offer of offers) {
          expect(offer.url.startsWith("https://")).toBe(true);
          expect(adapter.hosts).toContain(new URL(offer.url).hostname);
          expect(offer.priceCents).toBeGreaterThan(0);
          expect(offer.currency).toBe("EUR");
          expect(rawOfferSchema.safeParse(offer).success).toBe(true);
        }
        if (!REPEATED_SPONSORED.has(adapter.slug)) {
          expect(new Set(offers.map((offer) => offer.sku)).size).toBe(offers.length);
        }
      });
    }
  }

  it("LDLC : premier produit des cartes graphiques", () => {
    const [first] = ldlc.parseList(fixture("ldlc-gpu.html"));
    expect(first).toMatchObject({
      sku: "PB00686694",
      title: "ASRock AMD Radeon RX 9060 XT Challenger 16GB OC",
      priceCents: 96995,
      availability: "in_stock",
    });
  });

  it("TopAchat : prix et disponibilité lus dans le HTML", () => {
    const [first] = topachat.parseList(fixture("topachat-gpu.html"));
    expect(first).toMatchObject({
      title: "Gigabyte GeForce RTX 5070 GAMING OC",
      priceCents: 115999,
      availability: "in_stock",
    });
    expect(String(first?.sku)).toMatch(/^in\d+$/);
  });

  it("Alternate : prix en format français et marque", () => {
    const [first] = alternate.parseList(fixture("alternate-gpu.html"));
    expect(first?.brand).toBeTruthy();
    expect(first?.priceCents).toBeGreaterThan(10_000);
    expect(String(first?.sku)).toMatch(/^\d+$/);
  });

  it("Rue du Commerce : les offres de vendeurs tiers sont écartées", () => {
    const urls = rueducommerce.parseList(fixture("rueducommerce-cpu.html")).map((c) => c.url);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.every((url) => /\/p\/r\d+\.html$/.test(String(url)))).toBe(true);
  });
});

describe("identifiants d'une fiche", () => {
  it("lit EAN, MPN et marque dans le JSON-LD", () => {
    const html = `<html><script type="application/ld+json">${JSON.stringify({
      "@type": "Product",
      name: "Test",
      gtin13: "4005922123456",
      mpn: "ABC-1234",
      brand: { "@type": "Brand", name: "Marque" },
    })}</script></html>`;
    expect(validGtin("4006381333931")).toBe(true);
    expect(parseDetail(html)).toEqual({ mpn: "ABC-1234", brand: "Marque" });
    const good = html.replace("4005922123456", "4006381333931");
    expect(parseDetail(good)).toEqual({ ean: "4006381333931", mpn: "ABC-1234", brand: "Marque" });
  });

  it("refuse un GTIN dont la clé est fausse", () => {
    expect(validGtin("4006381333932")).toBe(false);
  });
});

describe("prix", () => {
  it.each([
    ["€ 1.145,00", 114500],
    ["1159.99 €", 115999],
    ["1 159,99 €", 115999],
    ["209,50€", 20950],
    ["899", 89900],
    ["", null],
    ["gratuit", null],
  ])("%s", (input, expected) => {
    expect(parsePriceCents(input)).toBe(expected);
  });
});

describe("titre piégé", () => {
  const trapped = {
    sku: "PB0000001",
    title: "Carte <script>alert(1)</script> RTX\u0000 5070‮​\r\nOK",
    url: "https://www.ldlc.com/fiche/PB0000001.html",
    priceCents: 10000,
    currency: "EUR",
    availability: "in_stock",
  };

  it("retire balises et caractères de contrôle", () => {
    const parsed = rawOfferSchema.parse(trapped);
    expect(parsed.title).not.toMatch(/[<>]/);
    expect(parsed.title).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    expect(parsed.title).toContain("RTX 5070");
  });

  it("refuse une URL javascript: ou hors domaine de l'adapter", () => {
    expect(rawOfferSchema.safeParse({ ...trapped, url: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(rawOfferSchema.safeParse({ ...trapped, url: "http://www.ldlc.com/x" }).success).toBe(
      false,
    );
    expect(
      validateCandidate(ldlc, { ...trapped, url: "https://evil.example/fiche/PB1.html" }),
    ).toBeNull();
  });
});

describe("bundles, PC complets et lots", () => {
  const titlesOf = (adapter: (typeof merchantAdapters)[string], file: string, category: string) =>
    adapter
      .parseList(fixture(file), category as ListCategory)
      .map((candidate) => String(candidate.title));

  it("exclut seulement les bundles des pages enregistrées", () => {
    const flagged: string[] = [];
    for (const adapter of Object.values(merchantAdapters).filter((entry) =>
      ["ldlc", "topachat", "alternate", "rueducommerce"].includes(entry.slug),
    )) {
      for (const list of adapter.lists) {
        for (const title of titlesOf(
          adapter,
          `${adapter.slug}-${list.category}.html`,
          list.category,
        )) {
          if (isBundleOrComplete(title, list.category)) flagged.push(title);
        }
      }
    }
    expect(flagged.sort()).toEqual([
      "AMD Ryzen 7 7800X3D Bundle The Force",
      'Fox Spirit 28" LED - PGK280 Bundle The Force',
      "Intel Core i9-14900K Bundle The Force",
      "Seagate BarraCuda 2 To (ST2000DM008) (x 3)",
      "Seagate BarraCuda 4 To (ST4000DM004) (x 3)",
      "Seagate IronWolf 4 To (ST4000VN006) (x 4)",
    ]);
  });

  it("ne collecte pas un bundle", () => {
    const candidates = ldlc.parseList(fixture("ldlc-cpu.html"));
    const results = candidates.map((candidate) => classifyCandidate(ldlc, candidate, "cpu"));
    expect(results.filter((result) => result.kind === "excluded")).toHaveLength(1);
    expect(results.filter((result) => result.kind === "invalid")).toHaveLength(0);
  });

  it.each([
    "Kit mémoire Corsair 32 Go DDR5",
    "Pack Ryzen 5 7600 + carte mère B650",
    "Seagate BarraCuda 2 To (x 3)",
    "Lot de 2 SSD Kingston NV3 1 To",
    "PC Portable MSI Katana RTX 5070",
    "Ordinateur de bureau Ryzen 7",
    "PC Gamer Intel Core i7 RTX 4070",
  ])("détecte %s", (title) => {
    expect(isBundleOrComplete(title)).toBe(true);
  });

  it.each([
    ["Corsair Vengeance Kit 2 x 16 Go DDR5 6000 MHz CL30", "ram"],
    ["Corsair iCUE H150i Elite Kit watercooling AIO 360 mm", "aio"],
    ["Arctic P12 PWM PST - Pack de 3 ventilateurs 120 mm", "fan"],
    ["Arctic MX-6 pâte thermique - lot de 2 seringues", "thermal"],
    ["Kingston Fury Beast (x 2) DDR5", "ram"],
  ])("laisse passer %s", (title, category) => {
    expect(isBundleOrComplete(title, category)).toBe(false);
  });

  it.each(["ram", "aio", "fan", "thermal"])("bundle et combo exclus en %s", (category) => {
    expect(isBundleOrComplete("Pack Ryzen 5 7600 + carte mère B650", category)).toBe(true);
    expect(isBundleOrComplete("Kit Bundle RAM + jeu", category)).toBe(true);
    expect(isBundleOrComplete("Combo ventilateurs", category)).toBe(true);
    expect(isBundleOrComplete("PC Gamer RTX 4070", category)).toBe(true);
  });

  it.each([
    "ASUS TUF Gaming GeForce RTX 5080 OC",
    "Samsung 990 PRO NVMe M.2 PCIe 4.0 1 To",
    "AMD Ryzen 7 9800X3D (4.7 GHz) - Version Tray",
    "Gigabyte Radeon RX 9070 XT GAMING OC pour PC gamer exigeants",
    "Disque dur SSD Interne Fanxiang S501Q SSD 2 To NVMe M2 PCIe 3.0 x4 Pour PC Portable",
    "SSD Sata interne 1To 2.5 pour ordinateur de bureau",
  ])("garde %s", (title) => {
    expect(isBundleOrComplete(title)).toBe(false);
  });
});

describe("état de l'offre", () => {
  it("lit les reconditionnés des pages enregistrées", () => {
    const candidates = rueducommerce.parseList(fixture("rueducommerce-gpu.html"));
    const states = candidates.map((candidate) => {
      const result = classifyCandidate(rueducommerce, candidate);
      return result.kind === "offer" ? result.offer.condition : "x";
    });
    expect(states.filter((state) => state === "refurbished")).toHaveLength(2);
    expect(states.filter((state) => state === "new").length).toBeGreaterThan(5);
  });

  it.each([
    ["MSI GeForce GTX 1660 SUPER - Reconditionné", "https://x.test/p/1", undefined, "refurbished"],
    ["Carte graphique Gigabyte d'occasion", "https://x.test/p/1", undefined, "used"],
    ["SSD Samsung 1 To", "https://x.test/occasion/p/1", undefined, "used"],
    ["SSD Samsung 1 To", "https://x.test/reconditionnes/p/1", undefined, "refurbished"],
    [
      "SSD Samsung 1 To",
      "https://x.test/p/1",
      "https://schema.org/RefurbishedCondition",
      "refurbished",
    ],
    ["SSD Samsung 1 To", "https://x.test/p/1", "https://schema.org/UsedCondition", "used"],
    ["SSD Samsung 1 To", "https://x.test/p/1", "https://schema.org/NewCondition", "new"],
    ["SSD Samsung 1 To", "https://x.test/p/1", undefined, "new"],
  ])("%s", (title, url, structured, expected) => {
    expect(detectCondition(title, url, structured)).toBe(expected);
  });

  it("lit itemCondition dans le JSON-LD d'une fiche", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@type": "Product",
      name: "Test",
      offers: {
        "@type": "Offer",
        price: "199.90",
        itemCondition: "https://schema.org/RefurbishedCondition",
        availability: "https://schema.org/InStock",
      },
    })}</script>`;
    expect(parseDetail(html)).toMatchObject({
      condition: "refurbished",
      priceCents: 19990,
      availability: "in_stock",
    });
  });
});
