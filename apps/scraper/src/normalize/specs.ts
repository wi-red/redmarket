import { z } from "zod";
import type { CategorySlug, ListCategory } from "../extract/types.ts";

export const gpuSpecsSchema = z.strictObject({
  chipVendor: z.enum(["nvidia", "amd", "intel"]).optional(),
  chipModel: z.string().min(3).max(40).optional(),
  memoryGb: z.number().int().min(1).max(256).optional(),
});

const capacityGb = z.number().int().min(16).max(65_536);
const socketText = z.string().min(3).max(20);
const FORMATS = ["mini-itx", "micro-atx", "atx", "e-atx"] as const;
const RAM_TYPES = ["ddr3", "ddr4", "ddr5"] as const;

export const cpuSpecsSchema = z.strictObject({
  brand: z.enum(["intel", "amd"]).optional(),
  model: z.string().min(3).max(60).optional(),
  socket: socketText.optional(),
  cores: z.number().int().min(1).max(256).optional(),
  threads: z.number().int().min(1).max(512).optional(),
  boostGhz: z.number().min(1).max(8).optional(),
  igp: z.boolean().optional(),
});

export const motherboardSpecsSchema = z.strictObject({
  socket: socketText.optional(),
  chipset: z.string().min(3).max(10).optional(),
  formFactor: z.enum(FORMATS).optional(),
  ramType: z.enum(RAM_TYPES).optional(),
  wifi: z.boolean().optional(),
});

export const ramSpecsSchema = z.strictObject({
  ramType: z.enum(RAM_TYPES).optional(),
  formFactor: z.enum(["dimm", "so-dimm"]).optional(),
  capacityGb: z.number().int().min(1).max(1024).optional(),
  modules: z.number().int().min(1).max(8).optional(),
  speedMhz: z.number().int().min(400).max(12_000).optional(),
  cas: z.number().int().min(5).max(70).optional(),
});

export const ssdNvmeSpecsSchema = z.strictObject({
  capacityGb: capacityGb.optional(),
  interface: z.literal("nvme").optional(),
  formFactor: z.literal("m2").optional(),
  m2Size: z.enum(["2230", "2242", "2260", "2280", "22110"]).optional(),
  pcieGen: z.number().int().min(3).max(5).optional(),
});

export const ssdSataSpecsSchema = z.strictObject({
  capacityGb: capacityGb.optional(),
  interface: z.literal("sata").optional(),
  formFactor: z.enum(["m2", "2.5"]).optional(),
});

export const hddSpecsSchema = z.strictObject({
  capacityGb: capacityGb.optional(),
  rpm: z.number().int().min(4000).max(16_000).optional(),
  formFactor: z.enum(["3.5", "2.5"]).optional(),
});

export const psuSpecsSchema = z.strictObject({
  watts: z.number().int().min(100).max(3000).optional(),
  certification: z.enum(["white", "bronze", "silver", "gold", "platinum", "titanium"]).optional(),
  modular: z.enum(["none", "semi", "full"]).optional(),
  atxVersion: z.enum(["3.0", "3.1"]).optional(),
});

export const caseSpecsSchema = z.strictObject({
  motherboardFormats: z.array(z.enum(FORMATS)).min(1).max(4).optional(),
  caseType: z.enum(["mini-itx", "mini-tower", "mid-tower", "full-tower"]).optional(),
});

export const cpuAirCoolerSpecsSchema = z.strictObject({
  sockets: z.array(socketText).min(1).max(12).optional(),
  heightMm: z.number().int().min(20).max(250).optional(),
});

export const aioCoolerSpecsSchema = z.strictObject({
  radiatorMm: z
    .union([
      z.literal(120),
      z.literal(140),
      z.literal(240),
      z.literal(280),
      z.literal(360),
      z.literal(420),
    ])
    .optional(),
});

