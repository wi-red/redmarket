import { CONDITION_LABELS } from "@/lib/catalog";

export function ConditionBadge({ condition }: { condition: "new" | "refurbished" | "used" }) {
  if (condition === "new") return null;
  return (
    <span className="ml-2 inline-flex items-center rounded-xs bg-reco-bg px-1.5 py-0.5 align-middle text-xs font-semibold text-reco">
      {CONDITION_LABELS[condition]}
    </span>
  );
}
