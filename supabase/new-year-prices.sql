-- AROHA — prices for the rest of December. Paste into Supabase -> SQL Editor -> Run.
-- 1800 is shown crossed out; black 1250, off-white 1480.
update public.products set price = 1250, compare_at_price = 1800 where name ilike '%stay fast%';
update public.products set price = 1480, compare_at_price = 1800 where name ilike '%all play%';

-- Check: should list Black 1250 / 1800 and Off-white 1480 / 1800
select name, color, price, compare_at_price from public.products order by price;

-- After 31 December, set the normal price again, e.g. 1800 with no discount:
-- update public.products set price = 1800, compare_at_price = null where name ilike '%stay fast%' or name ilike '%all play%';
