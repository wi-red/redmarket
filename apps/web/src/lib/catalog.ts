import { z } from "zod";

z.config({ jitless: true });

export const CATEGORIES = [
  { slug: "gpu", name: "Cartes graphiques", description: "RTX, Radeon, Arc" },
  { slug: "cpu", name: "Processeurs", description: "Ryzen, Core, Core Ultra" },
  { slug: "ssd", name: "SSD", description: "NVMe et SATA" },
] as const;

const indicator = z.enum(["good", "normal", "high", "unknown"]);
const availability = z.enum(["in_stock", "out_of_stock", "preorder", "unknown"]);
const currency = z.string().regex(/^[A-Z]{3}$/);
const condition = z.enum(["new", "refurbished", "used"]);
const merchant = z.object({ slug: z.string(), name: z.string() });

const productBase = {
  slug: z.string(),
  name: z.string(),
  category: z.object({ slug: z.string(), name: z.string() }),
  specs: z.record(z.string(), z.unknown()),
  bestPriceCents: z.number().int().nullable(),
  bestRefurbishedPriceCents: z.number().int().nullable(),
  priceIndicator: indicator,
  deltaPct: z.number().nullable(),
};

export const productListSchema = z.object({
  items: z.array(z.object({ ...productBase, merchantCount: z.number().int() })),
  unmatchedOffers: z.array(
    z.object({
      title: z.string(),
      merchant,
      priceCents: z.number().int(),
      currency,
      condition,
      url: z.string(),
    }),
  ),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export const productDetailSchema = z.object({
  ...productBase,
  currency,
  offers: z.array(
    z.object({
      merchant,
      priceCents: z.number().int(),
      currency,
      availability,
      condition,
      url: z.string(),
      lastSeenAt: z.string(),
    }),
  ),
  history: z.array(
    z.object({ day: z.string(), merchant: z.string(), priceCents: z.number().int() }),
  ),
});

export const dealsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      priceCents: z.number().int().nullable(),
      previousPriceCents: z.number().int().nullable(),
      url: z.string(),
      source: z.string(),
      publishedAt: z.string(),
    }),
  ),
});

export type ProductList = z.infer<typeof productListSchema>;
export type ProductSummary = ProductList["items"][number];
export type ProductDetail = z.infer<typeof productDetailSchema>;
export type Offer = ProductDetail["offers"][number];
export type Indicator = z.infer<typeof indicator>;

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9.-]*$/;

export function formatPrice(cents: number, code = "EUR"): string {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: code }).format(cents / 100);
}

export function formatPercent(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

export function relativeDate(iso: string, now = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const diff = time - now;
  const formatter = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(diff) >= size) return formatter.format(Math.round(diff / size), unit);
  }
  return "à l'instant";
}

export function shortDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function safeExternalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const str = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

function capacity(gb: number): string {
  return gb >= 1000 ? `${(gb / 1000).toLocaleString("fr-FR")} To` : `${gb} Go`;
}

const FORM_FACTORS: Record<string, string> = { m2: "M.2", "2.5": "2,5 pouces" };

export function specEntries(categorySlug: string, specs: Record<string, unknown>) {
  const entries: { label: string; value: string }[] = [];
  const add = (label: string, value: string | null) => {
    if (value) entries.push({ label, value });
  };
  if (categorySlug === "gpu") {
    add("Puce", str(specs.chipModel));
    const memory = num(specs.memoryGb);
    add("Mémoire", memory === null ? null : `${memory} Go`);
  } else if (categorySlug === "cpu") {
    add("Modèle", str(specs.model));
    add("Socket", str(specs.socket));
    const cores = num(specs.cores);
    add("Cœurs", cores === null ? null : String(cores));
  } else if (categorySlug === "ssd") {
    const size = num(specs.capacityGb);
    add("Capacité", size === null ? null : capacity(size));
    const iface = str(specs.interface);
    add("Interface", iface === null ? null : iface.toUpperCase().replace("NVME", "NVMe"));
    const factor = str(specs.formFactor);
    add("Format", factor === null ? null : (FORM_FACTORS[factor] ?? null));
  }
  return entries;
}

export const CONDITION_LABELS: Record<"refurbished" | "used", string> = {
  refurbished: "Reconditionné",
  used: "Occasion",
};

export const AVAILABILITY_LABELS: Record<z.infer<typeof availability>, string> = {
  in_stock: "En stock",
  out_of_stock: "Rupture",
  preorder: "Précommande",
  unknown: "Disponibilité inconnue",
};

export type SearchParamsState = {
  q: string;
  categorie: string;
  page: number;
  puce: string;
  memoire: string;
  socket: string;
  capacite: string;
  interface: string;
};

const digits = z.string().regex(/^\d{1,6}$/);

export function readSearchState(params: URLSearchParams): SearchParamsState {
  const get = (name: string) => params.get(name) ?? "";
  const categorie = get("categorie");
  const page = Number(get("page"));
  const iface = get("interface");
  return {
    q: get("q").trim().slice(0, 100),
    categorie: CATEGORIES.some((c) => c.slug === categorie) ? categorie : "",
    page: Number.isInteger(page) && page >= 1 && page <= 50 ? page : 1,
    puce: get("puce").trim().slice(0, 40),
    memoire: digits.safeParse(get("memoire")).success ? get("memoire") : "",
    socket: /^[A-Za-z0-9]{3,20}$/.test(get("socket")) ? get("socket") : "",
    capacite: digits.safeParse(get("capacite")).success ? get("capacite") : "",
    interface: iface === "nvme" || iface === "sata" ? iface : "",
  };
}

export function searchHref(state: Partial<SearchParamsState>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(state)) {
    if (value === "" || value === undefined || (key === "page" && value === 1)) continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/recherche?${query}` : "/recherche";
}

export function apiQuery(state: SearchParamsState): string {
  const params = new URLSearchParams();
  const set = (key: string, value: string | number) => {
    if (value !== "") params.set(key, String(value));
  };
  set("q", state.q);
  set("category", state.categorie);
  set("page", state.page);
  if (state.categorie === "gpu") {
    set("chip", state.puce);
    set("memoryGb", state.memoire);
  }
  if (state.categorie === "cpu") set("socket", state.socket);
  if (state.categorie === "ssd") {
    set("capacityGb", state.capacite);
    set("interface", state.interface);
  }
  return params.toString();
}
