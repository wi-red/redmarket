import { z } from "zod";

z.config({ jitless: true });

export const emailSchema = z.email("Adresse email invalide").max(254, "Adresse email invalide");

export const passwordSchema = z
  .string()
  .min(12, "12 caractères minimum")
  .max(128, "128 caractères maximum");

export const nameSchema = z
  .string()
  .trim()
  .min(1, "Nom requis")
  .max(50, "50 caractères maximum")
  .regex(/^[\p{L}][\p{L} '-]*$/u, "Lettres, espaces, tirets et apostrophes seulement");

export function firstError(result: { success: false; error: z.ZodError }): string {
  return result.error.issues[0]?.message ?? "Valeur invalide";
}
