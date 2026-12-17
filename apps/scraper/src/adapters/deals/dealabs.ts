import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { parsePriceCents } from "../../extract/price.ts";
import { titleText } from "../../extract/types.ts";

export const dealabsSource = {
  slug: "dealabs",
  origin: "https://www.dealabs.com",
  hosts: ["www.dealabs.com"],
  feedUrl: "https://www.dealabs.com/rss/tous",
} as const;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false,
  htmlEntities: false,
  allowBooleanAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

const itemSchema = z.strictObject({
  title: titleText(300),
  link: z.url({ protocol: /^https$/ }).max(2048),
  guid: z.string().max(2048),
  pubDate: z.string().max(100),
  category: z.string().max(100).optional(),
  merchantName: z.string().max(100).optional(),
  merchantPrice: z.string().max(40).optional(),
});

const rssSchema = z.looseObject({
  rss: z.looseObject({
    channel: z.looseObject({ item: z.union([z.array(z.unknown()), z.unknown()]).optional() }),
  }),
});

export type ParsedDeal = {
  externalId: string;
  title: string;
  url: string;
  priceCents: number | null;
  merchantName: string | null;
  category: string | null;
  publishedAt: Date;
};

const text = (value: unknown): string | undefined => {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "#text" in value) {
    const inner = (value as { "#text": unknown })["#text"];
    return typeof inner === "string" ? inner : undefined;
  }
  return undefined;
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
};

const decode = (value: string | undefined) =>
  value?.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, name: string) => ENTITIES[name] ?? "");

const attr = (value: unknown, name: string): string | undefined => {
  if (typeof value === "object" && value !== null) {
    const found = (value as Record<string, unknown>)[`@_${name}`];
    return typeof found === "string" ? found : undefined;
  }
  return undefined;
};

const PERMALINK = /^https:\/\/www\.dealabs\.com\/[a-z0-9-]+\/[a-z0-9-]*?-?(\d{4,12})$/i;

function permalink(raw: string): { url: string; id: string } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "www.dealabs.com" || url.port !== "")
    return null;
  const clean = `https://www.dealabs.com${url.pathname}`;
  const match = PERMALINK.exec(clean);
  return match ? { url: clean, id: match[1] as string } : null;
}

const TITLE_PRICE = /(\d{1,5}(?:[ .]\d{3})*(?:[.,]\d{1,2})?)\s?€/;

const boundedPrice = (value: number | null) =>
  value !== null && value <= 50_000_000 ? value : null;

export function parseDealabsFeed(xml: string): ParsedDeal[] {
  let tree: unknown;
  try {
    tree = parser.parse(xml);
  } catch {
    return [];
  }
  const root = rssSchema.safeParse(tree);
  if (!root.success) return [];
  const rawItems = root.data.rss.channel.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  const deals: ParsedDeal[] = [];
  for (const raw of items) {
    if (typeof raw !== "object" || raw === null) continue;
    const record = raw as Record<string, unknown>;
    const merchant = record["pepper:merchant"];
    const candidate = itemSchema.safeParse({
      title: decode(text(record.title)),
      link: text(record.guid) ?? text(record.link),
      guid: text(record.guid) ?? "",
      pubDate: text(record.pubDate),
      category: text(record.category),
      merchantName: attr(merchant, "name"),
      merchantPrice: attr(merchant, "price"),
    });
    if (!candidate.success) continue;
    const link = permalink(candidate.data.link);
    const publishedAt = new Date(candidate.data.pubDate);
    if (!link || Number.isNaN(publishedAt.getTime())) continue;
    const titlePrice = TITLE_PRICE.exec(candidate.data.title)?.[1];
    deals.push({
      externalId: link.id,
      title: candidate.data.title,
      url: link.url,
      priceCents: boundedPrice(
        parsePriceCents(decode(candidate.data.merchantPrice) ?? null) ??
          (titlePrice ? parsePriceCents(titlePrice) : null),
      ),
      merchantName: candidate.data.merchantName ?? null,
      category: candidate.data.category ?? null,
      publishedAt,
    });
  }
  return deals;
}

const HARDWARE = new RegExp(
  [
    "\\b(?:rtx|gtx|geforce|radeon|ryzen|threadripper|arc\\s?[ab]\\d{3})\\b",
    "\\brx\\s?\\d{4}",
    "\\bcore\\s*(?:ultra|i[3579])\\b",
    "\\b(?:ssd|nvme|hdd|cpu|gpu|psu|ram)\\b",
    "\\bm\\.?2\\b",
    "\\bddr[345]\\b",
    "carte graphique|carte mère|processeur|disque dur|mémoire (?:pc|vive)|barrette",
    "alimentation (?:pc|atx|modulaire)|boîtier|ventirad|watercooling|pâte thermique|ventilateur (?:pc|\\d{2,3}\\s?mm)",
    'écran (?:pc|gaming|gamer|incurvé|ips|oled|\\d{2}\\s?(?:"|pouces|po\\b))|moniteur',
    "(?:clavier|souris|casque|tapis|manette) (?:gamer|gaming|mécanique|pc)",
    "webcam|pc (?:portable|gamer|fixe)",
  ].join("|"),
  "iu",
);

const NOT_HARDWARE =
  /smartphone|iphone|\bgalaxy\s?[sz]\d|téléphone|forfait|\btv\b|téléviseur|soundbar|airpods|tablette|montre|\bps[45]\b|xbox|nintendo|switch|dématérialisé|abonnement|\bvpn\b/iu;

export function isHardwareDeal(deal: ParsedDeal): boolean {
  if (
    deal.category !== null &&
    deal.category !== "High-Tech" &&
    deal.category !== "Consoles & Jeux vidéo"
  ) {
    return false;
  }
  return HARDWARE.test(deal.title) && !NOT_HARDWARE.test(deal.title);
}
