CREATE TYPE "public"."item_condition" AS ENUM('new', 'refurbished', 'used');--> statement-breakpoint
ALTER TABLE "offer" ADD COLUMN "condition" "item_condition" DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "offer" ADD COLUMN "detail_checked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "offer_merchant_seen_idx" ON "offer" USING btree ("merchant_id","last_seen_at");
--> statement-breakpoint
GRANT DELETE ON "offer" TO redmarket_scraper;
