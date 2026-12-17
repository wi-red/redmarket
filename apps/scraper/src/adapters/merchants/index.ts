import type { MerchantAdapter } from "../types.ts";
import { alternate } from "./alternate.ts";
import { ldlc } from "./ldlc.ts";
import { rueducommerce } from "./rueducommerce.ts";
import { topachat } from "./topachat.ts";

export const merchantAdapters: Record<string, MerchantAdapter> = {
  [ldlc.slug]: ldlc,
  [topachat.slug]: topachat,
  [alternate.slug]: alternate,
  [rueducommerce.slug]: rueducommerce,
};
