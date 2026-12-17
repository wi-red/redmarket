begin;

insert into product (id, category_id, brand, model, slug, specs)
select p.id::uuid, c.id, p.brand, p.model, p.slug, p.specs::jsonb
from (values
  ('00000000-0000-4000-8000-000000000001', 'gpu', 'Fixture', 'RTX 5070 12 Go', 'fixture-rtx-5070',
    '{"chipVendor":"nvidia","chipModel":"RTX 5070","memoryGb":12}'),
  ('00000000-0000-4000-8000-000000000002', 'gpu', 'Fixture', 'RTX 5060 8 Go', 'fixture-rtx-5060',
    '{"chipVendor":"nvidia","chipModel":"RTX 5060","memoryGb":8}'),
  ('00000000-0000-4000-8000-000000000003', 'gpu', 'Fixture', 'RTX 5090 <img src=x onerror=alert(1)>', 'fixture-rtx-5090',
    '{"chipVendor":"nvidia","chipModel":"RTX 5090","memoryGb":32}'),
  ('00000000-0000-4000-8000-000000000005', 'gpu', 'Fixture', 'GTX 1660 6 Go', 'fixture-gtx-1660',
    '{"chipVendor":"nvidia","chipModel":"GTX 1660","memoryGb":6}'),
  ('00000000-0000-4000-8000-000000000004', 'cpu', 'Fixture', 'Ryzen 7 9700X', 'fixture-ryzen-7-9700x',
    '{"brand":"amd","model":"Ryzen 7 9700X","socket":"AM5","cores":8}')
) as p(id, category, brand, model, slug, specs)
join category c on c.slug = p.category;

insert into product (category_id, brand, model, slug, specs)
select c.id, 'Fixture', 'SSD NVMe ' || n || ' Go', 'fixture-ssd-' || n,
  jsonb_build_object('capacityGb', n, 'pcieGen', 4, 'm2Size', '2280')
from category c, generate_series(100, 129) as n
where c.slug = 'ssd-nvme';

insert into product (id, category_id, brand, model, slug, specs)
select p.id::uuid, c.id, 'Fixture', p.model, p.slug, p.specs::jsonb
from (values
  ('00000000-0000-4000-8000-000000000011', 'Alim 750W Gold', 'fixture-psu-750-gold',
    '{"watts":750,"certification":"gold","modular":"full","atxVersion":"3.1"}'),
  ('00000000-0000-4000-8000-000000000012', 'Alim 550W Bronze', 'fixture-psu-550-bronze',
    '{"watts":550,"certification":"bronze","modular":"none"}'),
  ('00000000-0000-4000-8000-000000000013', 'Alim 1000W Gold', 'fixture-psu-1000-gold',
    '{"watts":1000,"certification":"gold","modular":"full","atxVersion":"3.0"}')
) as p(id, model, slug, specs)
cross join category c where c.slug = 'psu';

insert into offer (id, merchant_id, merchant_sku, product_id, url, title, price_cents, currency,
  availability, last_seen_at, match_status, match_method)
select o.id::uuid, m.id, o.sku, o.product::uuid, o.url, o.title, o.price, 'EUR',
  o.availability::availability, now() - interval '2 hours', 'matched', 'manual'
