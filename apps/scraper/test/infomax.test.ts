import { describe, expect, it } from "vitest";
import { infomax } from "../src/adapters/merchants/infomax.ts";
import { classifyCandidate } from "../src/extract/classify.ts";
import { fixture } from "./helpers.ts";

describe("infomax", () => {
  it("lit la première carte graphique de la page enregistrée", () => {
    const [first] = infomax.parseList(fixture("infomax-gpu.html"));
    expect(first).toMatchObject({
      sku: "35945",
      title: "Palit GeForce RTX 5060 Infinity 2 OC V1 8 Go",
      priceCents: 54390,
      availability: "in_stock",
      currency: "EUR",
    });
    expect(String(first?.url)).toBe(
      "https://infomaxparis.com/fr/carte-graphique-pc-gamer/35945-palit-geforce-rtx-5060-infinity-2-oc-v1-8-go.html",
    );
  });

  it("valide les offres neuves de chaque liste", () => {
    for (const list of infomax.lists) {
      const candidates = infomax.parseList(fixture(`infomax-${list.category}.html`), list.category);
      expect(candidates.length).toBeGreaterThanOrEqual(7);
      const results = candidates.map((candidate) =>
        classifyCandidate(infomax, candidate, list.category),
      );
      expect(results.every((result) => result.kind !== "invalid")).toBe(true);
      for (const result of results) {
        if (result.kind === "offer") expect(result.offer.condition).toBe("new");
      }
    }
  });

  it("lit EAN, MPN et prix de la fiche", () => {
    expect(infomax.parseDetail(fixture("infomax-fiche.html"))).toMatchObject({
      ean: "4710562245837",
      mpn: "NE75060V19P1-GB2051L",
      brand: "Palit",
      priceCents: 54390,
      availability: "in_stock",
      condition: "new",
    });
  });
});
