import { describe, expect, it } from "vitest";
import { fodiscount } from "../src/adapters/merchants/1fodiscount.ts";
import { alternate } from "../src/adapters/merchants/alternate.ts";
import { cdiscount } from "../src/adapters/merchants/cdiscount.ts";
import { infomax } from "../src/adapters/merchants/infomax.ts";
import { ldlc } from "../src/adapters/merchants/ldlc.ts";
import { pc21 } from "../src/adapters/merchants/pc21.ts";
import { rueducommerce } from "../src/adapters/merchants/rueducommerce.ts";
import { topachat } from "../src/adapters/merchants/topachat.ts";
import type { MerchantAdapter } from "../src/adapters/types.ts";
import { parseDetail } from "../src/extract/detail.ts";
import type { CategorySlug, ListCategory } from "../src/extract/types.ts";
import { extractSpecs, resolveCategory } from "../src/normalize/specs.ts";
import { fixture } from "./helpers.ts";

type Case = [MerchantAdapter, string, ListCategory, CategorySlug, number];

const cases: Case[] = [
  [alternate, "alternate-motherboard", "motherboard", "motherboard", 10],
  [alternate, "alternate-ram", "ram", "ram", 10],
  [alternate, "alternate-hdd", "hdd", "hdd", 10],
  [alternate, "alternate-psu", "psu", "psu", 10],
  [alternate, "alternate-case", "case", "case", 10],
  [alternate, "alternate-cooler", "cooler", "cpu-air-cooler", 5],
  [alternate, "alternate-aio-cooler", "aio-cooler", "aio-cooler", 10],
  [alternate, "alternate-case-fan", "case-fan", "case-fan", 10],
  [topachat, "topachat-motherboard", "motherboard", "motherboard", 10],
  [topachat, "topachat-psu", "psu", "psu", 10],
  [topachat, "topachat-case", "case", "case", 10],
  [topachat, "topachat-hdd", "hdd", "hdd", 10],
  [topachat, "topachat-ram", "ram", "ram", 10],
  [topachat, "topachat-thermal-paste", "thermal-paste", "thermal-paste", 10],
  [topachat, "topachat-cooler", "cooler", "cpu-air-cooler", 10],
  [topachat, "topachat-monitor", "monitor", "monitor", 10],
  [ldlc, "ldlc-motherboard", "motherboard", "motherboard", 40],
  [ldlc, "ldlc-psu", "psu", "psu", 40],
  [ldlc, "ldlc-ram", "ram", "ram", 30],
  [ldlc, "ldlc-case", "case", "case", 40],
  [ldlc, "ldlc-hdd", "hdd", "hdd", 40],
  [ldlc, "ldlc-thermal-paste", "thermal-paste", "thermal-paste", 40],
  [ldlc, "ldlc-cpu-air-cooler", "cpu-air-cooler", "cpu-air-cooler", 40],
  [ldlc, "ldlc-aio-cooler", "aio-cooler", "aio-cooler", 40],
  [ldlc, "ldlc-monitor", "monitor", "monitor", 40],
  [rueducommerce, "rueducommerce-motherboard", "motherboard", "motherboard", 40],
  [rueducommerce, "rueducommerce-case", "case", "case", 40],
  [rueducommerce, "rueducommerce-ram", "ram", "ram", 30],
  [rueducommerce, "rueducommerce-psu", "psu", "psu", 40],
  [rueducommerce, "rueducommerce-cooler", "cooler", "cpu-air-cooler", 20],
  [rueducommerce, "rueducommerce-aio-cooler", "aio-cooler", "aio-cooler", 30],
  [cdiscount, "cdiscount-motherboard", "motherboard", "motherboard", 50],
  [cdiscount, "cdiscount-psu", "psu", "psu", 50],
  [cdiscount, "cdiscount-ram", "ram", "ram", 30],
  [cdiscount, "cdiscount-case-fan", "case-fan", "case-fan", 50],
  [infomax, "infomax-motherboard", "motherboard", "motherboard", 10],
  [infomax, "infomax-ram", "ram", "ram", 10],
  [infomax, "infomax-hdd", "hdd", "hdd", 5],
  [infomax, "infomax-case", "case", "case", 10],
  [infomax, "infomax-cpu-air-cooler", "cpu-air-cooler", "cpu-air-cooler", 10],
  [infomax, "infomax-aio-cooler", "aio-cooler", "aio-cooler", 10],
  [infomax, "infomax-case-fan", "case-fan", "case-fan", 10],
  [infomax, "infomax-monitor", "monitor", "monitor", 8],
  [fodiscount, "1fodiscount-motherboard", "motherboard", "motherboard", 8],
  [fodiscount, "1fodiscount-ram", "ram", "ram", 4],
  [fodiscount, "1fodiscount-psu", "psu", "psu", 10],
  [fodiscount, "1fodiscount-case", "case", "case", 10],
  [fodiscount, "1fodiscount-hdd", "hdd", "hdd", 10],
  [fodiscount, "1fodiscount-ssd-sata", "ssd", "ssd-sata", 10],
  [pc21, "pc21-psu", "psu", "psu", 10],
];

