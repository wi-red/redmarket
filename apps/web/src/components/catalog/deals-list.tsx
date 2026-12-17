"use client";

import { Card } from "@/components/ui/card";
import { dealsSchema, formatPrice, relativeDate } from "@/lib/catalog";
import { useApiQuery } from "@/lib/use-api-query";
import { ExternalLink } from "./external-link";

export function DealsList() {
  const deals = useApiQuery("/api/deals?limit=12", dealsSchema);

  if (deals.isPending) return <p className="text-sm text-zinc-400">Chargement des bons plans…</p>;
  if (deals.isError) {
    return (
      <p className="text-sm text-zinc-400">Les bons plans sont momentanément indisponibles.</p>
    );
  }
  if (deals.data.items.length === 0) {
    return <p className="text-sm text-zinc-400">Aucun bon plan pour l'instant</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {deals.data.items.map((deal) => (
        <li key={deal.id}>
          <Card className="flex h-full flex-col gap-2 p-4">
            <p className="text-sm font-medium text-zinc-100">{deal.title}</p>
            <div className="flex flex-wrap items-baseline gap-2">
              {deal.priceCents === null ? null : (
                <span className="text-lg font-bold text-zinc-50">
                  {formatPrice(deal.priceCents)}
                </span>
              )}
              {deal.previousPriceCents === null ? null : (
                <del className="text-sm text-zinc-500">{formatPrice(deal.previousPriceCents)}</del>
              )}
            </div>
            <div className="mt-auto flex items-center justify-between text-xs text-zinc-400">
              <span>{relativeDate(deal.publishedAt)}</span>
              <ExternalLink href={deal.url} className="text-sm">
                Voir sur {deal.source}
              </ExternalLink>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
