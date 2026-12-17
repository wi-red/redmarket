import { z } from "zod";
import { type FilterDefinition, filtersFor, OPEN_VALUE, PRICE_BOUNDS_EUR } from "./definitions.ts";
import { MAX_PAGE } from "./schemas.ts";

export const SORTS = ["relevance", "price_asc", "price_desc"] as const;
export type Sort = (typeof SORTS)[number];

export type ParsedList = {
  q?: string;
  category?: string;
  page: number;
  sort: Sort;
  legacy: {
    chip?: string;
    memoryGb?: number;
    socket?: string;
    capacityGb?: number;
    interface?: string;
  };
  choices: Record<string, string[]>;
  ranges: Record<string, { min?: number; max?: number }>;
  booleans: string[];
  priceEur: { min?: number; max?: number };
};

const baseShape = {
  q: z.string().trim().max(100).optional(),
  category: z
    .string()
    .regex(/^[a-z0-9-]{1,50}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(MAX_PAGE).default(1),
  sort: z.enum(SORTS).default("relevance"),
  chip: z.string().trim().min(1).max(40).optional(),
  memoryGb: z.coerce.number().int().min(1).max(256).optional(),
  socket: z.string().trim().min(1).max(20).optional(),
  capacityGb: z.coerce.number().int().min(16).max(65_536).optional(),
  interface: z.enum(["nvme", "sata"]).optional(),
  "min.price": z.coerce.number().int().min(PRICE_BOUNDS_EUR[0]).max(PRICE_BOUNDS_EUR[1]).optional(),
  "max.price": z.coerce.number().int().min(PRICE_BOUNDS_EUR[0]).max(PRICE_BOUNDS_EUR[1]).optional(),
};

function choiceSchema(filter: Extract<FilterDefinition, { kind: "choice" }>) {
  const value = filter.options
    ? z.enum(filter.options.map((option) => option.value) as [string, ...string[]])
    : z.string().regex(OPEN_VALUE);
  return z.array(value).min(1).max(20);
}

function filterShape(filters: FilterDefinition[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const filter of filters) {
    if (filter.kind === "choice") {
      shape[`f.${filter.key}`] = choiceSchema(filter).optional();
    } else if (filter.kind === "range") {
      const number = z.coerce.number().min(filter.bounds[0]).max(filter.bounds[1]).optional();
      shape[`min.${filter.key}`] = number;
      shape[`max.${filter.key}`] = number;
    } else {
      shape[`f.${filter.key}`] = z.literal("true").optional();
    }
  }
  return shape;
}

export function parseListQuery(raw: Record<string, string | string[]>): ParsedList | undefined {
  const category = typeof raw.category === "string" ? raw.category : undefined;
  const filters = filtersFor(category) ?? [];
  const choiceKeys = new Set(
    filters.filter((filter) => filter.kind === "choice").map((filter) => `f.${filter.key}`),
  );
  const prepared: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    prepared[key] = choiceKeys.has(key) && typeof value === "string" ? [value] : value;
  }
  const schema = z.strictObject({ ...baseShape, ...filterShape(filters) });
  const result = schema.safeParse(prepared);
  if (!result.success) return undefined;
  const data = result.data as Record<string, unknown>;

  const choices: Record<string, string[]> = {};
  const ranges: Record<string, { min?: number; max?: number }> = {};
  const booleans: string[] = [];
  for (const filter of filters) {
    if (filter.kind === "choice") {
      const value = data[`f.${filter.key}`] as string[] | undefined;
      if (value) choices[filter.key] = [...new Set(value)];
    } else if (filter.kind === "range") {
      const min = data[`min.${filter.key}`] as number | undefined;
      const max = data[`max.${filter.key}`] as number | undefined;
      if (min !== undefined || max !== undefined) ranges[filter.key] = { min, max };
    } else if (data[`f.${filter.key}`] === "true") {
      booleans.push(filter.key);
    }
  }
  return {
    q: data.q as string | undefined,
    category,
    page: data.page as number,
    sort: data.sort as Sort,
    legacy: {
      chip: data.chip as string | undefined,
      memoryGb: data.memoryGb as number | undefined,
      socket: data.socket as string | undefined,
      capacityGb: data.capacityGb as number | undefined,
      interface: data.interface as string | undefined,
    },
    choices,
    ranges,
    booleans,
    priceEur: {
      min: data["min.price"] as number | undefined,
      max: data["max.price"] as number | undefined,
    },
  };
}
