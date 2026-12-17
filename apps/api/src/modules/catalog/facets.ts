import {
  CATEGORY_DEFINITIONS,
  type CategoryDefinition,
  type FilterDefinition,
  GROUPS,
  type Option,
  PRICE_BOUNDS_EUR,
} from "./definitions.ts";
import type { CatalogRepository } from "./repository.ts";

type FacetOption = { value: string; label: string; count: number };

export type FilterView =
  | { kind: "choice"; key: string; label: string; param: string; options: FacetOption[] }
  | {
      kind: "range";
      key: string;
      label: string;
      unit: string;
      paramMin: string;
      paramMax: string;
      min: number | null;
      max: number | null;
    }
  | { kind: "boolean"; key: string; label: string; param: string; count: number };

const collator = new Intl.Collator("fr", { numeric: true });

function choiceOptions(
  filter: Extract<FilterDefinition, { kind: "choice" }>,
  rows: { value: string; n: number }[],
): FacetOption[] {
  const counts = new Map(rows.map((row) => [row.value, row.n]));
  if (filter.options) {
    return filter.options
      .filter((option: Option) => (counts.get(option.value) ?? 0) > 0)
      .map((option) => ({ ...option, count: counts.get(option.value) as number }));
  }
  const format = filter.format ?? ((value: string) => value);
  return rows
    .filter((row) => row.n > 0)
    .sort((a, b) => collator.compare(a.value, b.value))
    .map((row) => ({ value: row.value, label: format(row.value), count: row.n }));
}

export async function buildFilterViews(
  repository: CatalogRepository,
  slugs: string[],
  filters: FilterDefinition[],
): Promise<FilterView[]> {
  const price = await repository.priceRange(slugs);
  const views: FilterView[] = [
    {
      kind: "range",
      key: "price",
      label: "Prix",
      unit: "€",
      paramMin: "min.price",
      paramMax: "max.price",
      min: price.min === null ? null : Math.floor(price.min / 100),
      max: price.max === null ? null : Math.min(Math.ceil(price.max / 100), PRICE_BOUNDS_EUR[1]),
    },
  ];
  const rest = await Promise.all(
    filters.map(async (filter): Promise<FilterView> => {
      if (filter.kind === "choice") {
        const rows = await repository.choiceFacet(slugs, filter);
        return {
          kind: "choice",
          key: filter.key,
          label: filter.label,
          param: `f.${filter.key}`,
          options: choiceOptions(filter, rows),
        };
      }
      if (filter.kind === "range") {
        const range = await repository.rangeFacet(slugs, filter);
        return {
          kind: "range",
          key: filter.key,
          label: filter.label,
          unit: filter.unit,
          paramMin: `min.${filter.key}`,
          paramMax: `max.${filter.key}`,
          ...range,
        };
      }
      return {
        kind: "boolean",
        key: filter.key,
        label: filter.label,
        param: `f.${filter.key}`,
        count: await repository.booleanFacet(slugs, filter),
      };
    }),
  );
  return [...views, ...rest.filter((view) => view.kind !== "boolean" || view.count > 0)];
}

export async function buildCategories(repository: CatalogRepository) {
  const rows = await repository.categories();
  const items = await Promise.all(
    rows.map(async (row) => {
      const definition: CategoryDefinition | undefined = CATEGORY_DEFINITIONS[row.slug];
      return {
        slug: row.slug,
        name: row.name,
        group: definition?.group ?? null,
        productCount: row.product_count,
        filters: definition
          ? await buildFilterViews(repository, [row.slug], definition.filters)
          : [],
      };
    }),
  );
  return {
    items,
    groups: GROUPS.map((group) => ({
      slug: group.slug,
      name: group.name,
      categories: items.filter((item) => item.group === group.slug).map((item) => item.slug),
    })),
  };
}
