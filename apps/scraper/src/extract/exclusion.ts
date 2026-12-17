export type Condition = "new" | "refurbished" | "used";

const UNIT_CATEGORIES = new Set([
  "gpu",
  "cpu",
  "ssd",
  "ssd-nvme",
  "ssd-sata",
  "hdd",
  "motherboard",
  "psu",
  "case",
]);

const ALWAYS_BUNDLE =
  /\bbundle\b|\+\s?(?:carte mère|motherboard|ram|ddr[45]|jeu|game|clavier|souris)/iu;

const MULTI_PACK = /\((?:x|lot de|pack de)\s?\d+\)|\b(?:pack|kit|lot|coffret)\b/iu;

const COMPLETE_PC =
  /\b(?:pc\s+(?:portable|gamer|gaming|complet|de bureau|fixe|tout[- ]en[- ]un)|ordinateur|laptop|notebook|unité centrale|mini[- ]?pc|configuration complète|tour gamer)\b/iu;

const FOR_A_PC =
  /(?:pour|compatibles?|destiné à|dédié à|\bsur)\s+(?:les?\s+|un\s+|une\s+|des\s+|votre\s+|mon\s+)?(?:pc|ordinateurs?|laptops?|notebooks?|mini[- ]?pc)\b(?:\s+(?:portables?|de bureau|gamer|gaming|fixes?))*/giu;

export function isBundleOrComplete(title: string, category?: string): boolean {
  const withoutUsage = title.replace(FOR_A_PC, " ");
  if (category !== "motherboard" && /\bcombo\b/i.test(title)) return true;
  if (ALWAYS_BUNDLE.test(title) || COMPLETE_PC.test(withoutUsage)) return true;
  const soldPerUnit = category === undefined || UNIT_CATEGORIES.has(category);
  return soldPerUnit && MULTI_PACK.test(title);
}

const REFURBISHED =
  /reconditionn|reconditioned|refurb|remis à neuf|remanufactur|certifié renew|\brenewed\b|\bgrade\s?[abc]\b|\bcomme neuf\b/iu;

const USED =
  /d['’]occasion|\boccasion\b|seconde main|second[- ]hand|\bused\b|\bopen[- ]box\b|déballé|\bdéstockage retour\b/iu;

const URL_HINT = /reconditionn|refurb|occasion|second-hand|seconde-main|\/used\b/i;

export function conditionFromSchemaOrg(value: unknown): Condition | null {
  const text = typeof value === "string" ? value : "";
  if (/refurbished/i.test(text)) return "refurbished";
  if (/used|damaged/i.test(text)) return "used";
  if (/newcondition/i.test(text)) return "new";
  return null;
}

export function detectCondition(title: string, url: string, structured?: unknown): Condition {
  const fromData = conditionFromSchemaOrg(structured);
  if (fromData && fromData !== "new") return fromData;
  if (REFURBISHED.test(title)) return "refurbished";
  if (USED.test(title)) return "used";
  if (URL_HINT.test(url)) return /refurb|reconditionn/i.test(url) ? "refurbished" : "used";
  return "new";
}
