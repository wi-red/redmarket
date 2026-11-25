import { z } from "zod";

const FORBIDDEN = /[\p{Cc}\p{Cf}\p{Cs}]/gu;
const LINE_SEPARATORS = /[\p{Zl}\p{Zp}]/gu;
const WHITESPACE_RUNS = /\s{2,}/gu;

export function cleanText(input: string): string {
  return input
    .normalize("NFC")
    .replace(FORBIDDEN, "")
    .replace(LINE_SEPARATORS, " ")
    .normalize("NFC")
    .replace(WHITESPACE_RUNS, " ")
    .trim();
}

export function safeText(options: { max: number; min?: number }) {
  const { max, min = 1 } = options;
  return z
    .string()
    .max(max * 8)
    .transform(cleanText)
    .pipe(z.string().min(min).max(max));
}
