"use client";

import { categoriesSchema } from "@/lib/catalog";
import { useApiQuery } from "@/lib/use-api-query";

export function useCategories() {
  return useApiQuery("/api/categories", categoriesSchema);
}