export const caseFanSpecsSchema = z.strictObject({
  sizeMm: z
    .union([
      z.literal(40),
      z.literal(60),
      z.literal(80),
      z.literal(92),
      z.literal(120),
      z.literal(140),
      z.literal(200),
    ])
    .optional(),
  quantity: z.number().int().min(1).max(12).optional(),
});

export const thermalPasteSpecsSchema = z.strictObject({});

export const monitorSpecsSchema = z.strictObject({
  sizeInches: z.number().min(14).max(57).optional(),
  resolution: z
    .string()
    .regex(/^\d{3,5}x\d{3,5}$/)
    .optional(),
  refreshHz: z.number().int().min(30).max(600).optional(),
  panel: z.enum(["ips", "va", "tn", "oled", "qd-oled"]).optional(),
});

export const specsSchemas = {
  gpu: gpuSpecsSchema,
  cpu: cpuSpecsSchema,
  motherboard: motherboardSpecsSchema,
  ram: ramSpecsSchema,
  "ssd-nvme": ssdNvmeSpecsSchema,
  "ssd-sata": ssdSataSpecsSchema,
  hdd: hddSpecsSchema,
  psu: psuSpecsSchema,
  case: caseSpecsSchema,
  "cpu-air-cooler": cpuAirCoolerSpecsSchema,
  "aio-cooler": aioCoolerSpecsSchema,
  "case-fan": caseFanSpecsSchema,
  "thermal-paste": thermalPasteSpecsSchema,
  monitor: monitorSpecsSchema,
} as const;

export type SpecValue = string | number | boolean | string[];
export type Specs = Record<string, SpecValue>;

const upper = (value: string) => value.replace(/\s+/g, " ").trim();

const DECIMAL = (value: string) => Number(value.replace(",", "."));

function gpuSpecs(text: string): Specs {
  const out: Specs = {};
  const nvidia = /\b(RTX|GTX|GT)\s*(PRO\s*)?(\d{3,4})(?:\s*(Ti\s*SUPER|Ti|SUPER))?\b/i.exec(text);
  const amd = /\bRX\s*(\d{3,4})(?:\s*(XTX|XT|GRE))?\b/i.exec(text);
  const intel = /\bArc\s*([AB]\d{3})\b/i.exec(text);
  if (nvidia) {
    out.chipVendor = "nvidia";
    const suffix = nvidia[4]
      ? ` ${upper(nvidia[4]).replace(/ti/i, "Ti").replace(/super/i, "SUPER")}`
      : "";
    out.chipModel = `${(nvidia[1] as string).toUpperCase()}${nvidia[2] ? " PRO" : ""} ${nvidia[3]}${suffix}`;
  } else if (amd) {
    out.chipVendor = "amd";
    out.chipModel = `RX ${amd[1]}${amd[2] ? ` ${amd[2].toUpperCase()}` : ""}`;
  } else if (intel) {
    out.chipVendor = "intel";
    out.chipModel = `Arc ${(intel[1] as string).toUpperCase()}`;
  }
  const memory = /\b(\d{1,3})\s?(?:Go|GB|G)\b/i.exec(text);
  const size = memory ? Number(memory[1]) : 0;
  if ([2, 3, 4, 6, 8, 10, 11, 12, 16, 20, 24, 32, 48, 64, 96].includes(size)) out.memoryGb = size;
  return out;
}

const SOCKET =
  /\b(AM4|AM5|sTR5|sTRX4|LGA\s?(?:1151|1200|1700|1851|2066)|(?:socket|s)\s?(1151|1200|1700|1851))\b/i;

function socketOf(text: string): string | undefined {
  const match = SOCKET.exec(text);
  if (!match) return undefined;
  if (match[2]) return `LGA${match[2]}`;
  return (match[1] as string)
    .replace(/\s/g, "")
    .replace(/^lga/i, "LGA")
    .replace(/^am/i, "AM")
    .replace(/^str/i, "sTR");
}

