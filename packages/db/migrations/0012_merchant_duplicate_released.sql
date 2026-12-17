ALTER TABLE "merchant" ADD COLUMN "duplicate_released_at" timestamp with time zone;
--> statement-breakpoint
GRANT UPDATE ("duplicate_released_at") ON "merchant" TO redmarket_scraper;
