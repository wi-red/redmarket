import { emailSchema } from "@redmarket/shared";
import { z } from "zod";

const linkUrl = z.url({ protocol: /^https$/ }).max(2048);

export const emailTemplates = [
  "verify_email",
  "reset_password",
  "change_email_approve",
  "change_email_confirm",
  "delete_account",
  "signup_attempt",
  "email_taken",
] as const;

export const emailJobSchema = z.discriminatedUnion("template", [
  z.strictObject({ template: z.literal("verify_email"), to: emailSchema, url: linkUrl }),
  z.strictObject({ template: z.literal("reset_password"), to: emailSchema, url: linkUrl }),
  z.strictObject({ template: z.literal("change_email_approve"), to: emailSchema, url: linkUrl }),
  z.strictObject({ template: z.literal("change_email_confirm"), to: emailSchema, url: linkUrl }),
  z.strictObject({ template: z.literal("delete_account"), to: emailSchema, url: linkUrl }),
  z.strictObject({ template: z.literal("signup_attempt"), to: emailSchema, url: linkUrl }),
  z.strictObject({ template: z.literal("email_taken"), to: emailSchema }),
]);

export type EmailJob = z.infer<typeof emailJobSchema>;
export type EmailTemplate = EmailJob["template"];

export const MAINTENANCE_TASKS = [
  "purge_security_events",
  "purge_verifications",
  "purge_sessions",
  "purge_email_token_use",
  "purge_unverified_accounts",
] as const;

export const maintenanceJobSchema = z.strictObject({ task: z.enum(MAINTENANCE_TASKS) });

export type MaintenanceJob = z.infer<typeof maintenanceJobSchema>;

const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,49}$/);

export const scrapeMerchantJobSchema = z.strictObject({ merchant: slug });

export type ScrapeMerchantJob = z.infer<typeof scrapeMerchantJobSchema>;

export const scrapeDealsJobSchema = z.strictObject({ source: slug });

export type ScrapeDealsJob = z.infer<typeof scrapeDealsJobSchema>;