from (values
  ('00000000-0000-4000-8000-0000000000a1', 'ldlc', 'fx-1-ldlc', '00000000-0000-4000-8000-000000000001', 'https://www.ldlc.com/fiche/fixture-rtx-5070', 'Fixture RTX 5070', 54900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000a2', 'topachat', 'fx-1-ta', '00000000-0000-4000-8000-000000000001', 'https://www.topachat.com/fixture-rtx-5070', 'Fixture RTX 5070', 55900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000a3', 'alternate', 'fx-1-alt', '00000000-0000-4000-8000-000000000001', 'https://www.alternate.fr/fixture-rtx-5070', 'Fixture RTX 5070', 52900, 'out_of_stock'),
  ('00000000-0000-4000-8000-0000000000b1', 'ldlc', 'fx-2-ldlc', '00000000-0000-4000-8000-000000000002', 'https://www.ldlc.com/fiche/fixture-rtx-5060', 'Fixture RTX 5060', 34900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000b2', 'rueducommerce', 'fx-2-rdc', '00000000-0000-4000-8000-000000000002', 'https://www.rueducommerce.fr/fixture-rtx-5060', 'Fixture RTX 5060', 33900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000c1', 'ldlc', 'fx-3-ldlc', '00000000-0000-4000-8000-000000000003', 'https://www.ldlc.com/fiche/fixture-rtx-5090', 'Fixture RTX 5090', 249900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000d1', 'ldlc', 'fx-4-ldlc', '00000000-0000-4000-8000-000000000004', 'https://www.ldlc.com/fiche/fixture-ryzen', 'Fixture Ryzen', 31900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000f1', 'ldlc', 'fx-11-ldlc', '00000000-0000-4000-8000-000000000011', 'https://www.ldlc.com/fiche/fixture-psu-750', 'Fixture alim 750', 9900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000f2', 'ldlc', 'fx-12-ldlc', '00000000-0000-4000-8000-000000000012', 'https://www.ldlc.com/fiche/fixture-psu-550', 'Fixture alim 550', 5900, 'in_stock'),
  ('00000000-0000-4000-8000-0000000000f3', 'ldlc', 'fx-13-ldlc', '00000000-0000-4000-8000-000000000013', 'https://www.ldlc.com/fiche/fixture-psu-1000', 'Fixture alim 1000', 17900, 'in_stock')
) as o(id, merchant, sku, product, url, title, price, availability)
join merchant m on m.slug = o.merchant;

insert into offer (id, merchant_id, merchant_sku, product_id, url, title, price_cents, currency,
  availability, condition, last_seen_at, match_status, match_method)
select o.id::uuid, m.id, o.sku, o.product::uuid, o.url, o.title, o.price, 'EUR',
  'in_stock', 'refurbished', now() - interval '3 hours', 'matched', 'manual'
from (values
  ('00000000-0000-4000-8000-0000000000e1', 'rueducommerce', 'fx-1-rdc', '00000000-0000-4000-8000-000000000001', 'https://www.rueducommerce.fr/fixture-rtx-5070-reco', 'Fixture RTX 5070 reconditionnée', 44900),
  ('00000000-0000-4000-8000-0000000000e2', 'ldlc', 'fx-5-ldlc', '00000000-0000-4000-8000-000000000005', 'https://www.ldlc.com/fiche/fixture-gtx-1660-reco', 'Fixture GTX 1660 reconditionnée', 12900)
) as o(id, merchant, sku, product, url, title, price)
join merchant m on m.slug = o.merchant;

insert into price_history (offer_id, price_cents, availability, recorded_at)
select o.id, o.base + ((d * 37 + o.shift) % 5) * 500, 'in_stock', now() - (d || ' days')::interval
from (values
  ('00000000-0000-4000-8000-0000000000a1'::uuid, 60000, 0),
  ('00000000-0000-4000-8000-0000000000a2'::uuid, 61000, 1),
  ('00000000-0000-4000-8000-0000000000b1'::uuid, 28000, 2),
  ('00000000-0000-4000-8000-0000000000b2'::uuid, 27000, 3)
) as o(id, base, shift), generate_series(1, 12) as d;

insert into product_price_stats (product_id, best_price_cents, avg30d_cents, min30d_cents)
values
  ('00000000-0000-4000-8000-000000000001', 54900, 62000, 58000),
  ('00000000-0000-4000-8000-000000000002', 33900, 29000, 27000);

insert into deal (source_id, external_id, title, url, price_cents, previous_price_cents, published_at)
select s.id, d.ext, d.title, d.url, d.price, d.previous, now() - d.age::interval
from (values
  ('fx-deal-1', 'Fixture : SSD 1 To en promotion', 'https://www.dealabs.com/bons-plans/fixture-1', 6990, 9990, '3 hours'),
  ('fx-deal-2', 'Fixture <script>alert(1)</script> bon plan', 'https://www.dealabs.com/bons-plans/fixture-2', 19900, null, '1 day')
) as d(ext, title, url, price, previous, age)
cross join (select id from deal_source where slug = 'dealabs') s;

commit;
