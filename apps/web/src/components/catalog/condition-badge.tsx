import { CONDITION_LABELS } from "@/lib/catalog";

export function ConditionBadge({ condition }: { condition: "new" | "refurbished" | "used" }) {
  if (condition === "new") return null;
  return (
    <span className="ml-2 inline-flex items-center rounded-full border border-sky-700 bg-sky-950 px-2 py-0.5 text-xs font-medium text-sky-200">
      {CONDITION_LABELS[condition]}
    </span>
  );
}
