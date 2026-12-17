INSERT INTO "merchant" ("slug", "name", "country", "enabled") VALUES
  ('pc21', 'PC21', 'FR', true)
ON CONFLICT ("slug") DO NOTHING;
