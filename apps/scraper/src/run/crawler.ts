import type { Database } from "@redmarket/db";
import type { SafeClient } from "@redmarket/net";
import type { MerchantAdapter } from "../adapters/types.ts";
import { detectEmptyPageChallenge } from "../block.ts";
import { classifyCandidate } from "../extract/classify.ts";
import { detectCondition } from "../extract/exclusion.ts";
import { findNextPage, MAX_PAGES_PER_LIST } from "../extract/pagination.ts";
import type { CategorySlug, ListCategory, Offer } from "../extract/types.ts";
import { createPoliteFetcher } from "../fetcher.ts";
import { CROSS_CATEGORIES, crossKey } from "../normalize/cross.ts";
import { classifyTitle, extractSpecs, resolveCategory } from "../normalize/specs.ts";
import type { Pacer } from "../pacer.ts";
import {
  categoryIds,
  ensureProduct,
  type ListState,
  loadListStates,
  loadMerchant,
  markDetailChecked,
  markListCompleted,
  markListStarted,
  markMarketplace,
  mergeProductSpecs,
  neverOpenedOffers,
  type OfferRow,
  oldestStaleOffer,
  recomputeStats,
  setMerchantStatus,
  titlesOfOtherMerchants,
  upsertOffers,
} from "../store/catalog.ts";
import type { Logger } from "./log.ts";

export const LIST_INTERVAL_MS = 6 * 3_600_000;
export const REFRESH_AFTER_MS = 6 * 3_600_000;
export const IDLE_WAIT_MS = 5 * 60_000;
export const DETAILS_PER_LIST_PAGE = 2;

export type StepResult =
  | {
      kind: "list";
      category: ListCategory;
      page: number;
      finished: boolean;
      offers: number;
      created: number;
      excluded: number;
      invalid: number;
    }
  | { kind: "detail"; offerId: string; matched: boolean; priceUpdated: boolean }
  | { kind: "idle" }
  | { kind: "skipped"; reason: string }
  | { kind: "blocked"; reason: string }
  | { kind: "error"; reason: string };

export type CrawlerOptions = {
  db: Database;
  client: SafeClient;
  log: Logger;
  pacer: Pacer;
  listIntervalMs?: number;
  refreshAfterMs?: number;
  now?: () => number;
};

type ListEntry = MerchantAdapter["lists"][number];

type Traversal = {
  list: ListEntry;
  url: string;
  page: number;
  visited: Set<string>;
  seenSkus: Set<string>;
};

const isoOffer = (row: OfferRow, patch: Partial<Offer>): Offer => ({
  sku: row.merchantSku,
  title: row.title,
  url: row.url,
  priceCents: row.priceCents,
  currency: row.currency,
  availability: row.availability,
  condition: row.condition,
  ...patch,
});

