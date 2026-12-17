INSERT INTO "merchant" ("slug", "name", "country", "enabled") VALUES
  ('infomax', 'Infomax Paris', 'FR', true)
ON CONFLICT ("slug") DO NOTHING;
