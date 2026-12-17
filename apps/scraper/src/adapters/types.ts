import type { Candidate, CategorySlug, Identifiers } from "../extract/types.ts";

export type ListPage = { category: CategorySlug; url: string };

export type MerchantAdapter = {
  slug: string;
  origin: string;
  hosts: readonly string[];
  lists: readonly ListPage[];
  skuFromUrl: (url: string) => string | undefined;
  parseList: (html: string) => Candidate[];
  parseDetail: (html: string) => Identifiers;
};
