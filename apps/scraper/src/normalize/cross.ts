import type { CategorySlug } from "../extract/types.ts";
import { brandFromTitle, extractSpecs } from "./specs.ts";

export const CROSS_CATEGORIES = ["gpu", "cpu", "ssd-nvme", "ssd-sata"] as const;

export function crossKey(category: CategorySlug, title: string, subtitle?: string): string | null {
  const specs = extractSpecs(category, title, subtitle);
  const brand = brandFromTitle(title).toLowerCase();
  if (category === "gpu") {
    return specs.chipModel ? `gpu|${brand}|${specs.chipModel}|${specs.memoryGb ?? ""}` : null;
  }
  if (category === "cpu") return specs.model ? `cpu|${specs.model}` : null;
  if (category === "ssd-nvme" || category === "ssd-sata") {
    return specs.capacityGb ? `ssd|${brand}|${specs.capacityGb}|${specs.interface ?? ""}` : null;
  }
  return null;
}
