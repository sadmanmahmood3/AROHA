-- AROHA — back to normal prices (no sale), bundle offer 10 / 15 / 20% stays on.
-- Paste this whole file into Supabase -> SQL Editor -> Run. Safe to run again.

-- Both hoodies at the original ৳1,800, no crossed-out "was" price (so no "Sale" badge)
update public.products set price = 1800, compare_at_price = null where name ilike '%stay fast%';
update public.products set price = 1800, compare_at_price = null where name ilike '%all play%';

-- "Buy more, save more" bundle offer stays on, on the whole order:
--   2 hoodies = 10% off,  3 hoodies = 15% off,  4 or more = 20% off
-- To change the numbers later, edit them below and run just this line.
-- To switch the offer off completely, use:  set combo_tiers = null
update public.site_settings set combo_tiers = '{"2":10,"3":15,"4":20}', combo_percent = null, combo_price = null where id = 1;

-- Check
select name, color, price, compare_at_price from public.products order by name;
select combo_tiers from public.site_settings where id = 1;
