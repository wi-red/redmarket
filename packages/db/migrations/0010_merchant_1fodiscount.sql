INSERT INTO "merchant" ("slug", "name", "country", "enabled") VALUES
  ('1fodiscount', '1fo Discount', 'FR', true)
ON CONFLICT ("slug") DO NOTHING;
