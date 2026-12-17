INSERT INTO "category" ("slug", "name") VALUES
  ('motherboard', 'Cartes mères'),
  ('ram', 'Mémoire RAM'),
  ('ssd-nvme', 'SSD NVMe'),
  ('ssd-sata', 'SSD SATA'),
  ('hdd', 'Disques durs'),
  ('psu', 'Alimentations'),
  ('case', 'Boîtiers'),
  ('cpu-air-cooler', 'Ventirads'),
  ('aio-cooler', 'Watercooling AIO'),
  ('case-fan', 'Ventilateurs de boîtier'),
  ('thermal-paste', 'Pâte thermique'),
  ('monitor', 'Écrans')
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
UPDATE "product" SET "category_id" = (
  SELECT CASE
    WHEN "product"."specs"->>'interface' = 'sata' THEN (SELECT "id" FROM "category" WHERE "slug" = 'ssd-sata')
    WHEN "product"."specs"->>'interface' = 'nvme' THEN (SELECT "id" FROM "category" WHERE "slug" = 'ssd-nvme')
    WHEN "product"."specs"->>'formFactor' = '2.5' THEN (SELECT "id" FROM "category" WHERE "slug" = 'ssd-sata')
    ELSE (SELECT "id" FROM "category" WHERE "slug" = 'ssd-nvme')
  END
)
WHERE "category_id" = (SELECT "id" FROM "category" WHERE "slug" = 'ssd');
--> statement-breakpoint
UPDATE "offer" SET "category_id" = "product"."category_id"
FROM "product" WHERE "offer"."product_id" = "product"."id";
--> statement-breakpoint
UPDATE "category" SET "name" = 'Cartes graphiques' WHERE "slug" = 'gpu';
--> statement-breakpoint
DELETE FROM "category" WHERE "slug" = 'ssd';
