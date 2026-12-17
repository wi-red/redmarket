import type { Detail } from "../extract/detail.ts";
import type { Candidate, CategorySlug } from "../extract/types.ts";

export type ListPage = { category: CategorySlug; url: string };

export type MerchantAdapter = {
  slug: string;
  origin: string;
  hosts: readonly string[];
  lists: readonly ListPage[];
  skuFromUrl: (url: string) => string | undefined;
  parseList: (html: string) => Candidate[];
  requiresDetail?: boolean;
  parseDetail: (html: string) => Detail;
};
