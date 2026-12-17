"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  apiQuery,
  CATEGORIES,
  formatPrice,
  productListSchema,
  readSearchState,
  type SearchParamsState,
  searchHref,
} from "@/lib/catalog";
import { useApiQuery } from "@/lib/use-api-query";
import { ConditionBadge } from "./condition-badge";
import { ExternalLink } from "./external-link";
import { ProductCard } from "./product-card";

const MEMORY = ["8", "12", "16", "24"];
const SOCKETS = ["AM4", "AM5", "LGA1700", "LGA1851"];
const CAPACITIES = ["500", "1000", "2000", "4000"];

function FilterField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-zinc-200">
        {label}
      </label>
      {children}
    </div>
  );
}

function Filters({
  state,
  go,
}: {
  state: SearchParamsState;
  go: (patch: Partial<SearchParamsState>) => void;
}) {
  const [chip, setChip] = useState(state.puce);
  const commitChip = () => {
    if (chip.trim() !== state.puce) go({ puce: chip.trim() });
  };
  return (
    <aside aria-label="Filtres" className="flex flex-col gap-4">
      <FilterField id="f-categorie" label="Catégorie">
        <Select
          id="f-categorie"
          value={state.categorie}
          onChange={(e) =>
            go({
              categorie: e.target.value,
              puce: "",
              memoire: "",
              socket: "",
              capacite: "",
              interface: "",
            })
          }
        >
          <option value="">Toutes</option>
          {CATEGORIES.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
      </FilterField>
      {state.categorie === "gpu" ? (
        <>
          <FilterField id="f-puce" label="Puce (ex. RTX 5070)">
            <Input
              id="f-puce"
              value={chip}
              maxLength={40}
              onChange={(e) => setChip(e.target.value)}
              onBlur={commitChip}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitChip();
              }}
            />
          </FilterField>
          <FilterField id="f-memoire" label="Mémoire minimale">
            <Select
              id="f-memoire"
              value={state.memoire}
              onChange={(e) => go({ memoire: e.target.value })}
            >
              <option value="">Peu importe</option>
              {MEMORY.map((gb) => (
                <option key={gb} value={gb}>
                  {gb} Go
                </option>
              ))}
            </Select>
          </FilterField>
        </>
      ) : null}
      {state.categorie === "cpu" ? (
        <FilterField id="f-socket" label="Socket">
          <Select
            id="f-socket"
            value={state.socket}
            onChange={(e) => go({ socket: e.target.value })}
          >
            <option value="">Tous</option>
            {SOCKETS.map((socket) => (
              <option key={socket} value={socket}>
                {socket}
              </option>
            ))}
          </Select>
        </FilterField>
      ) : null}
      {state.categorie === "ssd" ? (
        <>
          <FilterField id="f-capacite" label="Capacité minimale">
            <Select
              id="f-capacite"
              value={state.capacite}
              onChange={(e) => go({ capacite: e.target.value })}
            >
              <option value="">Peu importe</option>
              {CAPACITIES.map((gb) => (
                <option key={gb} value={gb}>
                  {Number(gb) >= 1000 ? `${Number(gb) / 1000} To` : `${gb} Go`}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField id="f-interface" label="Interface">
            <Select
              id="f-interface"
              value={state.interface}
              onChange={(e) => go({ interface: e.target.value })}
            >
              <option value="">Toutes</option>
              <option value="nvme">NVMe</option>
              <option value="sata">SATA</option>
            </Select>
          </FilterField>
        </>
      ) : null}
    </aside>
  );
}

export function SearchView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const state = readSearchState(params);
  const results = useApiQuery(`/api/products?${apiQuery(state)}`, productListSchema);

  const go = (patch: Partial<SearchParamsState>) =>
    router.push(searchHref({ ...state, page: 1, ...patch }));

  return (
    <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
      <Filters key={`${pathname}-${state.categorie}-${state.puce}`} state={state} go={go} />
      <section aria-live="polite" className="flex flex-col gap-4">
        <h1 className="text-xl font-bold text-zinc-50">
          {state.q ? `Résultats pour « ${state.q} »` : "Tous les produits"}
        </h1>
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
                    <ProductCard product={product} />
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
