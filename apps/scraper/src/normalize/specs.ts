import { z } from "zod";
import type { CategorySlug } from "../extract/types.ts";

export const gpuSpecsSchema = z.strictObject({
  chipVendor: z.enum(["nvidia", "amd", "intel"]).optional(),
  chipModel: z.string().min(3).max(40).optional(),
  memoryGb: z.number().int().min(1).max(256).optional(),
});

export const cpuSpecsSchema = z.strictObject({
  brand: z.enum(["intel", "amd"]).optional(),
  model: z.string().min(3).max(60).optional(),
  socket: z.string().min(3).max(20).optional(),
  cores: z.number().int().min(1).max(256).optional(),
});

export const ssdSpecsSchema = z.strictObject({
  capacityGb: z.number().int().min(16).max(65_536).optional(),
  interface: z.enum(["nvme", "sata"]).optional(),
  formFactor: z.enum(["m2", "2.5"]).optional(),
});

export const specsSchemas = {
  gpu: gpuSpecsSchema,
  cpu: cpuSpecsSchema,
  ssd: ssdSpecsSchema,
} as const;

export type Specs = Record<string, string | number>;

const upper = (value: string) => value.replace(/\s+/g, " ").trim();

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
  const socket = /\b(AM4|AM5|sTR5|sTRX4|LGA\s?(?:1151|1200|1700|1851|2066))\b/i.exec(text);
  if (socket)
    out.socket = (socket[1] as string)
      .replace(/\s/g, "")
      .replace(/^lga/i, "LGA")
      .replace(/^am/i, "AM");
  const cores = /\b(\d{1,3})\s*(?:c(?:œ|oe|o)urs?|cores?)\b/i.exec(text);
  if (cores) out.cores = Number(cores[1]);
  return out;
}

function ssdSpecs(text: string): Specs {
  const out: Specs = {};
  const capacity = /(\d+(?:[.,]\d+)?)\s*(To|TB|Go|GB)\b/i.exec(text.replace(/ /g, " "));
  if (capacity) {
    const value = Number((capacity[1] as string).replace(",", "."));
    const gb = /^t/i.test(capacity[2] as string) ? value * 1000 : value;
    if (Number.isFinite(gb) && gb >= 16) out.capacityGb = Math.round(gb);
  }
  if (/\bSATA\b|serial ata/i.test(text)) out.interface = "sata";
  else if (/NVMe|PCIe|PCI[- ]?Express|PCI-E/i.test(text)) out.interface = "nvme";
  if (/\bM\.?2\b|22(?:42|60|80)|2230/i.test(text)) out.formFactor = "m2";
  else if (/2[.,]5\s*(?:"|''|”|pouces?|inch|po\b)/i.test(text)) out.formFactor = "2.5";
  return out;
}

const extractors: Record<CategorySlug, (text: string) => Specs> = {
  gpu: gpuSpecs,
  cpu: cpuSpecs,
  ssd: ssdSpecs,
};

export function extractSpecs(category: CategorySlug, ...texts: (string | undefined)[]): Specs {
  const text = texts.filter(Boolean).join(" ; ").replace(/[®™©]/g, " ");
  const raw = extractors[category](text);
  const parsed = specsSchemas[category].safeParse(raw);
  if (parsed.success) return parsed.data as Specs;
  const kept: Specs = {};
  for (const [key, value] of Object.entries(raw)) {
    if (specsSchemas[category].safeParse({ [key]: value }).success) kept[key] = value;
  }
  return kept;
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

export function classifyTitle(title: string): CategorySlug | null {
  if (extractSpecs("gpu", title).chipModel) return "gpu";
  if (extractSpecs("cpu", title).model) return "cpu";
  const capacity = extractSpecs("ssd", title).capacityGb;
  if (
    !capacity ||
    /rpm|barracuda|ironwolf|skyhawk|exos|ultrastar|\bhdd\b|disque dur|3[.,]5/i.test(title)
  ) {
    return null;
  }
  if (/ssd|nvme|m\.?2|sata|pcie/i.test(title)) return "ssd";
  const brand = brandFromTitle(title).toLowerCase();
  return STORAGE_BRANDS.has(brand) || /^(wd|western)/.test(brand) ? "ssd" : null;
}
