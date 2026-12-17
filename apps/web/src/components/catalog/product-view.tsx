"use client";

import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import {
  AVAILABILITY_LABELS,
  formatPrice,
  productDetailSchema,
  relativeDate,
  SLUG_PATTERN,
  specLines,
} from "@/lib/catalog";
import { useApiQuery } from "@/lib/use-api-query";
import { useCategories } from "@/lib/use-categories";
import { ConditionBadge } from "./condition-badge";
import { ExternalLink } from "./external-link";
import { PriceBadge } from "./price-badge";
import { PriceChart } from "./price-chart";

function NotFoundCard() {
  return (
    <Card className="mx-auto flex max-w-md flex-col gap-3">
      <CardTitle>Produit introuvable</CardTitle>
      <p className="text-sm text-zinc-400">Ce produit n'existe pas ou n'est plus suivi.</p>
      <Link href="/">Retour à l'accueil</Link>
    </Card>
  );
}

export function ProductView({ slug }: { slug: string }) {
  const valid = SLUG_PATTERN.test(slug) && slug.length <= 200;
  const categories = useCategories();
  const product = useApiQuery(
    valid ? `/api/products/${encodeURIComponent(slug)}` : null,
    productDetailSchema,
  );

  if (!valid) return <NotFoundCard />;
  if (product.isPending) return <p className="text-sm text-zinc-400">Chargement…</p>;
  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) {
      return <NotFoundCard />;
    }
    return (
      <Card className="mx-auto flex max-w-md flex-col gap-3">
        <CardTitle>Produit indisponible</CardTitle>
        <p className="text-sm text-zinc-400">Réessayez dans quelques instants.</p>
      </Card>
    );
  }

  const data = product.data;
  const specs = specLines(
    categories.data?.items.find((c) => c.slug === data.category.slug),
    data.specs,
  );
  const offers = data.offers;
  const merchants = Object.fromEntries(data.offers.map((o) => [o.merchant.slug, o.merchant.name]));

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Fil d'Ariane" className="text-sm text-zinc-400">
        <Link href={`/recherche?categorie=${encodeURIComponent(data.category.slug)}`}>
          {data.category.name}
        </Link>
      </nav>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold text-zinc-50">{data.name}</h1>
          {specs.length > 0 ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {specs.map((spec) => (
                <div key={spec.label} className="contents">
                  <dt className="text-zinc-400">{spec.label}</dt>
                  <dd className="text-zinc-100">{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        <Card className="flex flex-col gap-2 p-4 md:min-w-64">
          <p className="text-sm text-zinc-400">Meilleur prix</p>
          {data.bestPriceCents === null ? (
            <p className="text-sm text-zinc-300">Pas d'offre neuve</p>
          ) : (
            <p className="text-3xl font-bold text-zinc-50">
              {formatPrice(data.bestPriceCents, data.currency)}
            </p>
          )}
          {data.bestRefurbishedPriceCents === null ? null : (
            <p className="text-sm text-sky-300">
              Reconditionné dès {formatPrice(data.bestRefurbishedPriceCents, data.currency)}
            </p>
          )}
          {data.priceIndicator === "unknown" ? (
            data.bestPriceCents === null ? null : (
              <p className="text-sm text-zinc-400">Historique en cours de constitution</p>
            )
          ) : (
            <PriceBadge indicator={data.priceIndicator} deltaPct={data.deltaPct} withDelta />
          )}
        </Card>
      </div>

      <section aria-labelledby="offres" className="flex flex-col gap-3">
        <h2 id="offres" className="text-lg font-semibold text-zinc-50">
          Offres
        </h2>
        {offers.length === 0 ? (
          <p className="text-sm text-zinc-400">Aucune offre pour ce produit.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className="text-zinc-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">Marchand</th>
                  <th className="py-2 pr-4 font-medium">Prix</th>
                  <th className="py-2 pr-4 font-medium">Disponibilité</th>
                  <th className="py-2 pr-4 font-medium">Mise à jour</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Lien</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr
                    key={`${offer.merchant.slug}-${offer.url}`}
                    className="border-t border-zinc-800"
                  >
                    <td className="py-2 pr-4 text-zinc-100">
                      {offer.merchant.name}
                      <ConditionBadge condition={offer.condition} />
                    </td>
                    <td className="py-2 pr-4 font-semibold text-zinc-50">
                      {formatPrice(offer.priceCents, offer.currency)}
                    </td>
                    <td className="py-2 pr-4 text-zinc-300">
                      {AVAILABILITY_LABELS[offer.availability]}
                    </td>
                    <td className="py-2 pr-4 text-zinc-400">{relativeDate(offer.lastSeenAt)}</td>
                    <td className="py-2">
                      <ExternalLink
                        href={offer.url}
                        className="inline-flex h-9 items-center rounded-md bg-red-600 px-3 text-sm font-medium text-white no-underline hover:bg-red-500"
                      >
                        Voir chez {offer.merchant.name}
                      </ExternalLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="historique" className="flex flex-col gap-3">
        <h2 id="historique" className="text-lg font-semibold text-zinc-50">
          Historique sur 30 jours
        </h2>
        <PriceChart history={data.history} merchants={merchants} currency={data.currency} />
      </section>
    </div>
  );
}