export function createCrawler(adapter: MerchantAdapter, options: CrawlerOptions) {
  const { db, log } = options;
  const now = options.now ?? Date.now;
  const listInterval = options.listIntervalMs ?? LIST_INTERVAL_MS;
  const refreshAfter = options.refreshAfterMs ?? REFRESH_AFTER_MS;
  const fetcher = createPoliteFetcher({
    client: options.client,
    origin: adapter.origin,
    pacer: options.pacer,
    now,
  });
  const lastListAt = new Map<string, number>();
  let consecutiveErrors = 0;
  let listStates: Map<string, ListState> | null = null;
  let traversal: Traversal | null = null;
  let detailsSincePage = 0;
  let cross: { at: number; counts: Map<string, number> } | null = null;
  let categories: Map<string, number> | null = null;

  function listDue(url: string): boolean {
    const last = lastListAt.get(url);
    if (last !== undefined) return now() - last >= listInterval;
    const state = listStates?.get(url);
    if (!state?.completedAt) return true;
    if (state.startedAt !== null && state.startedAt > state.completedAt) return true;
    return now() - state.completedAt >= listInterval;
  }

  function categorySlug(row: OfferRow, ids: Map<string, number>): CategorySlug | null {
    if (row.categoryId) {
      for (const [slug, id] of ids) if (id === row.categoryId) return slug as CategorySlug;
    }
    return classifyTitle(row.title);
  }

  async function crossCounts(merchantId: number) {
    if (cross && now() - cross.at < 3_600_000) return cross.counts;
    const counts = new Map<string, number>();
    for (const title of await titlesOfOtherMerchants(db, merchantId)) {
      for (const category of CROSS_CATEGORIES) {
        const key = crossKey(category, title);
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    cross = { at: now(), counts };
    return counts;
  }

  async function block(merchantId: number, reason: string): Promise<StepResult> {
    traversal = null;
    await setMerchantStatus(db, merchantId, {
      status: "disabled",
      lastError: `bloqué : ${reason}`,
    });
    log.error({ merchant: adapter.slug, reason }, "marchand désactivé");
    return { kind: "blocked", reason };
  }

  async function finishTraversal(merchantId: number, state: Traversal) {
    lastListAt.set(state.list.url, now());
    traversal = null;
    consecutiveErrors = 0;
    await markListCompleted(db, merchantId, state.list.url, new Date(now()));
    await setMerchantStatus(db, merchantId, { status: "ok", success: true });
  }

  async function doListPage(merchantId: number, state: Traversal): Promise<StepResult> {
    const { list } = state;
    const first = state.page === 1;
    state.visited.add(state.url);
    const result = await fetcher.get(state.url);
    if (result.kind === "blocked") {
      traversal = null;
      return block(merchantId, result.reason);
    }
    if (result.kind === "robots") {
      traversal = null;
      lastListAt.set(list.url, now());
      log.info({ merchant: adapter.slug, path: result.path }, "interdit par robots.txt");
      return { kind: "skipped", reason: "robots.txt" };
    }
    if (result.kind === "error") {
      traversal = null;
      lastListAt.set(list.url, first ? now() - listInterval + 15 * 60_000 : now());
      if (first)
        await setMerchantStatus(db, merchantId, { status: "error", lastError: result.message });
      else
        log.info(
          { merchant: adapter.slug, page: state.page, reason: result.message },
          "pagination arrêtée",
        );
      return { kind: "error", reason: result.message };
    }
    const candidates = adapter.parseList(result.text, list.category);
    if (candidates.length === 0) {
      if (!first) {
        await finishTraversal(merchantId, state);
        return emptyPage(list.category, state.page);
      }
      const verdict = detectEmptyPageChallenge(result.text);
      if (verdict.blocked) {
        traversal = null;
        return block(merchantId, verdict.reason);
      }
      traversal = null;
      lastListAt.set(list.url, now() - listInterval + 15 * 60_000);
      const reason = `aucune offre extraite (${list.category})`;
      await setMerchantStatus(db, merchantId, { status: "error", lastError: reason });
      return { kind: "error", reason };
    }
    const newSkus = candidates.filter((candidate) => !state.seenSkus.has(String(candidate.sku)));
    for (const candidate of candidates) state.seenSkus.add(String(candidate.sku));
    const repeated = !first && newSkus.length === 0;
    const offers = new Map<string, Offer>();
    let excluded = 0;
    let invalid = 0;
    for (const candidate of candidates) {
      const classified = classifyCandidate(adapter, candidate, list.category);
      if (classified.kind === "offer" && !resolveCategory(classified.offer.title, list.category)) {
        invalid += 1;
      } else if (classified.kind === "offer") offers.set(classified.offer.sku, classified.offer);
      else if (classified.kind === "excluded") excluded += 1;
      else invalid += 1;
    }
    categories ??= await categoryIds(db);
    const categoryOf = (entry: Offer) =>
      categories?.get(resolveCategory(entry.title, list.category) ?? "");
    const stored = repeated
      ? []
      : await upsertOffers(db, merchantId, [...offers.values()], categoryOf);
    const affected: string[] = [];
    let created = 0;
    for (const entry of stored) {
      const offer = offers.get(entry.sku) as Offer;
      if (entry.marketplace || adapter.requiresDetail) continue;
      if (entry.productId) {
        if (entry.priceChanged) affected.push(entry.productId);
        continue;
      }
      const category = resolveCategory(offer.title, list.category);
      const categoryId = category ? categories.get(category) : undefined;
      if (!category || !categoryId) continue;
      const ensured = await ensureProduct(db, {
        offerId: entry.id,
        merchantSlug: adapter.slug,
        sku: offer.sku,
        currentProductId: null,
        category,
        categoryId,
        title: offer.title,
        brand: offer.brand,
        ean: offer.ean,
        mpn: offer.mpn,
        specs: extractSpecs(category, offer.title, offer.subtitle),
        condition: offer.condition,
      });
      if (ensured.productId) affected.push(ensured.productId);
      if (ensured.created) created += 1;
    }
    await recomputeStats(db, affected);
    const nextUrl = repeated ? null : nextListUrl(result.text, state);
    log.info(
      {
        merchant: adapter.slug,
        category: list.category,
        page: state.page,
        offers: offers.size,
        created,
        excluded,
        invalid,
        next: nextUrl !== null,
      },
      "liste lue",
    );
    const summary = {
      kind: "list" as const,
      category: list.category,
      page: state.page,
      offers: offers.size,
      created,
      excluded,
      invalid,
    };
    if (nextUrl) {
      state.url = nextUrl;
      state.page += 1;
      detailsSincePage = 0;
      return { ...summary, finished: false };
    }
    await finishTraversal(merchantId, state);
    return { ...summary, finished: true };
  }

  function nextListUrl(html: string, state: Traversal): string | null {
    if (adapter.paginated === false || state.page >= MAX_PAGES_PER_LIST) return null;
    const next = adapter.nextPage
      ? adapter.nextPage(html, state.url)
      : findNextPage(html, state.url);
    if (!next || state.visited.has(next)) return null;
    try {
      const parsed = new URL(next);
      if (parsed.protocol !== "https:" || !adapter.hosts.includes(parsed.hostname)) return null;
    } catch {
      return null;
    }
    return next;
  }

  function emptyPage(category: ListCategory, page: number): StepResult {
    return {
      kind: "list",
      category,
      page,
      finished: true,
      offers: 0,
      created: 0,
      excluded: 0,
      invalid: 0,
    };
  }

  async function pickDetail(merchantId: number): Promise<OfferRow | null> {
    const fresh = await neverOpenedOffers(db, merchantId, 300);
    if (fresh.length > 0) {
      categories ??= await categoryIds(db);
      const counts = await crossCounts(merchantId);
      let best = fresh[0] as OfferRow;
      let bestScore = -1;
      for (const row of fresh) {
        const category = categorySlug(row, categories as Map<string, number>);
        const key = category ? crossKey(category, row.title) : null;
        const score = key ? (counts.get(key) ?? 0) : 0;
        if (score > bestScore) {
          best = row;
          bestScore = score;
        }
      }
      return best;
    }
    return oldestStaleOffer(db, merchantId, new Date(now() - refreshAfter));
  }

  async function doDetail(merchantId: number, row: OfferRow): Promise<StepResult> {
    if (!adapter.hosts.includes(new URL(row.url).hostname)) {
      await markDetailChecked(db, row.id);
      return { kind: "skipped", reason: "hôte hors adapter" };
    }
    const result = await fetcher.get(row.url);
    if (result.kind === "blocked") return block(merchantId, result.reason);
    await markDetailChecked(db, row.id);
    if (result.kind === "robots") return { kind: "skipped", reason: "robots.txt" };
    if (result.kind === "error") {
      if (result.status === 404 || result.status === 410) {
        const [stored] = await upsertOffers(db, merchantId, [
          isoOffer(row, { availability: "out_of_stock" }),
        ]);
        if (stored?.productId) await recomputeStats(db, [stored.productId]);
        return { kind: "detail", offerId: row.id, matched: false, priceUpdated: true };
      }
      consecutiveErrors += 1;
      return { kind: "error", reason: result.message };
    }
    consecutiveErrors = 0;
    const detail = adapter.parseDetail(result.text);
    if (detail.marketplace) {
      await markMarketplace(db, row.id, row.productId);
      if (row.productId) await recomputeStats(db, [row.productId]);
      return { kind: "detail", offerId: row.id, matched: false, priceUpdated: false };
    }
    const merge = (...values: Offer["condition"][]): Offer["condition"] =>
      values.find((value) => value === "refurbished") ??
      values.find((value) => value === "used") ??
      "new";
    const condition = merge(
      row.condition,
      detectCondition(row.title, row.url),
      detail.condition ?? "new",
    );
    const priceUpdated = detail.priceCents !== undefined || condition !== row.condition;
    const [stored] = await upsertOffers(db, merchantId, [
      isoOffer(row, {
        priceCents: detail.priceCents ?? row.priceCents,
        availability: detail.availability ?? row.availability,
        condition,
      }),
    ]);
    const affected: string[] = [];
    if (stored?.productId) affected.push(stored.productId);
    let matched = false;
    let productNow = stored?.productId ?? row.productId;
    categories ??= await categoryIds(db);
    const category = categorySlug(row, categories);
    const categoryId = category ? categories.get(category) : undefined;
    if (
      category &&
      categoryId &&
      (adapter.requiresDetail || detail.ean || detail.mpn || condition !== "new")
    ) {
      const ensured = await ensureProduct(db, {
        offerId: row.id,
        merchantSlug: adapter.slug,
        sku: row.merchantSku,
        currentProductId: row.productId,
        category,
        categoryId,
        title: row.title,
        brand: detail.brand,
        ean: detail.ean,
        mpn: detail.mpn,
        specs: extractSpecs(category, row.title, detail.specsText),
        condition,
      });
      if (ensured.productId) {
        productNow = ensured.productId;
        affected.push(ensured.productId);
        matched = ensured.method !== "sku";
      }
    }
    if (category && detail.specsText && productNow) {
      await mergeProductSpecs(db, productNow, extractSpecs(category, row.title, detail.specsText));
    }
    await recomputeStats(db, affected);
    return { kind: "detail", offerId: row.id, matched, priceUpdated };
  }

  async function step(): Promise<StepResult> {
    const row = await loadMerchant(db, adapter.slug);
    if (!row?.enabled || row.status === "disabled" || row.duplicateOfId !== null) {
      return {
        kind: "skipped",
        reason: !row ? "marchand inconnu" : row.duplicateOfId !== null ? "doublon" : "désactivé",
      };
    }
    listStates ??= await loadListStates(db, row.id);
    if (traversal) {
      if (detailsSincePage < DETAILS_PER_LIST_PAGE) {
        const target = await pickDetail(row.id);
        if (target) {
          detailsSincePage += 1;
          return doDetail(row.id, target);
        }
      }
      return doListPage(row.id, traversal);
    }
    for (const list of adapter.lists) {
      if (listDue(list.url)) {
        traversal = {
          list,
          url: list.url,
          page: 1,
          visited: new Set(),
          seenSkus: new Set(),
        };
        detailsSincePage = 0;
        await markListStarted(db, row.id, list.url, new Date(now()));
        return doListPage(row.id, traversal);
      }
    }
    const target = await pickDetail(row.id);
    if (!target) return { kind: "idle" };
    return doDetail(row.id, target);
  }

  async function run(signal: AbortSignal, sleep: (ms: number) => Promise<void>) {
    while (!signal.aborted) {
      let wait = 0;
      try {
        const result = await step();
        if (result.kind === "idle") wait = IDLE_WAIT_MS;
        else if (result.kind === "blocked" || result.kind === "skipped") wait = 10 * 60_000;
        else if (result.kind === "error" || consecutiveErrors > 0) {
          wait = Math.min(15 * 60_000, 30_000 * 2 ** Math.min(consecutiveErrors, 5));
        }
      } catch {
        log.error({ merchant: adapter.slug }, "étape en échec");
        wait = 60_000;
      }
      if (wait > 0 && !signal.aborted) await sleep(wait);
    }
  }

  return { step, run };
}
