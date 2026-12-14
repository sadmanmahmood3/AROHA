-- AROHA — add the two Drop 01 hoodies.
-- Paste this whole file into Supabase → SQL Editor → Run. Running it twice does not add them twice.
-- Price 2100 taka, shown with 2300 crossed out. Stock starts at 10 per size: change it later in Admin → Products.

with new_product as (
  insert into public.products (name, category, description, color, price, compare_at_price, images, is_active, is_featured)
  select 'Stay Fast Hoodie', 'hoodie',
         'Oversized heavyweight hoodie with the Stay Fast Race Team car print on the back, the AROHA "A" on the chest and Dhaka on the sleeve.',
         'Black', 2100, 2300,
         array['/images/products/stay-fast-1-front.jpg', '/images/products/stay-fast-2-back.jpg', '/images/products/stay-fast-3-sleeve.jpg'],
         true, true
  where not exists (select 1 from public.products where name = 'Stay Fast Hoodie')
  returning id
)
insert into public.product_stock (product_id, size, quantity, sort_order)
select id, s.size, 10, s.ord from new_product, (values ('M', 1), ('L', 2), ('XL', 3)) as s(size, ord);

with new_product as (
  insert into public.products (name, category, description, color, price, compare_at_price, images, is_active, is_featured)
  select 'All Play No Work Hoodie', 'hoodie',
         'Oversized heavyweight hoodie with the All Play No Work print on the back, a game-console popsicle on the chest and a sleeve patch.',
         'Off-white', 2100, 2300,
         array['/images/products/all-play-1-front.jpg', '/images/products/all-play-2-back.jpg', '/images/products/all-play-3-model.jpg', '/images/products/all-play-4-duo.jpg'],
         true, true
  where not exists (select 1 from public.products where name = 'All Play No Work Hoodie')
  returning id
)
insert into public.product_stock (product_id, size, quantity, sort_order)
select id, s.size, 10, s.ord from new_product, (values ('M', 1), ('L', 2), ('XL', 3)) as s(size, ord);

-- Check: should list both hoodies
select name, color, price, compare_at_price from public.products order by created_at;
