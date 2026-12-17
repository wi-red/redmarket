import { describe, expect, it } from "vitest";
import { priceIndicator } from "../src/modules/catalog/price-indicator.ts";

const base = { avgCents: 10_000, minCents: 9_500, historyDays: 20 };

describe("indicateur de prix", () => {
  it("good : au minimum 30 j ou 10 % sous la moyenne", () => {
    expect(priceIndicator({ ...base, bestCents: 9_500 }).indicator).toBe("good");
    expect(priceIndicator({ ...base, minCents: 8_000, bestCents: 9_000 }).indicator).toBe("good");
  });
  it("high : au moins 5 % au-dessus de la moyenne", () => {
    expect(priceIndicator({ ...base, bestCents: 10_500 }).indicator).toBe("high");
  });
  it("normal sinon, avec l'écart en pourcentage", () => {
    expect(priceIndicator({ ...base, bestCents: 10_100 })).toEqual({
      indicator: "normal",
      deltaPct: 1,
    });
  });
  it("unknown sous 7 jours d'historique ou sans donnée", () => {
    expect(priceIndicator({ ...base, historyDays: 6.9, bestCents: 9_000 }).indicator).toBe(
      "unknown",
    );
    expect(priceIndicator({ ...base, bestCents: null }).indicator).toBe("unknown");
    expect(priceIndicator({ ...base, avgCents: null, bestCents: 9_000 }).indicator).toBe("unknown");
  });
});