const SIGNATURE: Partial<Record<CategorySlug, string[]>> = {
  motherboard: ["chipset", "socket"],
  ram: ["capacityGb", "ramType"],
  hdd: ["capacityGb"],
  psu: ["watts"],
  "ssd-sata": ["capacityGb"],
  monitor: ["sizeInches"],
  "aio-cooler": ["radiatorMm"],
  "case-fan": ["sizeMm"],
};

describe("listes des nouvelles catégories sur pages enregistrées", () => {
  it.each(cases)("%s %s", (adapter, name, list, expected, minimum) => {
    const candidates = adapter.parseList(fixture(`${name}.html`), list);
    expect(candidates.length).toBeGreaterThanOrEqual(minimum);
    const resolved = candidates.map((candidate) => ({
      candidate,
      category: resolveCategory(String(candidate.title), list),
    }));
    const kept = resolved.filter((entry) => entry.category !== null);
    expect(kept.length).toBeGreaterThanOrEqual(Math.floor(minimum * 0.6));
    expect(kept.some((entry) => entry.category === expected)).toBe(true);
    const keys = SIGNATURE[expected];
    if (keys) {
      const withSpecs = kept.filter((entry) => {
        if (!entry.category) return false;
        const specs = extractSpecs(
          entry.category,
          String(entry.candidate.title),
          entry.candidate.subtitle === undefined ? undefined : String(entry.candidate.subtitle),
        );
        return keys.some((key) => key in specs);
      });
      expect(withSpecs.length).toBeGreaterThan(0);
    }
    for (const entry of candidates) {
      expect(adapter.hosts).toContain(new URL(String(entry.url)).hostname);
      expect(Number(entry.priceCents)).toBeGreaterThan(0);
    }
  });
});

describe("routage des listes de refroidissement", () => {
  it("sépare ventirad, watercooling et ventilateur", () => {
    expect(resolveCategory("Noctua NH-D15 chromax.black", "cooler")).toBe("cpu-air-cooler");
    expect(resolveCategory("Arctic Liquid Freezer III 360 A-RGB", "cooler")).toBe("aio-cooler");
    expect(resolveCategory("NZXT Kraken Elite 360 RGB, Watercooling", "cooler")).toBe("aio-cooler");
    expect(resolveCategory("Lian Li Uni Fan SL-Infinity 120", "cooler")).toBe("case-fan");
    expect(resolveCategory("Refroidisseur PC Portable Gaming 17,3 pouces", "cooler")).toBeNull();
    expect(resolveCategory("Arctic MX-6 pâte thermique", "cooler")).toBeNull();
  });

  it("écarte la mémoire de portable", () => {
    expect(resolveCategory("Mémoire SO-DIMM HP 16GB DDR4-2666", "ram")).toBeNull();
    expect(resolveCategory("Corsair Vengeance 32 Go DDR5 6000", "ram")).toBe("ram");
  });

  it("scinde les SSD d'après le titre", () => {
    expect(resolveCategory("Samsung 990 PRO 1 To NVMe M.2", "ssd")).toBe("ssd-nvme");
    expect(resolveCategory("Crucial BX500 1 To SATA 2.5", "ssd")).toBe("ssd-sata");
    expect(resolveCategory("Crucial SSD 1 To", "ssd")).toBe("ssd-nvme");
  });
});

describe("caractéristiques lues dans la fiche", () => {
  it.each([
    [
      "ldlc-fiche-motherboard",
      "motherboard",
      "ASRock A620AI WiFi",
      { socket: "AM5", chipset: "A620", ramType: "ddr5", wifi: true },
    ],
    [
      "alternate-fiche-case",
      "case",
      "ENDORFY ARX 700 ARGB boîtier midi tower",
      { motherboardFormats: ["mini-itx", "micro-atx", "atx"], caseType: "mid-tower" },
    ],
    [
      "topachat-fiche-psu",
      "psu",
      "MSI MAG A850GLS PCIE5 - 850W",
      { watts: 850, certification: "gold", modular: "full", atxVersion: "3.1" },
    ],
    [
      "1fodiscount-fiche-psu",
      "psu",
      "MSI MPG A1000GS PCIe5 - 1000W (Noir)",
      { watts: 1000, certification: "gold", atxVersion: "3.1" },
    ],
    [
      "rueducommerce-fiche-ram",
      "ram",
      "Corsair Vengeance LPX 32 Go (2x 16 Go) DDR4 3200 MHz",
      { ramType: "ddr4", capacityGb: 32, modules: 2, speedMhz: 3200, cas: 16 },
    ],
  ] as const)("%s", (name, category, title, expected) => {
    const detail = parseDetail(fixture(`${name}.html`));
    expect(extractSpecs(category, title, detail.specsText)).toMatchObject(expected);
  });
});
