import { safeText } from "@redmarket/shared";
import { z } from "zod";

export const CATEGORY_SLUGS = [
  "gpu",
  "cpu",
  "motherboard",
  "ram",
  "ssd-nvme",
  "ssd-sata",
  "hdd",
  "psu",
  "case",
  "cpu-air-cooler",
  "aio-cooler",
  "case-fan",
  "thermal-paste",
  "monitor",
] as const;
export type CategorySlug = (typeof CATEGORY_SLUGS)[number];
export type ListCategory = CategorySlug | "ssd" | "cooler";

export const AVAILABILITIES = ["in_stock", "out_of_stock", "preorder", "unknown"] as const;
export type Availability = (typeof AVAILABILITIES)[number];

const TAGS = /<[^>]*>?/g;

export const titleText = (max: number) =>
  z
    .string()
    .max(max * 8)
    .transform((value) => value.replace(TAGS, " "))
    .pipe(safeText({ max }));

export function validGtin(value: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(value)) return false;
  const digits = [...value].map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  for (let i = digits.length - 1, weight = 3; i >= 0; i--, weight = weight === 3 ? 1 : 3) {
    sum += (digits[i] as number) * weight;
  }
  return (10 - (sum % 10)) % 10 === check;
}

export const gtinSchema = z.string().refine(validGtin, "GTIN invalide");

export const rawOfferSchema = z.strictObject({
  sku: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/),
  title: titleText(300),
  url: z.url({ protocol: /^https$/ }).max(2048),
  priceCents: z.number().int().min(1).max(50_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  availability: z.enum(AVAILABILITIES),
  brand: titleText(100).optional(),
  condition: z.enum(["new", "refurbished", "used"]).default("new"),
  ean: gtinSchema.optional(),
  mpn: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{2,63}$/)
    .optional(),
  subtitle: titleText(400).optional(),
});

export type Offer = z.infer<typeof rawOfferSchema>;

export type Candidate = Partial<Record<keyof Offer, unknown>>;

export type Identifiers = { ean?: string; mpn?: string; brand?: string };
