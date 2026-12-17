"use client";

import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import {
  activeChips,
  apiQuery,
  type CategoriesData,
  formatPrice,
  productListSchema,
  readSearchState,
  type SearchState,
  type SortKey,
  searchHref,
} from "@/lib/catalog";
import { useApiQuery } from "@/lib/use-api-query";
import { useCategories } from "@/lib/use-categories";
import { ConditionBadge } from "./condition-badge";
import { ExternalLink } from "./external-link";
import { FilterPanel } from "./filter-panel";
import { ProductCard } from "./product-card";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "pertinence", label: "Pertinence" },
  { value: "prix-croissant", label: "Prix croissant" },
  { value: "prix-decroissant", label: "Prix décroissant" },
];

function CategoryList({
  data,
  state,
  go,
}: {
  data: CategoriesData;
  state: SearchState;
  go: (patch: Partial<SearchState>) => void;
}) {
  const bySlug = new Map(data.items.map((c) => [c.slug, c]));
  const item = (current: boolean) =>
    `flex min-h-9 w-full items-center justify-between gap-2 text-left ${current ? "font-bold text-ink" : "text-ink"}`;
  return (
    <nav aria-label="Catégories" className="flex flex-col gap-3">
      <button
        type="button"
        aria-current={state.categorie === "" ? "true" : undefined}
        className={item(state.categorie === "")}
        onClick={() => go({ categorie: "", filters: {} })}
      >
        Toutes les catégories
      </button>
      {data.groups.map((group) => (
        <div key={group.slug} className="flex flex-col">
          <p className="border-b border-line pb-1 text-sm font-semibold text-muted">{group.name}</p>
          {group.categories.map((slug) => {
            const category = bySlug.get(slug);
            if (!category) return null;
            const current = state.categorie === slug;
            return (
              <button
                key={slug}
                type="button"
                aria-current={current ? "true" : undefined}
                className={`${item(current)} ${current ? "border-l-4 border-carmin pl-2" : ""}`}
                onClick={() => go({ categorie: slug, filters: {} })}
              >
                <span>{category.name}</span>
                <span className="text-sm font-normal text-muted tnum">{category.productCount}</span>
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const state = readSearchState(params);
  const [panelOpen, setPanelOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const categories = useCategories();
  const category = categories.data?.items.find((c) => c.slug === state.categorie);
  const ready = state.categorie === "" || categories.data !== undefined;
  const results = useApiQuery(
    ready ? `/api/products?${apiQuery(state, category)}` : null,
    productListSchema,
  );

  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanelOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("overflow-hidden");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("overflow-hidden");
    };
  }, [panelOpen]);

  const go = (patch: Partial<SearchState>) =>
    router.push(searchHref({ ...state, page: 1, ...patch }));
  const chips = activeChips(category, state.filters);

  return (
    <div className="grid gap-6 md:grid-cols-[17rem_1fr]">
      <div className="flex flex-col gap-4">
        <Button
          variant="secondary"
          className="md:hidden"
          aria-expanded={panelOpen}
          aria-controls="panneau-filtres"
          onClick={() => setPanelOpen(true)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filtres et catégories{chips.length > 0 ? ` (${chips.length})` : ""}
        </Button>
        <aside
          id="panneau-filtres"
          aria-label="Filtres"
          className={`${panelOpen ? "fixed inset-0 z-40 flex" : "hidden"} flex-col gap-5 overflow-y-auto bg-paper p-4 pb-0 md:sticky md:top-4 md:z-auto md:flex md:max-h-[calc(100dvh-2rem)] md:self-start md:border md:border-line`}
        >
          <div className="flex items-center justify-between md:hidden">
            <p className="font-display text-xl font-extrabold">Filtres</p>
            <Button variant="ghost" onClick={() => setPanelOpen(false)}>
              <X className="size-4" aria-hidden="true" />
              Fermer
            </Button>
          </div>
          {categories.data ? (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                className="flex min-h-11 items-center justify-between border border-line-strong px-3 text-left font-semibold md:hidden"
                aria-expanded={categoriesOpen}
                aria-controls="liste-categories"
                onClick={() => setCategoriesOpen(!categoriesOpen)}
              >
                <span>Catégorie : {category?.name ?? "toutes"}</span>
                <ChevronDown className="size-4" aria-hidden="true" />
              </button>
              <div id="liste-categories" className={categoriesOpen ? "block" : "hidden md:block"}>
                <CategoryList
                  data={categories.data}
                  state={state}
                  go={(patch) => {
                    go(patch);
                    setCategoriesOpen(false);
                  }}
                />
              </div>
            </div>
          ) : categories.isError ? (
            <p className="text-sm text-muted">Filtres indisponibles.</p>
          ) : (
            <p className="text-sm text-muted">Chargement des filtres…</p>
          )}
          {category ? (
            <FilterPanel
              key={category.slug}
              category={category}
              filters={state.filters}
              onChange={(filters) => go({ filters })}
            />
          ) : null}
          <div className="sticky bottom-0 -mx-4 mt-auto border-t border-line bg-paper p-4 md:hidden">
            <Button className="w-full" onClick={() => setPanelOpen(false)}>
              {results.data
                ? `Voir les ${results.data.total} produit${results.data.total > 1 ? "s" : ""}`
                : "Voir les résultats"}
            </Button>
          </div>
        </aside>
      </div>
      <section aria-live="polite" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            {state.q ? `Résultats pour « ${state.q} »` : (category?.name ?? "Tous les produits")}
          </h1>
          <div className="flex items-center gap-2">
            <label htmlFor="tri" className="text-muted">
              Trier par
            </label>
            <Select
              id="tri"
              className="w-auto"
              value={state.tri}
              onChange={(e) => go({ tri: e.target.value as SortKey })}
            >
              {SORTS.map((sort) => (
                <option key={sort.value} value={sort.value}>
                  {sort.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {chips.length > 0 ? (
          <ul aria-label="Filtres actifs" className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <li key={chip.id}>
                <button
                  type="button"
                  aria-label={`Retirer le filtre ${chip.label}`}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xs border border-line-strong bg-paper px-3 text-sm font-semibold text-ink hover:bg-ground"
                  onClick={() => go({ filters: chip.remove })}
                >
                  {chip.label} <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="min-h-9 text-sm font-semibold text-carmin-text underline"
                onClick={() => go({ filters: {} })}
              >
                Tout effacer
              </button>
            </li>
          </ul>
        ) : null}
        {results.isPending ? <p className="text-sm text-muted">Chargement…</p> : null}
        {results.isError ? (
          <p className="text-sm text-muted">La recherche est momentanément indisponible.</p>
        ) : null}
        {results.data ? (
          <>
            <p className="text-sm text-muted">
              {results.data.total} produit{results.data.total > 1 ? "s" : ""}
            </p>
            {results.data.items.length === 0 ? (
              <Card className="text-ink">
                Aucun produit ne correspond à votre recherche. Essayez d'autres mots-clés ou retirez
                des filtres.
              </Card>
            ) : (
              <ul className="border-t border-line">
                {results.data.items.map((product) => (
                  <li key={product.slug} data-testid="product-row">
                    <ProductCard
                      product={product}
                      category={categories.data?.items.find(
                        (c) => c.slug === product.category.slug,
                      )}
                    />
                  </li>
                ))}
              </ul>
            )}
            {results.data.unmatchedOffers.length > 0 ? (
              <div className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-bold">Offres sans fiche produit</h2>
                <ul className="flex flex-col gap-2 text-sm">
                  {results.data.unmatchedOffers.map((offer) => (
                    <li key={offer.url} className="flex flex-wrap justify-between gap-2">
                      <span className="text-ink">
                        {offer.title}
                        <ConditionBadge condition={offer.condition} />
                      </span>
                      <span className="text-muted">
                        {formatPrice(offer.priceCents, offer.currency)} ·{" "}
                        <ExternalLink href={offer.url}>{offer.merchant.name}</ExternalLink>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {results.data.totalPages > 1 ? (
              <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
                {state.page > 1 ? (
                  <Link href={searchHref({ ...state, page: state.page - 1 })} rel="prev">
                    Page précédente
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-muted">
                  Page {results.data.page} sur {results.data.totalPages}
                </span>
                {state.page < results.data.totalPages ? (
                  <Link href={searchHref({ ...state, page: state.page + 1 })} rel="next">
                    Page suivante
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            ) : null}
          </>
        ) : null}
      </section>
    </div>
  );
}
