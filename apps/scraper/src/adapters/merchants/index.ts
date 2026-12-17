import type { MerchantAdapter } from "../types.ts";
import { fodiscount } from "./1fodiscount.ts";
import { alternate } from "./alternate.ts";
import { cdiscount } from "./cdiscount.ts";
import { infomax } from "./infomax.ts";
import { ldlc } from "./ldlc.ts";
import { pc21 } from "./pc21.ts";
import { rueducommerce } from "./rueducommerce.ts";
import { topachat } from "./topachat.ts";

export const merchantAdapters: Record<string, MerchantAdapter> = {
  [ldlc.slug]: ldlc,
  [topachat.slug]: topachat,
  [alternate.slug]: alternate,
  [rueducommerce.slug]: rueducommerce,
  [cdiscount.slug]: cdiscount,
  [infomax.slug]: infomax,
  [fodiscount.slug]: fodiscount,
  [pc21.slug]: pc21,
};
