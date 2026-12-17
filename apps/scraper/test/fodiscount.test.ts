import { describe, expect, it } from "vitest";
import { fodiscount } from "../src/adapters/merchants/1fodiscount.ts";
import { classifyCandidate } from "../src/extract/classify.ts";
import type { ListCategory } from "../src/extract/types.ts";
import { fixture } from "./helpers.ts";

const read = (category: ListCategory) =>
  fodiscount.parseList(fixture(`1fodiscount-${category}.html`), category);

describe("1fodiscount", () => {
  it("lit prix, disponibilité et numéro de produit", () => {
    const gpu = read("gpu");
    const gt1030 = gpu.find((candidate) => candidate.sku === "198284");
    expect(gt1030).toMatchObject({
      title: "INNO3D GeForce GT 1030 2Go Low Profile Passive",
      priceCents: 9250,
      availability: "in_stock",
      currency: "EUR",
    });
  });

  it("écarte les accessoires de la rubrique cartes graphiques", () => {
    const titles = read("gpu").map((candidate) => String(candidate.title));
    expect(titles.some((title) => /riser|support|adaptateur|12VHPWR/i.test(title))).toBe(false);
    expect(titles.length).toBeGreaterThan(30);
  });

  it("écarte les ruptures sans prix", () => {
    for (const list of fodiscount.lists) {
      const candidates = read(list.category);
      const results = candidates.map((candidate) =>
        classifyCandidate(fodiscount, candidate, list.category),
      );
      expect(results.filter((result) => result.kind === "offer").length).toBeGreaterThan(3);
      expect(results.filter((result) => result.kind === "excluded")).toHaveLength(0);
    }
  });

  it("lit EAN, MPN et condition de la fiche", () => {
    expect(fodiscount.parseDetail(fixture("1fodiscount-fiche.html"))).toMatchObject({
      ean: "0835168022782",
      mpn: "N1030-1SDV-E5BL",
      priceCents: 9250,
      condition: "new",
      availability: "in_stock",
    });
  });
});
