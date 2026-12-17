import { describe, expect, it } from "vitest";
import { extractSpecs } from "../src/normalize/specs.ts";

describe("caractéristiques extraites des titres", () => {
  it("cartes graphiques", () => {
    expect(extractSpecs("gpu", "ASRock AMD Radeon RX 9060 XT Challenger 16GB OC")).toEqual({
      chipVendor: "amd",
      chipModel: "RX 9060 XT",
      memoryGb: 16,
    });
    expect(
      extractSpecs(
        "gpu",
        "Gigabyte GeForce RTX 5070 Ti GAMING OC",
        "Carte graphique - 16 Go GDDR7",
      ),
    ).toEqual({ chipVendor: "nvidia", chipModel: "RTX 5070 Ti", memoryGb: 16 });
    expect(extractSpecs("gpu", "MSI GeForce RTX 4070 SUPER 12G")).toMatchObject({
      chipModel: "RTX 4070 SUPER",
      memoryGb: 12,
    });
    expect(extractSpecs("gpu", "Intel Arc B580 12 Go")).toMatchObject({
      chipVendor: "intel",
      chipModel: "Arc B580",
    });
  });

  it("processeurs", () => {
    expect(
      extractSpecs(
        "cpu",
        "AMD Ryzen 7 9800X3D, 4,7 GHz (5,2 GHz Turbo Boost) socket AM5 processeur",
      ),
    ).toEqual({
      brand: "amd",
      model: "Ryzen 7 9800X3D",
      socket: "AM5",
    });
    expect(
      extractSpecs("cpu", "Intel Core i7-14700K (3.4 GHz / 5.6 GHz)", "20 coeurs LGA 1700"),
    ).toEqual({
      brand: "intel",
      model: "Core i7-14700K",
      socket: "LGA1700",
      cores: 20,
    });
    expect(extractSpecs("cpu", "Intel Core Ultra 7 265K")).toMatchObject({
      model: "Core Ultra 7 265K",
    });
  });

  it("SSD", () => {
    expect(extractSpecs("ssd", "Samsung 990 PRO NVMe M.2 PCIe 4.0 1 To")).toEqual({
      capacityGb: 1000,
      interface: "nvme",
      formFactor: "m2",
    });
    expect(extractSpecs("ssd", "Crucial BX500 2 To - 2.5'' SATA III (6 Gb/s)")).toEqual({
      capacityGb: 2000,
      interface: "sata",
      formFactor: "2.5",
    });
    expect(extractSpecs("ssd", "Crucial BX500 500 Go")).toEqual({ capacityGb: 500 });
  });

  it("laisse vide ce qui n'est pas dans le titre", () => {
    expect(extractSpecs("gpu", "Carte graphique mystère")).toEqual({});
    expect(extractSpecs("cpu", "Processeur inconnu")).toEqual({});
    expect(extractSpecs("ssd", "SSD sans capacité")).toEqual({});
  });

  it("ne tire rien d'un titre piégé", () => {
    const specs = extractSpecs(
      "gpu",
      "<img src=x onerror=alert(1)> RTX 5090 32 Go javascript:alert(1)",
    );
    expect(specs).toEqual({ chipVendor: "nvidia", chipModel: "RTX 5090", memoryGb: 32 });
  });
});
