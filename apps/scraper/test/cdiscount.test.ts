import { describe, expect, it } from "vitest";
import { cdiscount } from "../src/adapters/merchants/cdiscount.ts";
import { classifyCandidate } from "../src/extract/classify.ts";
import { fixture } from "./helpers.ts";

describe("cdiscount", () => {
  it("lit les offres des trois listes et repère les reconditionnés", () => {
    for (const list of cdiscount.lists) {
      const candidates = cdiscount.parseList(fixture(`cdiscount-${list.category}.html`));
      const results = candidates.map((candidate) =>
        classifyCandidate(cdiscount, candidate, list.category),
      );
      const offers = results.flatMap((result) => (result.kind === "offer" ? [result.offer] : []));
      expect(offers.length).toBeGreaterThan(40);
      for (const offer of offers) {
        expect(offer.url.startsWith("https://www.cdiscount.com/")).toBe(true);
        expect(offer.priceCents).toBeGreaterThan(0);
      }
    }
    const gpu = cdiscount.parseList(fixture("cdiscount-gpu.html"));
    expect(gpu.filter((candidate) => candidate.condition === "refurbished").length).toBeGreaterThan(
      0,
    );
  });

  it("lit la fiche d'une offre vendue par Cdiscount", () => {
    const detail = cdiscount.parseDetail(fixture("cdiscount-fiche-direct.html"));
    expect(detail).toMatchObject({
      ean: "4719331355760",
      marketplace: false,
      condition: "new",
      availability: "in_stock",
    });
    expect(detail.priceCents).toBeGreaterThan(0);
  });

  it("repère une offre d'un vendeur tiers", () => {
    const detail = cdiscount.parseDetail(fixture("cdiscount-fiche-marketplace.html"));
    expect(detail).toMatchObject({ ean: "4711581490048", marketplace: true });
  });

  it("n'ouvre que le domaine du marchand", () => {
    expect(cdiscount.hosts).toEqual(["www.cdiscount.com"]);
    expect(cdiscount.requiresDetail).toBe(true);
  });
});
