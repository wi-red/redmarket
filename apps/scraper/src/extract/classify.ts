import type { MerchantAdapter } from "../adapters/types.ts";
import { detectCondition, isBundleOrComplete } from "./exclusion.ts";
import { type Candidate, type Offer, rawOfferSchema } from "./types.ts";

export type Classified =
  | { kind: "offer"; offer: Offer }
  | { kind: "excluded"; reason: "bundle" }
  | { kind: "invalid" };

export function classifyCandidate(
  adapter: MerchantAdapter,
  candidate: Candidate,
  category?: string,
): Classified {
  const parsed = rawOfferSchema.safeParse(candidate);
  if (!parsed.success) return { kind: "invalid" };
  const offer = parsed.data;
  if (!adapter.hosts.includes(new URL(offer.url).hostname)) return { kind: "invalid" };
  if (isBundleOrComplete(offer.title, category)) return { kind: "excluded", reason: "bundle" };
  const condition = detectCondition(offer.title, offer.url, undefined);
  return {
    kind: "offer",
    offer: { ...offer, condition: offer.condition !== "new" ? offer.condition : condition },
  };
}

export function validateCandidate(
  adapter: MerchantAdapter,
  candidate: Candidate,
  category?: string,
): Offer | null {
  const result = classifyCandidate(adapter, candidate, category);
  return result.kind === "offer" ? result.offer : null;
}
