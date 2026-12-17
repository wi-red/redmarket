import { formatPercent, type Indicator } from "@/lib/catalog";
import { cn } from "@/lib/cn";

const LABELS: Record<Exclude<Indicator, "unknown">, { text: string; className: string }> = {
  good: { text: "Bon prix", className: "border-emerald-700 bg-emerald-950 text-emerald-200" },
  normal: { text: "Prix normal", className: "border-zinc-600 bg-zinc-800 text-zinc-200" },
  high: { text: "Prix élevé", className: "border-amber-700 bg-amber-950 text-amber-200" },
};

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
  const label = LABELS[indicator];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        label.className,
      )}
    >
      {label.text}
      {withDelta && deltaPct !== null ? ` (${formatPercent(deltaPct)} vs moyenne 30 j)` : ""}
    </span>
  );
}
