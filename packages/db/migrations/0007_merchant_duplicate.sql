ALTER TABLE "merchant" ADD COLUMN "duplicate_of_id" smallint;--> statement-breakpoint
ALTER TABLE "merchant" ADD CONSTRAINT "merchant_duplicate_of_id_merchant_id_fk" FOREIGN KEY ("duplicate_of_id") REFERENCES "public"."merchant"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
GRANT UPDATE ("duplicate_of_id") ON "merchant" TO redmarket_scraper;
