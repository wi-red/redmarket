import { describe, expect, it } from "vitest";
import { pc21 } from "../src/adapters/merchants/pc21.ts";
import { classifyCandidate } from "../src/extract/classify.ts";
import { fixture } from "./helpers.ts";

describe("pc21", () => {
  it("lit prix TTC, disponibilité et variante tray ou box", () => {
    const cpu = pc21.parseList(fixture("pc21-cpu.html"));
    expect(cpu[0]).toMatchObject({
      title: "Intel Core Ultra 5 225F Tray",
      priceCents: 17320,
      availability: "in_stock",
      currency: "EUR",
    });
    expect(cpu.some((candidate) => String(candidate.title).endsWith(" Box"))).toBe(true);
  });

  it("n'inclut que des offres valides et sans prix sur demande", () => {
    for (const list of pc21.lists) {
      const candidates = pc21.parseList(fixture(`pc21-${list.category}.html`), list.category);
      expect(candidates.length).toBeGreaterThan(4);
      for (const candidate of candidates) {
        expect(classifyCandidate(pc21, candidate, list.category).kind).toBe("offer");
      }
    }
  });

  it("lit EAN, MPN, prix et état de la fiche", () => {
    expect(pc21.parseDetail(fixture("pc21-fiche-box.html"))).toMatchObject({
      ean: "5032037282376",
      mpn: "BX80768225F",
      brand: "Intel",
      priceCents: 18652,
      availability: "in_stock",
      condition: "new",
    });
    expect(pc21.parseDetail(fixture("pc21-fiche-gpu.html"))).toMatchObject({
      ean: "4719331301132",
      mpn: "GV-N710D3-2GL",
      priceCents: 8184,
    });
  });
});
