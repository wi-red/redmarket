import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { formatPercent, type Indicator } from "@/lib/catalog";
import { cn } from "@/lib/cn";

const LABELS = {
  good: { text: "Bon prix", className: "bg-good-bg text-good", Icon: TrendingDown },
  normal: { text: "Prix normal", className: "bg-ground text-ink", Icon: Minus },
  high: { text: "Prix élevé", className: "bg-high-bg text-high", Icon: TrendingUp },
} as const;

export function PriceBadge({
  indicator,
  deltaPct,
  withDelta = false,
}: {
  indicator: Indicator;
  deltaPct: number | null;
  withDelta?: boolean;
}) {
  if (indicator === "unknown") return null;
  const { text, className, Icon } = LABELS[indicator];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xs px-2 py-1 text-sm font-semibold",
        className,
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
      {text}
      {withDelta && deltaPct !== null ? ` (${formatPercent(deltaPct)} vs moyenne 30 j)` : ""}
    </span>
  );
}