function igpOf(brand: "intel" | "amd", model: string): boolean | undefined {
  if (brand === "intel") return !/\d[A-Z]*F[A-Z]*$/.test(model);
  const digits = /(\d{4})/.exec(model)?.[1];
  if (!digits || /PRO/.test(model)) return undefined;
  const series = Number(digits[0]);
  if (series <= 5) return /G[TE]?$/.test(model) ? true : false;
  if (series >= 7) return /\dF$/.test(model) ? false : true;
  return undefined;
}

function cpuSpecs(text: string): Specs {
  const out: Specs = {};
  const ryzen = /\bRyzen\s*(?:Threadripper\s*)?(3|5|7|9)\s*(PRO\s*)?([0-9]{4}[0-9A-Z]*)\b/i.exec(
    text,
  );
  const ultra = /\bCore\s*Ultra\s*(3|5|7|9)\s*(\d{3}[0-9A-Z]*)\b/i.exec(text);
  const core = /\bCore\s*(i[3579])[-\s]?(\d{4,5}[0-9A-Z]*)\b/i.exec(text);
  if (ryzen) {
    out.brand = "amd";
    out.model = `Ryzen ${ryzen[1]}${ryzen[2] ? " PRO" : ""} ${(ryzen[3] as string).toUpperCase()}`;
  } else if (ultra) {
    out.brand = "intel";
    out.model = `Core Ultra ${ultra[1]} ${(ultra[2] as string).toUpperCase()}`;
  } else if (core) {
    out.brand = "intel";
    out.model = `Core ${(core[1] as string).toLowerCase()}-${(core[2] as string).toUpperCase()}`;
  }
  if (out.brand && out.model && !/Threadripper/i.test(text)) {
    const igp = igpOf(out.brand as "intel" | "amd", out.model as string);
    if (igp !== undefined) out.igp = igp;
  }
  const socket = socketOf(text);
  if (socket) out.socket = socket;
  const cores = /\b(\d{1,3})\s*(?:c(?:œ|oe|o)urs?|cores?)\b/i.exec(text);
  if (cores) out.cores = Number(cores[1]);
  const threads = /\b(\d{1,3})\s*(?:threads?|thread|fils)\b/i.exec(text);
  if (threads) out.threads = Number(threads[1]);
  const pair = /(\d(?:[.,]\d{1,2})?)\s*GHz\s*[/\-–]\s*(\d(?:[.,]\d{1,2})?)\s*GHz/i.exec(text);
  const boost = /\b(?:turbo|boost)[^0-9]{0,20}(\d(?:[.,]\d{1,2})?)\s*GHz/i.exec(text);
  const trailing = /(\d(?:[.,]\d{1,2})?)\s*GHz\s*\(?\s*(?:turbo|boost|max)/i.exec(text);
  if (pair) out.boostGhz = Math.max(DECIMAL(pair[1] as string), DECIMAL(pair[2] as string));
  else if (boost) out.boostGhz = DECIMAL(boost[1] as string);
  else if (trailing) out.boostGhz = DECIMAL(trailing[1] as string);
  return out;
}

function storageCapacity(text: string): number | undefined {
  const normalized = text.replace(/ /g, " ");
  for (const match of normalized.matchAll(/(\d+(?:[.,]\d+)?)\s*(To|TB|Go|GB)\b(?!\s?\/|ps)/gi)) {
    const value = DECIMAL(match[1] as string);
    const gb = /^t/i.test(match[2] as string) ? value * 1000 : value;
    if (Number.isFinite(gb) && gb >= 16) return Math.round(gb);
  }
  return undefined;
}

function ssdCommon(text: string): Specs {
  const out: Specs = {};
  const capacity = storageCapacity(text);
  if (capacity) out.capacityGb = capacity;
  return out;
}

const SATA = /\bSATA\b|serial ata/i;
const NVME = /NVMe|PCIe|PCI[- ]?Express|PCI-E|\bGen\s?[345]\b/i;

function ssdNvmeSpecs(text: string): Specs {
  const out = ssdCommon(text);
  if (SATA.test(text) && !NVME.test(text)) return out;
  if (NVME.test(text)) out.interface = "nvme";
  if (/\bM\.?2\b|22(?:30|42|60|80)|22110/i.test(text)) out.formFactor = "m2";
  const size = /\b(2230|2242|2260|2280|22110)\b/.exec(text);
  if (size) out.m2Size = size[1] as string;
  const gen =
    /PCI(?:e|-E|\s?Express)?[\s-]*(?:Gen\s?)?([345])(?:\.0)?\b/i.exec(text) ??
    /\bGen\s?([345])\b/i.exec(text);
  if (gen) out.pcieGen = Number(gen[1]);
  return out;
}

function ssdSataSpecs(text: string): Specs {
  const out = ssdCommon(text);
  if (SATA.test(text)) out.interface = "sata";
  if (/2[.,]5\s*(?:"|''|”|pouces?|inch|po\b|-inch)|\b2[.,]5\b/i.test(text)) out.formFactor = "2.5";
  else if (/\bM\.?2\b/i.test(text)) out.formFactor = "m2";
  return out;
}

function hddSpecs(text: string): Specs {
  const out: Specs = {};
  const capacity = storageCapacity(text);
  if (capacity) out.capacityGb = capacity;
  const rpm = /\b(5400|5900|7200|10000|10\s?000|15000)\s?(?:rpm|tr\/min|tours|trs)/i.exec(text);
  if (rpm) out.rpm = Number((rpm[1] as string).replace(/\s/g, ""));
  if (/\b3[.,]5\b/.test(text)) out.formFactor = "3.5";
  else if (/\b2[.,]5\b/.test(text)) out.formFactor = "2.5";
  return out;
}

function ramTypeOf(text: string): string | undefined {
  const types = new Set([...text.matchAll(/\bDDR([345])\b/gi)].map((m) => `ddr${m[1]}`));
  return types.size === 1 ? [...types][0] : undefined;
}

function ramSpecs(text: string): Specs {
  const out: Specs = {};
  const type = ramTypeOf(text);
  if (type) out.ramType = type;
  if (/so-?dimm|sodimm/i.test(text)) out.formFactor = "so-dimm";
  else if (/\bu?dimm\b|\bDDR[345]\b/i.test(text)) out.formFactor = "dimm";
  const kit = /\b(\d)\s?x\s?(\d{1,3})\s?(?:Go|GB)\b/i.exec(text);
  if (kit) {
    out.modules = Number(kit[1]);
    out.capacityGb = Number(kit[1]) * Number(kit[2]);
  } else {
    const single = /\b(\d{1,3})\s?(?:Go|GB)\b/i.exec(text);
    if (single) {
      out.capacityGb = Number(single[1]);
      if (!/\bkit\b|dual|quad|channel/i.test(text)) out.modules = 1;
    }
  }
  const speed =
    /\b(\d{4,5})\s?(?:MHz|MT\/s|MTS)\b/i.exec(text) ?? /\bDDR[345][-\s](\d{4,5})\b/i.exec(text);
  if (speed) out.speedMhz = Number(speed[1]);
  const cas = /\b(?:CL|CAS)\s?-?(\d{2})\b/i.exec(text);
  if (cas) out.cas = Number(cas[1]);
  return out;
}

const CHIPSETS =
  /\b(X870E|X870|B850|B840|A620|X670E|X670|B650E|B650|A520|B550|X570|B450|X470|B350|X370|A320|Z890|B860|H810|W880|Z790|B760|H770|H610|Z690|B660|H670|Z590|B560|H510|Z490|B460|H410|H470|Q670)(?!\d)/i;

function formatsIn(text: string): (typeof FORMATS)[number][] {
  const found: (typeof FORMATS)[number][] = [];
  let rest = text;
  if (/\be-?atx\b|extended atx|ssi[- ]?eeb/i.test(rest)) {
    found.push("e-atx");
    rest = rest.replace(/\be-?atx\b|extended atx/gi, " ");
  }
  if (/micro[- ]?atx|\bm-?atx\b|\bµ-?atx\b/i.test(rest)) {
    found.push("micro-atx");
    rest = rest.replace(/micro[- ]?atx|\bm-?atx\b|\bµ-?atx\b/gi, " ");
  }
  if (/mini[- ]?itx|\bitx\b/i.test(rest)) {
    found.push("mini-itx");
    rest = rest.replace(/mini[- ]?itx|\bitx\b/gi, " ");
  }
  if (/\bATX\b(?!\s?3)/i.test(rest)) found.push("atx");
  return FORMATS.filter((format) => found.includes(format));
}

function motherboardSpecs(text: string): Specs {
  const out: Specs = {};
  const socket = socketOf(text);
  if (socket) out.socket = socket;
  const chipset = CHIPSETS.exec(text);
  if (chipset) out.chipset = (chipset[1] as string).toUpperCase();
  const formats = formatsIn(text);
  if (formats.length === 1) out.formFactor = formats[0] as string;
  const type = ramTypeOf(text);
  if (type) out.ramType = type;
  if (/wi-?fi|wlan/i.test(text)) out.wifi = true;
  return out;
}

function psuSpecs(text: string): Specs {
  const out: Specs = {};
  const watts = /(?<![\d.])(\d{3,4})\s?(?:W|Watts?)\b/.exec(text);
  if (watts) out.watts = Number(watts[1]);
  const cert = /80\s?\+?\s?(?:plus\s)?(white|bronze|silver|gold|platinum|titanium)/i.exec(text);
  if (cert) out.certification = (cert[1] as string).toLowerCase();
  if (/semi[- ]?modul/i.test(text)) out.modular = "semi";
  else if (/non[- ]?modul|fixe\b/i.test(text)) out.modular = "none";
  else if (/modul/i.test(text)) out.modular = "full";
  if (/ATX\s?3\.1/i.test(text)) out.atxVersion = "3.1";
  else if (/ATX\s?3(?:\.0)?(?![\d.])/i.test(text)) out.atxVersion = "3.0";
  return out;
}

function caseSpecs(text: string): Specs {
  const out: Specs = {};
  const formats = formatsIn(text);
  if (formats.length) {
    const largest = FORMATS.indexOf(formats[formats.length - 1] as (typeof FORMATS)[number]);
    out.motherboardFormats = FORMATS.slice(0, largest + 1) as unknown as string[];
  }
  if (/grand tour|full[- ]?tower|big tower|tour (?:xl|complète)/i.test(text)) {
    out.caseType = "full-tower";
  } else if (/moyen tour|mid[- ]?tower|midi[- ]?tower|midi[- ]?tour|\bmid tour\b/i.test(text)) {
    out.caseType = "mid-tower";
  } else if (/mini[- ]?tour|mini[- ]?tower|petit tour|\bsff\b/i.test(text)) {
    out.caseType = "mini-tower";
  } else if (formats.length === 1 && formats[0] === "mini-itx") {
    out.caseType = "mini-itx";
  }
  return out;
}

function airCoolerSpecs(text: string): Specs {
  const out: Specs = {};
  const height =
    /hauteur[^0-9]{0,25}(\d{2,3})\s?mm/i.exec(text) ??
    /(\d{2,3})\s?mm\s*(?:de\s)?(?:hauteur|height)/i.exec(text) ??
    /height[^0-9]{0,15}(\d{2,3})\s?mm/i.exec(text);
  if (height) out.heightMm = Number(height[1]);
  const sockets = new Set<string>();
  for (const match of text.matchAll(new RegExp(SOCKET.source, "gi"))) {
    const found = socketOf(match[0]);
    if (found) sockets.add(found);
  }
  if (sockets.size) out.sockets = [...sockets];
  return out;
}

function aioSpecs(text: string): Specs {
  const out: Specs = {};
  const multi = /\b([23])\s?x\s?(120|140)\b/i.exec(text);
  if (multi) {
    out.radiatorMm = Number(multi[1]) * Number(multi[2]);
    return out;
  }
  const explicit = /(?<![\d.])(120|140|240|280|360|420)\s?mm\b/i.exec(text);
  const bare = /(?<![\d.xX])(120|140|240|280|360|420)(?![\d.]|\s?(?:Hz|W\b|Go|GB|rpm|tr|V\b))/.exec(
    text,
  );
  const size = explicit ?? bare;
  if (size) out.radiatorMm = Number(size[1]);
  return out;
}

const FAN_SIZES = [40, 60, 80, 92, 120, 140, 200];

function fanSpecs(text: string): Specs {
  const out: Specs = {};
  const multi = /\b(\d{1,2})\s?x\s?(\d{2,3})\s?mm\b/i.exec(text);
  if (multi && FAN_SIZES.includes(Number(multi[2]))) {
    out.sizeMm = Number(multi[2]);
    out.quantity = Number(multi[1]);
    return out;
  }
  const size = /(?<![\d.])(\d{2,3})\s?mm\b/i.exec(text);
  const centimetres = /(?<![\d.])(8|9\.2|12|14|20)\s?cm\b/i.exec(text);
  const bare =
    /(?<![\d.])(?:[A-Z]{1,3}-?)?(80|92|120|140|200)(?![\d.]|\s?(?:Hz|W\b|Go|GB|rpm|tr))/.exec(text);
  if (size && FAN_SIZES.includes(Number(size[1]))) out.sizeMm = Number(size[1]);
  else if (centimetres) out.sizeMm = Math.round(Number(centimetres[1]) * 10);
  else if (bare) out.sizeMm = Number(bare[1]);
  const pack =
    /\b(?:pack|lot|kit|set)\s*(?:de\s*)?(\d{1,2})\b|\(x(\d{1,2})\)|\bx(\d{1,2})\b|\b(\d{1,2})\s?(?:ventilateurs|fans)\b/i.exec(
      text,
    );
  const quantity = pack ? Number(pack[1] ?? pack[2] ?? pack[3] ?? pack[4]) : undefined;
  if (quantity && quantity >= 1 && quantity <= 12) out.quantity = quantity;
  else if (/\btriple\b/i.test(text)) out.quantity = 3;
  else if (/\b(?:dual|double)\b/i.test(text)) out.quantity = 2;
  else if (out.sizeMm) out.quantity = 1;
  return out;
}

const RESOLUTIONS: [RegExp, string][] = [
  [/\b(?:UWQHD)\b/i, "3440x1440"],
  [/\b(?:DQHD)\b/i, "5120x1440"],
  [/\b(?:WQHD|QHD|2K)\b/i, "2560x1440"],
  [/\b(?:UHD|4K)\b/i, "3840x2160"],
  [/\b(?:FHD|Full\s?HD)\b/i, "1920x1080"],
];

function monitorSpecs(text: string): Specs {
  const out: Specs = {};
  const size =
    /(\d{2}(?:[.,]\d)?)\s*(?:"|''|”|″|pouces?|inch|-inch|po\b)/i.exec(text) ??
    /\b(\d{2}(?:[.,]\d)?)\s?(?:”|")/.exec(text);
  if (size) out.sizeInches = DECIMAL(size[1] as string);
  const explicit = /\b(\d{3,5})\s?[x×]\s?(\d{3,5})\b/.exec(text);
  if (explicit && Number(explicit[1]) >= 800 && Number(explicit[2]) >= 480) {
    out.resolution = `${explicit[1]}x${explicit[2]}`;
  } else {
    const named = RESOLUTIONS.find(([regex]) => regex.test(text));
    if (named) out.resolution = named[1];
  }
  const hz = /(?<![\d.])(\d{2,3})\s?Hz\b/i.exec(text);
  if (hz) out.refreshHz = Number(hz[1]);
  if (/QD[- ]?OLED/i.test(text)) out.panel = "qd-oled";
  else if (/\bW?OLED\b/i.test(text)) out.panel = "oled";
  else if (/\bIPS\b/i.test(text)) out.panel = "ips";
  else if (/\bVA\b/.test(text)) out.panel = "va";
  else if (/\bTN\b/.test(text)) out.panel = "tn";
  return out;
}

const extractors: Record<CategorySlug, (text: string) => Specs> = {
  gpu: gpuSpecs,
  cpu: cpuSpecs,
  motherboard: motherboardSpecs,
  ram: ramSpecs,
  "ssd-nvme": ssdNvmeSpecs,
  "ssd-sata": ssdSataSpecs,
  hdd: hddSpecs,
  psu: psuSpecs,
  case: caseSpecs,
  "cpu-air-cooler": airCoolerSpecs,
  "aio-cooler": aioSpecs,
  "case-fan": fanSpecs,
  "thermal-paste": () => ({}),
  monitor: monitorSpecs,
};

export function cleanSpecs(category: CategorySlug, raw: Record<string, unknown>): Specs {
  const schema = specsSchemas[category];
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data as Specs;
  const kept: Specs = {};
  for (const [key, value] of Object.entries(raw)) {
    if (schema.safeParse({ [key]: value }).success) kept[key] = value as SpecValue;
  }
  return kept;
}

export function extractSpecs(category: CategorySlug, ...texts: (string | undefined)[]): Specs {
  const text = texts.filter(Boolean).join(" ; ").replace(/[®™©]/g, " ");
  return cleanSpecs(category, extractors[category](text));
}

export function mergeSpecs(existing: Specs, incoming: Specs): Specs {
  return { ...incoming, ...existing };
}

const BRAND_STOP = new Set(["carte", "processeur", "disque", "ssd", "kit", "pack"]);

export function brandFromTitle(title: string): string {
  const first = title.trim().split(/\s+/)[0] ?? "";
  const cleaned = first.replace(/[^\p{L}\p{N}+&.-]/gu, "");
  if (!cleaned || BRAND_STOP.has(cleaned.toLowerCase())) return "Inconnu";
  return cleaned.slice(0, 100);
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const KNOWN_BRANDS = [
  "ASUS",
  "MSI",
  "AMD",
  "NVIDIA",
  "Intel",
  "Gigabyte",
  "ASRock",
  "Sapphire",
  "PNY",
  "Palit",
  "Gainward",
  "Zotac",
  "XFX",
  "PowerColor",
  "Samsung",
  "Kingston",
  "Crucial",
  "Corsair",
  "Western Digital",
  "Seagate",
  "Lexar",
  "SanDisk",
  "Patriot",
  "Kioxia",
  "Verbatim",
  "LDLC",
  "Noctua",
  "Sabrent",
  "Intenso",
  "TeamGroup",
  "ADATA",
  "Micron",
  "Toshiba",
  "Inno3D",
];

const BRAND_CANON = new Map(KNOWN_BRANDS.map((brand) => [brand.toLowerCase(), brand]));

export function normalizeBrand(brand: string): string {
  const trimmed = brand.trim();
  return BRAND_CANON.get(trimmed.toLowerCase()) ?? trimmed;
}

export function displayModel(title: string, brand: string): string {
  let model = title.trim();
  if (brand !== "Inconnu") {
    const lower = brand.toLowerCase();
    for (let i = 0; i < 3; i++) {
      const rest = model.slice(lower.length);
      if (!model.toLowerCase().startsWith(lower) || /^[\p{L}\p{N}]/u.test(rest)) break;
      model = rest.replace(/^[\s,:;-]+/, "");
    }
  }
  return (model || title.trim()).slice(0, 200);
}

const STORAGE_BRANDS = new Set([
  "samsung",
  "kingston",
  "crucial",
  "sandisk",
  "lexar",
  "kioxia",
  "patriot",
  "verbatim",
  "intenso",
  "teamgroup",
  "sabrent",
  "adata",
  "micron",
  "ldlc",
  "wd",
  "corsair",
]);

const HDD_WORDS =
  /rpm|barracuda|ironwolf|skyhawk|exos|ultrastar|\bhdd\b|disque dur|\bwd (?:blue|black|red|purple|gold)\b|3[.,]5\s*(?:"|''|”|pouces?|inch|po\b)/i;

export function classifyTitle(title: string): CategorySlug | null {
  if (extractSpecs("gpu", title).chipModel) return "gpu";
  if (extractSpecs("cpu", title).model) return "cpu";
  const capacity = storageCapacity(title);
  if (!capacity) return null;
  if (HDD_WORDS.test(title)) return /\bssd\b/i.test(title) ? ssdKind(title) : "hdd";
  if (/ssd|nvme|m\.?2|sata|pcie/i.test(title)) return ssdKind(title);
  const brand = brandFromTitle(title).toLowerCase();
  return STORAGE_BRANDS.has(brand) || /^(wd|western)/.test(brand) ? ssdKind(title) : null;
}

function ssdKind(title: string): CategorySlug | null {
  if (NVME.test(title)) return "ssd-nvme";
  if (SATA.test(title) || /\b2[.,]5\b/.test(title)) return "ssd-sata";
  if (/\bM\.?2\b/i.test(title)) return "ssd-nvme";
  return null;
}

const CLASSIFIED = new Set<CategorySlug>(["gpu", "cpu", "ssd-nvme", "ssd-sata", "hdd"]);

const LAPTOP = /\b(?:portable|laptop|notebook|so-?dimm|macbook)\b/i;
const COOLER_ACCESSORY =
  /pâte|boîtier|boitier|thermal (?:paste|pad|grease)|\bpad\b|bracket|support|backplate|waterblock|raccord|fitting|tube|réservoir|pompe seule/i;
const AIO_WORDS =
  /water ?cooling|\baio\b|liquid|refroidissement (?:liquide|à eau)|\bloop\b|kraken|aquaduct/i;
const FAN_WORDS = /ventilateur|\bfans?\b|\bSL-?inf|\bP12\b|\bNF-[AS]\d/i;
const AIR_WORDS =
  /ventirad|refroidisseur cpu|dissipateur|\bair cooler\b|radiateur (?:cpu|processeur)/i;

function coolerKind(title: string): CategorySlug | null {
  if (LAPTOP.test(title) || COOLER_ACCESSORY.test(title)) return null;
  if (AIO_WORDS.test(title)) return "aio-cooler";
  if (FAN_WORDS.test(title) && !AIR_WORDS.test(title)) return "case-fan";
  return "cpu-air-cooler";
}

export function resolveCategory(title: string, listCategory: ListCategory): CategorySlug | null {
  if (listCategory === "cooler") return coolerKind(title);
  if (
    LAPTOP.test(title) &&
    ["ram", "case-fan", "aio-cooler", "cpu-air-cooler"].includes(listCategory)
  ) {
    return null;
  }
  const detected = classifyTitle(title);
  if (listCategory === "ssd") {
    return detected === "ssd-sata" || detected === "ssd-nvme" ? detected : "ssd-nvme";
  }
  if (!CLASSIFIED.has(listCategory)) return listCategory;
  return detected ?? listCategory;
}

export function titleFitsCategory(title: string, category?: ListCategory): boolean {
  if (!category) return classifyTitle(title) !== null;
  if (category === "cooler") return true;
  if (category === "ssd") return classifyTitle(title)?.startsWith("ssd") ?? false;
  if (!CLASSIFIED.has(category)) return true;
  const detected = classifyTitle(title);
  if (category === "ssd-nvme" || category === "ssd-sata")
    return detected?.startsWith("ssd") ?? false;
  return detected === category;
}
