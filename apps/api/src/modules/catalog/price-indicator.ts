export type PriceIndicator = "good" | "normal" | "high" | "unknown";

export const MIN_HISTORY_DAYS = 7;

export function priceIndicator(input: {
  bestCents: number | null;
  avgCents: number | null;
  minCents: number | null;
  historyDays: number;
}): { indicator: PriceIndicator; deltaPct: number | null } {
  const { bestCents, avgCents, minCents, historyDays } = input;
  if (bestCents === null || avgCents === null || avgCents <= 0 || historyDays < MIN_HISTORY_DAYS) {
    return { indicator: "unknown", deltaPct: null };
  }
  const deltaPct = Math.round(((bestCents - avgCents) / avgCents) * 1000) / 10;
  if ((minCents !== null && bestCents <= minCents) || bestCents <= avgCents * 0.9) {
    return { indicator: "good", deltaPct };
  }
  if (bestCents >= avgCents * 1.05) {
    return { indicator: "high", deltaPct };
  }
  return { indicator: "normal", deltaPct };
}
