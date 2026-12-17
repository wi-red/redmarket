import { describe, expect, it } from "vitest";
import { classifyTitle, extractSpecs } from "../src/normalize/specs.ts";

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
      igp: true,
      boostGhz: 5.2,
    });
    expect(
      extractSpecs("cpu", "Intel Core i7-14700K (3.4 GHz / 5.6 GHz)", "20 coeurs LGA 1700"),
    ).toEqual({
      brand: "intel",
      model: "Core i7-14700K",
      socket: "LGA1700",
      cores: 20,
      igp: true,
      boostGhz: 5.6,
    });
    expect(extractSpecs("cpu", "Intel Core Ultra 7 265K")).toMatchObject({
      model: "Core Ultra 7 265K",
    });
  });

  it("SSD NVMe", () => {
    expect(extractSpecs("ssd-nvme", "Samsung 990 PRO NVMe M.2 PCIe 4.0 2280 1 To")).toEqual({
      capacityGb: 1000,
      interface: "nvme",
      formFactor: "m2",
      m2Size: "2280",
      pcieGen: 4,
    });
    expect(extractSpecs("ssd-nvme", "WD Black SN850X 2 To M.2 PCIe Gen5")).toMatchObject({
      pcieGen: 5,
    });
  });

  it("SSD SATA", () => {
    expect(extractSpecs("ssd-sata", "Crucial BX500 2 To - 2.5'' SATA III (6 Gb/s)")).toEqual({
      capacityGb: 2000,
      interface: "sata",
      formFactor: "2.5",
    });
    expect(extractSpecs("ssd-sata", "Crucial BX500 500 Go")).toEqual({ capacityGb: 500 });
  });

  it("disque dur", () => {
    expect(extractSpecs("hdd", 'Seagate BarraCuda 4 To 3.5" SATA 6Gb/s 5400 RPM 256 Mo')).toEqual({
      capacityGb: 4000,
      rpm: 5400,
      formFactor: "3.5",
    });
  });

  it("carte mère", () => {
    expect(
      extractSpecs("motherboard", "ASUS PRIME B650M-A WIFI II - Micro-ATX Socket AM5 DDR5"),
    ).toEqual({
      socket: "AM5",
      chipset: "B650",
      formFactor: "micro-atx",
      ramType: "ddr5",
      wifi: true,
    });
    expect(extractSpecs("motherboard", "MSI PRO Z790-P ATX LGA 1700 DDR4")).toEqual({
      socket: "LGA1700",
      chipset: "Z790",
      formFactor: "atx",
      ramType: "ddr4",
    });
  });

  it("mémoire RAM", () => {
    expect(
      extractSpecs("ram", "Corsair Vengeance Kit 32 Go (2 x 16 Go) DDR5 6000 MHz CL30"),
    ).toEqual({
      ramType: "ddr5",
      formFactor: "dimm",
      capacityGb: 32,
      modules: 2,
      speedMhz: 6000,
      cas: 30,
    });
    expect(extractSpecs("ram", "Crucial 16 Go SO-DIMM DDR4 3200 MHz")).toMatchObject({
      formFactor: "so-dimm",
      capacityGb: 16,
      modules: 1,
    });
  });

  it("alimentation", () => {
    expect(extractSpecs("psu", "Corsair RM850x 850W 80PLUS Gold Full modulaire ATX 3.1")).toEqual({
      watts: 850,
      certification: "gold",
      modular: "full",
      atxVersion: "3.1",
    });
    expect(extractSpecs("psu", "be quiet! System Power 10 550W 80+ Bronze")).toEqual({
      watts: 550,
      certification: "bronze",
    });
  });

  it("boîtier", () => {
    expect(extractSpecs("case", "Fractal Design North - Moyen Tour ATX")).toEqual({
      motherboardFormats: ["mini-itx", "micro-atx", "atx"],
      caseType: "mid-tower",
    });
    expect(extractSpecs("case", "Cooler Master NR200P Mini-ITX")).toEqual({
      motherboardFormats: ["mini-itx"],
      caseType: "mini-itx",
    });
  });

  it("refroidissement", () => {
    expect(extractSpecs("aio-cooler", "Arctic Liquid Freezer III 360 A-RGB")).toEqual({
      radiatorMm: 360,
    });
    expect(extractSpecs("aio-cooler", "Corsair iCUE H100i 240mm")).toEqual({ radiatorMm: 240 });
    expect(extractSpecs("cpu-air-cooler", "Noctua NH-U12S - hauteur 158 mm")).toEqual({
      heightMm: 158,
    });
    expect(extractSpecs("case-fan", "Arctic P12 PWM PST - Pack de 5 - 120 mm")).toEqual({
      sizeMm: 120,
      quantity: 5,
    });
    expect(extractSpecs("case-fan", "Noctua NF-A14 140mm")).toEqual({ sizeMm: 140, quantity: 1 });
    expect(extractSpecs("thermal-paste", "Arctic MX-6 4 g")).toEqual({});
  });

  it("écran", () => {
    expect(extractSpecs("monitor", 'Gigabyte M27Q 27" QHD IPS 170 Hz 0.5 ms')).toEqual({
      sizeInches: 27,
      resolution: "2560x1440",
      refreshHz: 170,
      panel: "ips",
    });
    expect(extractSpecs("monitor", 'LG 34" 3440 x 1440 OLED 240Hz')).toMatchObject({
      resolution: "3440x1440",
      panel: "oled",
    });
  });

  it("processeur : IGP, threads, boost", () => {
    expect(
      extractSpecs("cpu", "AMD Ryzen 5 7600X (4.7 GHz / 5.3 GHz) 6 cœurs 12 threads - AM5"),
    ).toMatchObject({ igp: true, threads: 12, boostGhz: 5.3, socket: "AM5", cores: 6 });
    expect(extractSpecs("cpu", "AMD Ryzen 5 5600X")).toMatchObject({ igp: false });
    expect(extractSpecs("cpu", "AMD Ryzen 5 5600G")).toMatchObject({ igp: true });
    expect(extractSpecs("cpu", "Intel Core i5-14400F")).toMatchObject({ igp: false });
    expect(extractSpecs("cpu", "Intel Core i5-14600K")).toMatchObject({ igp: true });
  });

  it("classe les titres de stockage", () => {
    expect(classifyTitle("Samsung 990 PRO 1 To NVMe M.2")).toBe("ssd-nvme");
    expect(classifyTitle('Crucial BX500 1 To SSD SATA 2.5"')).toBe("ssd-sata");
    expect(classifyTitle('Seagate BarraCuda 2 To 3.5" 7200 RPM')).toBe("hdd");
  });

  it("laisse vide ce qui n'est pas dans le titre", () => {
    expect(extractSpecs("gpu", "Carte graphique mystère")).toEqual({});
    expect(extractSpecs("cpu", "Processeur inconnu")).toEqual({});
    expect(extractSpecs("ssd-sata", "SSD sans capacité")).toEqual({});
  });

  it("ne tire rien d'un titre piégé", () => {
    const specs = extractSpecs(
      "gpu",
      "<img src=x onerror=alert(1)> RTX 5090 32 Go javascript:alert(1)",
    );
    expect(specs).toEqual({ chipVendor: "nvidia", chipModel: "RTX 5090", memoryGb: 32 });
  });
});
