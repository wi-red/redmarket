CREATE TABLE "list_crawl" (
	"merchant_id" smallint NOT NULL,
	"url" varchar(2048) NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "list_crawl_merchant_id_url_pk" PRIMARY KEY("merchant_id","url")
);
--> statement-breakpoint
ALTER TABLE "list_crawl" ADD CONSTRAINT "list_crawl_merchant_id_merchant_id_fk" FOREIGN KEY ("merchant_id") REFERENCES "public"."merchant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "list_crawl" TO redmarket_scraper;
