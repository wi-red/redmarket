import Link from "next/link";
import { Card } from "@/components/ui/card";
import { type CategoryView, formatPrice, type ProductSummary, specLines } from "@/lib/catalog";
import { PriceBadge } from "./price-badge";

export function ProductCard({
  product,
  category,
}: {
  product: ProductSummary;
  category: CategoryView | undefined;
}) {
  const specs = specLines(category, product.specs).slice(0, 4);
  return (
    <Card className="flex w-full flex-col gap-3 p-4">
      <p className="text-xs uppercase tracking-wide text-zinc-500">{product.category.name}</p>
      <h3 className="text-base font-semibold text-zinc-50">
        <Link href={`/produit/${encodeURIComponent(product.slug)}`}>{product.name}</Link>
      </h3>
      {specs.length > 0 ? (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-zinc-400">
          {specs.map((spec) => (
            <li key={spec.label}>
              {spec.label} : <span className="text-zinc-200">{spec.value}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-auto flex flex-wrap items-end justify-between gap-2">
        <div>
          {product.bestPriceCents === null ? (
            <p className="text-sm text-zinc-400">Pas d'offre neuve</p>
          ) : (
            <>
              <p className="text-xl font-bold text-zinc-50">
                {formatPrice(product.bestPriceCents)}
              </p>
              <p className="text-xs text-zinc-400">
                {product.merchantCount} marchand{product.merchantCount > 1 ? "s" : ""}
              </p>
            </>
          )}
          {product.bestRefurbishedPriceCents === null ? null : (
            <p className="text-xs text-sky-300">
              Reconditionné dès {formatPrice(product.bestRefurbishedPriceCents)}
            </p>
          )}
        </div>
        <PriceBadge indicator={product.priceIndicator} deltaPct={product.deltaPct} />
      </div>
    </Card>
  );
}
