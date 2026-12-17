"use client";

import { useQuery } from "@tanstack/react-query";
import type { ZodType } from "zod";
import { ApiError, apiGet } from "@/lib/api";

export function useApiQuery<T>(path: string | null, schema: ZodType<T>) {
  return useQuery({
    queryKey: ["api", path],
    enabled: path !== null,
    queryFn: async () => {
      const parsed = schema.safeParse(await apiGet<unknown>(path as string));
      if (!parsed.success) throw new ApiError(502);
      return parsed.data;
    },
  });
}
