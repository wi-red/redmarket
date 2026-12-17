import type { Database } from "@redmarket/db";
import type { SafeClient } from "@redmarket/net";
import type { MerchantAdapter } from "../adapters/types.ts";
import { detectEmptyPageChallenge } from "../block.ts";
import { type Candidate, type CategorySlug, type Offer, rawOfferSchema } from "../extract/types.ts";
import { createPoliteFetcher } from "../fetcher.ts";
import { crossKey } from "../normalize/cross.ts";
import { extractSpecs } from "../normalize/specs.ts";
import {
  categoryIds,
  linkOffer,
  loadMerchant,
  noteUnmatched,
  type Resolution,
  recomputeStats,
  resolveProduct,
  reviewedOfferIds,
  setMerchantStatus,
  titlesOfOtherMerchants,
  upsertOffers,
} from "../store/catalog.ts";

export type Logger = {
  info: (data: object, message: string) => void;
  error: (data: object, message: string) => void;
};

export type MerchantRunOptions = {
  db: Database;
  client: SafeClient;
  log: Logger;
  spacingMs: number;
  budget: number;
  sleep?: (ms: number) => Promise<void>;
};

export type MerchantSummary = {
  merchant: string;
  status: "ok" | "blocked" | "error" | "skipped";
  reason?: string;
  requests: number;
  offers: number;
  inserted: number;
  invalid: number;
  matched: number;
  detailPages: number;
};

type Seen = { category: CategorySlug; offer: Offer; offerId: string };

export function validateCandidate(adapter: MerchantAdapter, candidate: Candidate): Offer | null {
  const parsed = rawOfferSchema.safeParse(candidate);
  if (!parsed.success) return null;
  const host = new URL(parsed.data.url).hostname;
  if (!adapter.hosts.includes(host)) return null;
  return parsed.data;
}

export async function runMerchant(
  adapter: MerchantAdapter,
  options: MerchantRunOptions,
): Promise<MerchantSummary> {
  const { db, log } = options;
  const summary: MerchantSummary = {
    merchant: adapter.slug,
    status: "ok",
    requests: 0,
    offers: 0,
    inserted: 0,
    invalid: 0,
    matched: 0,
    detailPages: 0,
  };
  const row = await loadMerchant(db, adapter.slug);
  if (!row?.enabled || row.status === "disabled") {
    return { ...summary, status: "skipped", reason: row ? "désactivé" : "marchand inconnu" };
  }
  const categories = await categoryIds(db);
  const fetcher = createPoliteFetcher({
    client: options.client,
    origin: adapter.origin,
    spacingMs: options.spacingMs,
    budget: options.budget,
    sleep: options.sleep,
  });

  const block = async (reason: string): Promise<MerchantSummary> => {
    await setMerchantStatus(db, row.id, { status: "disabled", lastError: `bloqué : ${reason}` });
    log.error({ merchant: adapter.slug, reason }, "marchand désactivé");
    return { ...summary, status: "blocked", reason, requests: fetcher.requestsUsed() };
  };

  const affected: string[] = [];
  const seen: Seen[] = [];
  const unresolved: Seen[] = [];
  let anyList = false;
  let lastError: string | undefined;

  for (const list of adapter.lists) {
    const result = await fetcher.get(list.url);
    if (result.kind === "blocked") return block(result.reason);
    if (result.kind === "robots") {
      log.info({ merchant: adapter.slug, path: result.path }, "interdit par robots.txt");
      continue;
    }
    if (result.kind === "budget") break;
    if (result.kind === "error") {
      lastError = result.message;
      continue;
    }
    const candidates = adapter.parseList(result.text);
    if (candidates.length === 0) {
      const verdict = detectEmptyPageChallenge(result.text);
      if (verdict.blocked) return block(verdict.reason);
      lastError = `aucune offre extraite (${list.category})`;
      continue;
    }
    anyList = true;
    const offers = new Map<string, Offer>();
    for (const candidate of candidates) {
      const valid = validateCandidate(adapter, candidate);
      if (!valid) summary.invalid += 1;
      else offers.set(valid.sku, valid);
    }
    summary.offers += offers.size;
    const stored = await upsertOffers(db, row.id, [...offers.values()]);
    const categoryId = categories.get(list.category);
    for (const entry of stored) {
      const offer = offers.get(entry.sku) as Offer;
      if (entry.isNew) summary.inserted += 1;
      if (entry.productId) {
        if (entry.priceChanged) affected.push(entry.productId);
        continue;
      }
      const item: Seen = { category: list.category, offer, offerId: entry.id };
      seen.push(item);
      let resolution: Resolution = null;
      if (categoryId && (offer.ean || offer.mpn)) {
        resolution = await resolveProduct(db, {
          category: list.category,
          categoryId,
          title: offer.title,
          brand: offer.brand,
          ean: offer.ean,
          mpn: offer.mpn,
          specs: extractSpecs(list.category, offer.title, offer.subtitle),
        });
      }
      if (resolution) {
        await linkOffer(db, entry.id, resolution);
        affected.push(resolution.productId);
        summary.matched += 1;
      } else {
        unresolved.push(item);
      }
    }
  }

  const reviewed = await reviewedOfferIds(
    db,
    unresolved.map((item) => item.offerId),
  );
  const pending = unresolved.filter((item) => !reviewed.has(item.offerId));
  if (pending.length > 0 && fetcher.remaining() > 0) {
    const others = await titlesOfOtherMerchants(db, row.id);
    const counts = new Map<string, number>();
    for (const title of others) {
      for (const category of ["gpu", "cpu", "ssd"] as const) {
        const key = crossKey(category, title);
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    const scored = pending
      .map((item, index) => {
        const key = crossKey(item.category, item.offer.title, item.offer.subtitle);
        return { item, index, score: key ? (counts.get(key) ?? 0) : 0 };
      })
      .sort((a, b) => b.score - a.score || a.index - b.index);
    for (const { item } of scored) {
      if (fetcher.remaining() <= 0) break;
      const result = await fetcher.get(item.offer.url);
      if (result.kind === "blocked") {
        await recomputeStats(db, affected);
        return block(result.reason);
      }
      if (result.kind === "budget") break;
      if (result.kind !== "ok") continue;
      summary.detailPages += 1;
      const identifiers = adapter.parseDetail(result.text);
      const categoryId = categories.get(item.category);
      const resolution =
        categoryId && (identifiers.ean || identifiers.mpn)
          ? await resolveProduct(db, {
              category: item.category,
              categoryId,
              title: item.offer.title,
              brand: identifiers.brand ?? item.offer.brand,
              ean: identifiers.ean,
              mpn: identifiers.mpn,
              specs: extractSpecs(item.category, item.offer.title, item.offer.subtitle),
            })
          : null;
      if (resolution) {
        await linkOffer(db, item.offerId, resolution);
        affected.push(resolution.productId);
        summary.matched += 1;
      } else {
        await noteUnmatched(db, item.offerId, "aucun identifiant exploitable sur la fiche");
      }
    }
  }

  await recomputeStats(db, affected);
  summary.requests = fetcher.requestsUsed();
  if (anyList) {
    await setMerchantStatus(db, row.id, { status: "ok", success: true });
  } else {
    summary.status = "error";
    summary.reason = lastError ?? "aucune page lue";
    await setMerchantStatus(db, row.id, { status: "error", lastError: summary.reason });
  }
  log.info({ ...summary }, "passage marchand terminé");
  return summary;
}
