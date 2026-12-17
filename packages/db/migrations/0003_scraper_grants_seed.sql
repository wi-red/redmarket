GRANT INSERT, UPDATE ON "product", "product_identifier" TO redmarket_scraper;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "product_price_stats" TO redmarket_scraper;
--> statement-breakpoint
INSERT INTO "category" ("slug", "name") VALUES
  ('gpu', 'Cartes graphiques'),
  ('cpu', 'Processeurs'),
  ('ssd', 'SSD')
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "merchant" ("slug", "name", "country", "enabled") VALUES
  ('ldlc', 'LDLC', 'FR', true),
  ('topachat', 'TopAchat', 'FR', true),
  ('alternate', 'Alternate.fr', 'FR', true),
  ('rueducommerce', 'Rue du Commerce', 'FR', true)
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "deal_source" ("slug", "name", "kind", "enabled") VALUES
  ('dealabs', 'Dealabs', 'rss', true)
ON CONFLICT ("slug") DO NOTHING;
