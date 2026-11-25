REVOKE ALL ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO redmarket_api, redmarket_scraper, redmarket_alerts;
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification" TO redmarket_api;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "email_token_use", "security_event" TO redmarket_api;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "user_settings" TO redmarket_api;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE "security_event_id_seq" TO redmarket_api;
--> statement-breakpoint
GRANT SELECT ON "category", "product", "product_identifier", "merchant", "offer", "price_history", "product_price_stats", "match_review", "normalization_stats", "deal_source", "deal" TO redmarket_api;
--> statement-breakpoint

GRANT SELECT ON "category", "product", "product_identifier", "merchant", "deal_source" TO redmarket_scraper;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "offer", "deal", "match_review", "normalization_stats" TO redmarket_scraper;
--> statement-breakpoint
GRANT SELECT, INSERT ON "price_history" TO redmarket_scraper;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE "price_history_id_seq", "normalization_stats_id_seq" TO redmarket_scraper;
--> statement-breakpoint
GRANT UPDATE ("status", "last_success_at", "last_error") ON "merchant" TO redmarket_scraper;
--> statement-breakpoint
GRANT UPDATE ("status", "last_success_at") ON "deal_source" TO redmarket_scraper;
--> statement-breakpoint

GRANT SELECT ON "offer", "deal", "product", "user_settings" TO redmarket_alerts;
--> statement-breakpoint
GRANT SELECT ("id", "email") ON "user" TO redmarket_alerts;
