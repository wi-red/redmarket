"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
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
  return (
    <nav aria-label="Catégories" className="flex flex-col gap-3">
      <button
        type="button"
        aria-current={state.categorie === "" ? "true" : undefined}
        className={`w-fit text-left text-sm ${state.categorie === "" ? "font-semibold text-zinc-50" : "text-zinc-300"}`}
        onClick={() => go({ categorie: "", filters: {} })}
      >
        Toutes les catégories
      </button>
      {data.groups.map((group) => (
        <div key={group.slug} className="flex flex-col gap-1">
          <p className="text-xs uppercase tracking-wide text-zinc-500">{group.name}</p>
          {group.categories.map((slug) => {
            const category = bySlug.get(slug);
            if (!category) return null;
            const current = state.categorie === slug;
            return (
              <button
                key={slug}
                type="button"
                aria-current={current ? "true" : undefined}
                className={`w-fit text-left text-sm ${current ? "font-semibold text-zinc-50" : "text-zinc-300"}`}
                onClick={() => go({ categorie: slug, filters: {} })}
              >
                {category.name} <span className="text-zinc-500">({category.productCount})</span>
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
  const categories = useCategories();
  const category = categories.data?.items.find((c) => c.slug === state.categorie);
  const ready = state.categorie === "" || categories.data !== undefined;
  const results = useApiQuery(
    ready ? `/api/products?${apiQuery(state, category)}` : null,
    productListSchema,
  );

  const go = (patch: Partial<SearchState>) =>
    router.push(searchHref({ ...state, page: 1, ...patch }));
  const chips = activeChips(category, state.filters);

  return (
    <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
      <div className="flex flex-col gap-4">
        <Button
          variant="secondary"
          className="md:hidden"
          aria-expanded={panelOpen}
          aria-controls="panneau-filtres"
          onClick={() => setPanelOpen(!panelOpen)}
        >
          {panelOpen ? "Masquer les filtres" : "Filtres et catégories"}
          {chips.length > 0 ? ` (${chips.length})` : ""}
        </Button>
        <aside
          id="panneau-filtres"
          aria-label="Filtres"
          className={`${panelOpen ? "flex" : "hidden"} flex-col gap-6 md:flex`}
        >
          {categories.data ? (
            <CategoryList data={categories.data} state={state} go={go} />
          ) : categories.isError ? (
            <p className="text-sm text-zinc-400">Filtres indisponibles.</p>
          ) : (
            <p className="text-sm text-zinc-400">Chargement des filtres…</p>
          )}
          {category ? (
            <FilterPanel
              key={category.slug}
              category={category}
              filters={state.filters}
              onChange={(filters) => go({ filters })}
            />
          ) : null}
        </aside>
      </div>
      <section aria-live="polite" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-zinc-50">
            {state.q ? `Résultats pour « ${state.q} »` : (category?.name ?? "Tous les produits")}
          </h1>
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="tri" className="text-zinc-400">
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
                  className="inline-flex items-center gap-1 rounded-full border border-zinc-600 bg-zinc-800 px-3 py-1 text-xs text-zinc-100 hover:bg-zinc-700"
                  onClick={() => go({ filters: chip.remove })}
                >
                  {chip.label} <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="text-sm text-red-400 underline"
                onClick={() => go({ filters: {} })}
              >
                Tout effacer
              </button>
            </li>
          </ul>
        ) : null}
        {results.isPending ? <p className="text-sm text-zinc-400">Chargement…</p> : null}
        {results.isError ? (
          <p className="text-sm text-zinc-400">La recherche est momentanément indisponible.</p>
        ) : null}
        {results.data ? (
          <>
            <p className="text-sm text-zinc-400">
              {results.data.total} produit{results.data.total > 1 ? "s" : ""}
            </p>
            {results.data.items.length === 0 ? (
              <Card className="text-sm text-zinc-300">
                Aucun produit ne correspond à votre recherche. Essayez d'autres mots-clés ou retirez
                des filtres.
              </Card>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.data.items.map((product) => (
                  <li key={product.slug} className="flex">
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
                <h2 className="text-base font-semibold text-zinc-50">Offres sans fiche produit</h2>
                <ul className="flex flex-col gap-2 text-sm">
                  {results.data.unmatchedOffers.map((offer) => (
                    <li key={offer.url} className="flex flex-wrap justify-between gap-2">
                      <span className="text-zinc-200">
                        {offer.title}
                        <ConditionBadge condition={offer.condition} />
                      </span>
                      <span className="text-zinc-400">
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
                <span className="text-zinc-400">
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
