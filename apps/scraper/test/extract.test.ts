import { describe, expect, it } from "vitest";
import { alternate } from "../src/adapters/merchants/alternate.ts";
import { merchantAdapters } from "../src/adapters/merchants/index.ts";
import { ldlc } from "../src/adapters/merchants/ldlc.ts";
import { rueducommerce } from "../src/adapters/merchants/rueducommerce.ts";
import { topachat } from "../src/adapters/merchants/topachat.ts";
import { parseDetail } from "../src/extract/detail.ts";
import { parsePriceCents } from "../src/extract/price.ts";
import { rawOfferSchema, validGtin } from "../src/extract/types.ts";
import { validateCandidate } from "../src/run/merchant.ts";
import { fixture } from "./helpers.ts";

const MINIMUM: Record<string, Record<string, number>> = {
  ldlc: { gpu: 48, cpu: 48, ssd: 48 },
  topachat: { gpu: 50, cpu: 50, ssd: 48 },
  alternate: { gpu: 24, cpu: 24, ssd: 25 },
  rueducommerce: { gpu: 12, cpu: 9, ssd: 8 },
};

describe("extraction sur les pages enregistrées", () => {
  for (const adapter of Object.values(merchantAdapters)) {
    for (const list of adapter.lists) {
      it(`${adapter.slug} / ${list.category}`, () => {
        const candidates = adapter.parseList(fixture(`${adapter.slug}-${list.category}.html`));
        const offers = candidates
          .map((candidate) => validateCandidate(adapter, candidate))
          .filter((offer) => offer !== null);
        expect(offers.length).toBeGreaterThanOrEqual(MINIMUM[adapter.slug]?.[list.category] ?? 1);
        expect(offers.length).toBe(candidates.length);
        for (const offer of offers) {
          expect(offer.url.startsWith("https://")).toBe(true);
          expect(adapter.hosts).toContain(new URL(offer.url).hostname);
          expect(offer.priceCents).toBeGreaterThan(0);
          expect(offer.currency).toBe("EUR");
          expect(rawOfferSchema.safeParse(offer).success).toBe(true);
        }
        expect(new Set(offers.map((offer) => offer.sku)).size).toBe(offers.length);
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
