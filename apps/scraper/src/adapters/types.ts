import type { Detail } from "../extract/detail.ts";
import type { Candidate, ListCategory } from "../extract/types.ts";

export type ListPage = { category: ListCategory; url: string };

export type MerchantAdapter = {
  slug: string;
  origin: string;
  hosts: readonly string[];
  lists: readonly ListPage[];
  skuFromUrl: (url: string) => string | undefined;
  parseList: (html: string, category?: ListCategory) => Candidate[];
  requiresDetail?: boolean;
  paginated?: boolean;
  nextPage?: (html: string, currentUrl: string) => string | null;
  parseDetail: (html: string) => Detail;
};
