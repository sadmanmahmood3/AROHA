-- AROHA — Victory Month prices. Paste into Supabase -> SQL Editor -> Run.
-- The crossed-out price stays at 2300 so the discount shows on the site.
update public.products set price = 1480, compare_at_price = 2300 where name ilike '%stay fast%';
update public.products set price = 1680, compare_at_price = 2300 where name ilike '%all play%';

-- Check: should list Black 1480 and Off-white 1680
select name, color, price, compare_at_price from public.products order by price;

-- When the campaign ends, put prices back, e.g.:
-- update public.products set price = 2100 where name ilike '%stay fast%' or name ilike '%all play%';
