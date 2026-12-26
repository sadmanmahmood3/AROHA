-- AROHA — put the new studio shots first on each hoodie (front, then back), keeping all the current photos after them.
-- Paste into Supabase -> SQL Editor -> Run. Safe to run again (it won't add them twice).
update public.products
set images = array['/images/products/stay-fast-studio-front.jpg', '/images/products/stay-fast-studio-back.jpg']
  || array_remove(array_remove(images, '/images/products/stay-fast-studio-front.jpg'), '/images/products/stay-fast-studio-back.jpg')
where name ilike '%stay fast%';

update public.products
set images = array['/images/products/all-play-studio-front.jpg', '/images/products/all-play-studio-back.jpg']
  || array_remove(array_remove(images, '/images/products/all-play-studio-front.jpg'), '/images/products/all-play-studio-back.jpg')
where name ilike '%all play%';

-- Check: each hoodie should start with its studio front + back
select name, images from public.products order by name;
