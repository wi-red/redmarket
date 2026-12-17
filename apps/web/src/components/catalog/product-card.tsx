import Link from "next/link";
import { type CategoryView, formatPrice, type ProductSummary, specLines } from "@/lib/catalog";
import { PriceBadge } from "./price-badge";
import { PriceTag } from "./price-tag";

export function ProductCard({
  product,
  category,
}: {
  product: ProductSummary;
  category: CategoryView | undefined;
}) {
  const specs = specLines(category, product.specs).slice(0, 4);
  return (
    <div className="relative grid gap-3 border-b border-line bg-paper px-4 py-4 hover:bg-ground sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-base font-semibold leading-snug">
          <Link
            href={`/produit/${encodeURIComponent(product.slug)}`}
            className="text-ink no-underline after:absolute after:inset-0 hover:underline"
          >
            {product.name}
          </Link>
        </h3>
        {specs.length > 0 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted">
            {specs.map((spec) => (
              <li key={spec.label}>
                {spec.label} <span className="font-semibold text-ink">{spec.value}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:min-w-56 sm:flex-col sm:items-end sm:gap-1.5">
        {product.bestPriceCents === null ? (
          <p className="text-sm font-semibold text-muted">Pas d'offre neuve</p>
        ) : (
          <>
            <PriceTag label="Meilleur prix">{formatPrice(product.bestPriceCents)}</PriceTag>
            <p className="text-sm text-muted">
              {product.merchantCount} marchand{product.merchantCount > 1 ? "s" : ""}
            </p>
          </>
        )}
        <PriceBadge indicator={product.priceIndicator} deltaPct={product.deltaPct} />
        {product.bestRefurbishedPriceCents === null ? null : (
          <p className="text-sm font-semibold text-reco">
            Reconditionné dès {formatPrice(product.bestRefurbishedPriceCents)}
          </p>
        )}
      </div>
    </div>
  );
}
