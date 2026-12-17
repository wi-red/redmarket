INSERT INTO "merchant" ("slug", "name", "country", "enabled") VALUES
  ('cdiscount', 'Cdiscount', 'FR', true)
ON CONFLICT ("slug") DO NOTHING;
