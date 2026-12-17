"use client";

import { ExternalLink as ExternalIcon } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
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
import { PriceTag } from "./price-tag";

function NotFoundCard() {
  return (
    <Card className="mx-auto flex w-full max-w-md flex-col gap-3 p-6">
      <h1 className="font-display text-2xl font-extrabold">Produit introuvable</h1>
      <p className="text-muted">Ce produit n'existe pas ou n'est plus suivi.</p>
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
  if (product.isPending) return <p className="text-sm text-muted">Chargement…</p>;
  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) {
      return <NotFoundCard />;
    }
    return (
      <Card className="mx-auto flex w-full max-w-md flex-col gap-3 p-6">
        <h1 className="font-display text-2xl font-extrabold">Produit indisponible</h1>
        <p className="text-muted">Réessayez dans quelques instants.</p>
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
    <div className="flex flex-col gap-8">
      <nav aria-label="Fil d'Ariane" className="text-sm">
        <Link href={`/recherche?categorie=${encodeURIComponent(data.category.slug)}`}>
          {data.category.name}
        </Link>
      </nav>
      <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
        <div className="flex flex-col gap-4">
          <h1 className="max-w-[28ch] font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {data.name}
          </h1>
          {specs.length > 0 ? (
            <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 border-t border-line">
              {specs.map((spec) => (
                <div
                  key={spec.label}
                  className="col-span-2 grid grid-cols-subgrid border-b border-line py-2"
                >
                  <dt className="text-muted">{spec.label}</dt>
                  <dd className="font-semibold">{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        <section
          aria-label="Meilleur prix"
          className="flex flex-col items-start gap-3 border border-line bg-paper p-5 lg:min-w-72"
        >
          <p className="text-sm font-semibold text-muted">Meilleur prix</p>
          {data.bestPriceCents === null ? (
            <p className="font-semibold">Pas d'offre neuve</p>
          ) : (
            <PriceTag label="Meilleur prix neuf" size="lg" swing>
              {formatPrice(data.bestPriceCents, data.currency)}
            </PriceTag>
          )}
          {data.bestRefurbishedPriceCents === null ? null : (
            <p className="font-semibold text-reco">
              Reconditionné dès {formatPrice(data.bestRefurbishedPriceCents, data.currency)}
            </p>
          )}
          {data.priceIndicator === "unknown" ? (
            data.bestPriceCents === null ? null : (
              <p className="text-sm text-muted">Historique en cours de constitution</p>
            )
          ) : (
            <PriceBadge indicator={data.priceIndicator} deltaPct={data.deltaPct} withDelta />
          )}
        </section>
      </div>

      <section aria-labelledby="offres" className="flex flex-col gap-3">
        <h2 id="offres" className="font-display text-2xl font-extrabold tracking-tight">
          Offres
        </h2>
        {offers.length === 0 ? (
          <p className="text-muted">Aucune offre pour ce produit.</p>
        ) : (
          <table className="w-full border-t border-line bg-paper text-left">
            <thead className="sr-only sm:not-sr-only">
              <tr className="text-sm text-muted">
                <th scope="col" className="px-3 py-2 font-semibold">
                  Marchand
                </th>
                <th scope="col" className="hidden px-3 py-2 font-semibold sm:table-cell">
                  Disponibilité
                </th>
                <th scope="col" className="hidden px-3 py-2 font-semibold sm:table-cell">
                  Mise à jour
                </th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  Prix
                </th>
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Lien</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {offers.map((offer) => (
                <tr key={`${offer.merchant.slug}-${offer.url}`} className="border-t border-line">
                  <td className="px-3 py-3">
                    <span className="font-semibold">{offer.merchant.name}</span>
                    <ConditionBadge condition={offer.condition} />
                    <span className="mt-0.5 block text-sm text-muted sm:hidden">
                      {AVAILABILITY_LABELS[offer.availability]}, {relativeDate(offer.lastSeenAt)}
                    </span>
                  </td>
                  <td className="hidden px-3 py-3 sm:table-cell">
                    {AVAILABILITY_LABELS[offer.availability]}
                  </td>
                  <td className="hidden px-3 py-3 text-muted sm:table-cell">
                    {relativeDate(offer.lastSeenAt)}
                  </td>
                  <td className="px-3 py-3 text-right font-display text-xl font-extrabold tnum">
                    {formatPrice(offer.priceCents, offer.currency)}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <ExternalLink
                      href={offer.url}
                      label={`Voir chez ${offer.merchant.name}`}
                      className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xs bg-carmin px-3 text-sm font-semibold text-on-carmin no-underline hover:brightness-110 hover:no-underline sm:h-10"
                    >
                      <span className="sm:hidden">Voir l'offre</span>
                      <span className="hidden sm:inline">Voir chez {offer.merchant.name}</span>
                      <ExternalIcon className="size-3.5" aria-hidden="true" />
                    </ExternalLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="historique" className="flex flex-col gap-3">
        <h2 id="historique" className="font-display text-2xl font-extrabold tracking-tight">
          Historique sur 30 jours
        </h2>
        <PriceChart history={data.history} merchants={merchants} currency={data.currency} />
      </section>
    </div>
  );
}
