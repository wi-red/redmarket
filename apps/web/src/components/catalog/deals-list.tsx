"use client";

import { ExternalLink as ExternalIcon } from "lucide-react";
import { dealsSchema, formatPrice, relativeDate } from "@/lib/catalog";
import { useApiQuery } from "@/lib/use-api-query";
import { ExternalLink } from "./external-link";
import { PriceTag } from "./price-tag";

export function DealsList() {
  const deals = useApiQuery("/api/deals?limit=12", dealsSchema);

  if (deals.isPending) return <p className="text-sm text-muted">Chargement des bons plans…</p>;
  if (deals.isError) {
    return <p className="text-sm text-muted">Les bons plans sont momentanément indisponibles.</p>;
  }
  if (deals.data.items.length === 0) {
    return (
      <p className="border border-dashed border-line-strong bg-paper px-4 py-6 text-muted">
        Aucun bon plan pour l'instant
      </p>
    );
  }
  return (
    <ul className="border-t border-line">
      {deals.data.items.map((deal) => (
        <li
          key={deal.id}
          className="grid gap-2 border-b border-line bg-paper px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6"
        >
          <div className="min-w-0">
            <p className="line-clamp-2 font-semibold leading-snug">{deal.title}</p>
            <p className="mt-1 text-sm text-muted">{relativeDate(deal.publishedAt)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:justify-end">
            {deal.priceCents === null ? null : (
              <PriceTag label="Prix du bon plan">{formatPrice(deal.priceCents)}</PriceTag>
            )}
            {deal.previousPriceCents === null ? null : (
              <del className="text-sm text-muted tnum">{formatPrice(deal.previousPriceCents)}</del>
            )}
            <ExternalLink
              href={deal.url}
              className="inline-flex items-center gap-1.5 text-sm font-semibold"
            >
              Voir sur {deal.source}
              <ExternalIcon className="size-3.5" aria-hidden="true" />
            </ExternalLink>
          </div>
        </li>
      ))}
    </ul>
  );
}
