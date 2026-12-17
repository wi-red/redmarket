import type { CategorySlug } from "../extract/types.ts";
import { brandFromTitle, extractSpecs } from "./specs.ts";

export function crossKey(category: CategorySlug, title: string, subtitle?: string): string | null {
  const specs = extractSpecs(category, title, subtitle);
  const brand = brandFromTitle(title).toLowerCase();
  if (category === "gpu") {
    return specs.chipModel ? `gpu|${brand}|${specs.chipModel}|${specs.memoryGb ?? ""}` : null;
  }
  if (category === "cpu") return specs.model ? `cpu|${specs.model}` : null;
  return specs.capacityGb ? `ssd|${brand}|${specs.capacityGb}|${specs.interface ?? ""}` : null;
}
