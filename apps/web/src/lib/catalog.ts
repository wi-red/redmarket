import { z } from "zod";

z.config({ jitless: true });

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

const facetOption = z.object({ value: z.string(), label: z.string(), count: z.number().int() });

const filterSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("choice"),
    key: z.string(),
    label: z.string(),
    param: z.string(),
    options: z.array(facetOption),
  }),
  z.object({
    kind: z.literal("range"),
    key: z.string(),
    label: z.string(),
    unit: z.string(),
    paramMin: z.string(),
    paramMax: z.string(),
    min: z.number().nullable(),
    max: z.number().nullable(),
  }),
  z.object({
    kind: z.literal("boolean"),
    key: z.string(),
    label: z.string(),
    param: z.string(),
    count: z.number().int(),
  }),
]);

export const categoriesSchema = z.object({
  items: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      group: z.string().nullable(),
      productCount: z.number().int(),
      filters: z.array(filterSchema),
    }),
  ),
  groups: z.array(
    z.object({ slug: z.string(), name: z.string(), categories: z.array(z.string()) }),
  ),
});

export type CategoriesData = z.infer<typeof categoriesSchema>;
export type CategoryView = CategoriesData["items"][number];
export type FilterView = CategoryView["filters"][number];

export function specLines(category: CategoryView | undefined, specs: Record<string, unknown>) {
  const lines: { label: string; value: string }[] = [];
  if (!category) return lines;
  for (const filter of category.filters) {
    if (filter.key === "price") continue;
    const raw = specs[filter.key];
    if (raw === undefined || raw === null) continue;
    if (filter.kind === "boolean") {
      if (raw === true) lines.push({ label: filter.label, value: "Oui" });
    } else if (filter.kind === "range") {
      if (typeof raw === "number" && Number.isFinite(raw)) {
        lines.push({ label: filter.label, value: `${raw.toLocaleString("fr-FR")} ${filter.unit}` });
      }
    } else {
      const values = (Array.isArray(raw) ? raw : [raw]).filter(
        (v): v is string | number => typeof v === "string" || typeof v === "number",
      );
      const labels = values.map(
        (v) => filter.options.find((o) => o.value === String(v))?.label ?? String(v),
      );
      if (labels.length > 0) lines.push({ label: filter.label, value: labels.join(", ") });
    }
  }
  return lines;
}

export type SortKey = "pertinence" | "prix-croissant" | "prix-decroissant";
const API_SORT: Record<SortKey, string> = {
  pertinence: "relevance",
  "prix-croissant": "price_asc",
  "prix-decroissant": "price_desc",
};

export type SearchState = {
  q: string;
  categorie: string;
  page: number;
  tri: SortKey;
  filters: Record<string, string[]>;
};

const FILTER_KEY = /^(f|min|max)\.[A-Za-z0-9]{1,40}$/;
const FILTER_VALUE = /^[A-Za-z0-9][A-Za-z0-9 .+\-/×]{0,39}$/;

export function readSearchState(params: URLSearchParams): SearchState {
  const categorie = params.get("categorie") ?? "";
  const page = Number(params.get("page"));
  const tri = params.get("tri") ?? "";
  const filters: Record<string, string[]> = {};
  for (const key of new Set(params.keys())) {
    if (!FILTER_KEY.test(key)) continue;
    const values = params
      .getAll(key)
      .filter((v) => FILTER_VALUE.test(v))
      .slice(0, 20);
    if (values.length > 0) filters[key] = values;
  }
  return {
    q: (params.get("q") ?? "").trim().slice(0, 100),
    categorie: /^[a-z0-9-]{1,50}$/.test(categorie) ? categorie : "",
    page: Number.isInteger(page) && page >= 1 && page <= 50 ? page : 1,
    tri: tri in API_SORT ? (tri as SortKey) : "pertinence",
    filters,
  };
}

export function paramsOf(category: CategoryView | undefined): Set<string> {
  const names = new Set<string>();
  for (const filter of category?.filters ?? []) {
    if (filter.kind === "range") {
      names.add(filter.paramMin);
      names.add(filter.paramMax);
    } else names.add(filter.param);
  }
  return names;
}

export function searchHref(state: Partial<SearchState>): string {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.categorie) params.set("categorie", state.categorie);
  if (state.tri && state.tri !== "pertinence") params.set("tri", state.tri);
  if (state.page && state.page > 1) params.set("page", String(state.page));
  for (const key of Object.keys(state.filters ?? {}).sort()) {
    for (const value of state.filters?.[key] ?? []) params.append(key, value);
  }
  const query = params.toString();
  return query ? `/recherche?${query}` : "/recherche";
}

export function apiQuery(state: SearchState, category: CategoryView | undefined): string {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.categorie) params.set("category", state.categorie);
  params.set("page", String(state.page));
  params.set("sort", API_SORT[state.tri]);
  const valid = paramsOf(category);
  for (const key of Object.keys(state.filters).sort()) {
    if (!valid.has(key)) continue;
    for (const value of state.filters[key] ?? []) params.append(key, value);
  }
  return params.toString();
}

export type Chip = { id: string; label: string; remove: Record<string, string[]> };

export function activeChips(
  category: CategoryView | undefined,
  filters: Record<string, string[]>,
): Chip[] {
  const chips: Chip[] = [];
  const without = (...keys: string[]) =>
    Object.fromEntries(Object.entries(filters).filter(([k]) => !keys.includes(k)));
  for (const filter of category?.filters ?? []) {
    if (filter.kind === "choice") {
      for (const value of filters[filter.param] ?? []) {
        const label = filter.options.find((o) => o.value === value)?.label ?? value;
        chips.push({
          id: `${filter.param}=${value}`,
          label: `${filter.label} : ${label}`,
          remove: {
            ...without(filter.param),
            [filter.param]: (filters[filter.param] ?? []).filter((v) => v !== value),
          },
        });
      }
    } else if (filter.kind === "boolean") {
      if (filters[filter.param]) {
        chips.push({ id: filter.param, label: filter.label, remove: without(filter.param) });
      }
    } else {
      const min = filters[filter.paramMin]?.[0];
      const max = filters[filter.paramMax]?.[0];
      if (min === undefined && max === undefined) continue;
      const range =
        min !== undefined && max !== undefined
          ? `${min} – ${max}`
          : min !== undefined
            ? `dès ${min}`
            : `jusqu'à ${max}`;
      chips.push({
        id: `${filter.key}-range`,
        label: `${filter.label} : ${range} ${filter.unit}`,
        remove: without(filter.paramMin, filter.paramMax),
      });
    }
  }
  return chips.map((chip) => ({
    ...chip,
    remove: Object.fromEntries(Object.entries(chip.remove).filter(([, v]) => v.length > 0)),
  }));
}
