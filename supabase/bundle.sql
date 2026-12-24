-- AROHA — "buy more, save more" bundle offer + new prices.
-- Paste this whole file into Supabase -> SQL Editor -> Run. Safe to run again.
--
-- Discount on the whole order, by how many hoodies are in it:
--   2 hoodies = 17% off,  3 hoodies = 20% off,  4 or more = 25% off
-- To change the tiers later, edit the numbers and run just this line:
--   update public.site_settings set combo_tiers = '{"2":17,"3":20,"4":25}' where id = 1;
-- To switch the offer off:
--   update public.site_settings set combo_tiers = null where id = 1;

alter table public.site_settings add column if not exists combo_price int;
alter table public.site_settings add column if not exists combo_percent int;
alter table public.site_settings add column if not exists combo_tiers jsonb;
alter table public.orders add column if not exists discount int not null default 0;

update public.site_settings
set combo_tiers = '{"2":17,"3":20,"4":25}', combo_percent = null, combo_price = null
where id = 1;

-- New prices: 2100 shown crossed out
update public.products set price = 1180, compare_at_price = 2100 where name ilike '%stay fast%';
update public.products set price = 1350, compare_at_price = 2100 where name ilike '%all play%';

create or replace function public.place_order(
  p_items    jsonb,
  p_name     text,
  p_phone    text,
  p_address  text,
  p_area     text,
  p_payment  text,
  p_trx      text default null,
  p_note     text default null
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_email    text := auth.jwt() ->> 'email';
  v_phone    text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_settings public.site_settings%rowtype;
  v_item     jsonb;
  v_pid      uuid;
  v_size     text;
  v_qty      int;
  v_prod     public.products%rowtype;
  v_stock    int;
  v_subtotal int := 0;
  v_fee      int;
  v_order_id uuid;
  v_number   bigint;
  v_prices   int[] := '{}';
  v_combo    int;
  v_discount int := 0;
  i          int;
  n          int;
begin
  if v_uid is null or v_email is null then
    raise exception 'Please sign in with Google to place an order.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your bag is empty.';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'Too many items in one order.';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 100 then
    raise exception 'Please enter your full name.';
  end if;
  if v_phone !~ '^(88)?01[3-9][0-9]{8}$' then
    raise exception 'Please enter a valid Bangladeshi mobile number (e.g. 01XXXXXXXXX).';
  end if;
  if length(trim(coalesce(p_address, ''))) < 8 or length(p_address) > 500 then
    raise exception 'Please enter your full delivery address.';
  end if;
  if p_area not in ('inside_dhaka', 'outside_dhaka') then
    raise exception 'Please choose a delivery area.';
  end if;
  if p_payment not in ('cod', 'bkash') then
    raise exception 'Please choose a payment method.';
  end if;
  if p_payment = 'bkash' and length(trim(coalesce(p_trx, ''))) < 6 then
    raise exception 'Please enter your bKash transaction ID.';
  end if;
  if length(coalesce(p_note, '')) > 500 or length(coalesce(p_trx, '')) > 40 then
    raise exception 'Note or transaction ID is too long.';
  end if;

  v_phone := regexp_replace(v_phone, '^88', '');   -- store as 01XXXXXXXXX

  select * into v_settings from public.site_settings where id = 1;
  v_fee := case when p_area = 'inside_dhaka'
                then coalesce(v_settings.delivery_inside, 70)
                else coalesce(v_settings.delivery_outside, 130) end;

  insert into public.orders (user_id, customer_email, customer_name, phone, address,
                             delivery_area, payment_method, bkash_trx_id, note, delivery_fee)
  values (v_uid, v_email, trim(p_name), v_phone, trim(p_address),
          p_area, p_payment, nullif(trim(coalesce(p_trx, '')), ''), nullif(trim(coalesce(p_note, '')), ''), v_fee)
  returning id, order_number into v_order_id, v_number;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_pid  := (v_item ->> 'product_id')::uuid;
      v_qty  := (v_item ->> 'quantity')::int;
    exception when others then
      raise exception 'Something in your bag is not valid. Please remove it and try again.';
    end;
    v_size := v_item ->> 'size';
    if v_qty is null or v_qty < 1 or v_qty > 10 then
      raise exception 'You can order 1 to 10 pieces of each item.';
    end if;

    select * into v_prod from public.products where id = v_pid and is_active;
    if not found then
      raise exception 'An item in your bag is no longer available. Please remove it.';
    end if;

    select quantity into v_stock from public.product_stock
    where product_id = v_pid and size = v_size
    for update;
    if not found or v_stock < v_qty then
      raise exception '% (size %) is sold out or has fewer pieces left than you asked for.', v_prod.name, v_size;
    end if;

    update public.product_stock set quantity = quantity - v_qty
    where product_id = v_pid and size = v_size;

    insert into public.order_items (order_id, product_id, product_name, color, size, unit_price, quantity, image)
    values (v_order_id, v_pid, v_prod.name, v_prod.color, v_size, v_prod.price, v_qty, v_prod.images[1]);

    v_subtotal := v_subtotal + v_prod.price * v_qty;
    v_prices := v_prices || array_fill(v_prod.price, array[v_qty]);
  end loop;

  -- Bundle offer: the more hoodies in the order, the bigger the % off the whole order.
  -- site_settings.combo_tiers maps "pieces" -> "% off", e.g. {"2":17,"3":20,"4":25} (4 or more = 25%).
  n := coalesce(array_length(v_prices, 1), 0);
  if v_settings.combo_tiers is not null and n >= 2 then
    select (t.value)::int into v_combo
    from jsonb_each_text(v_settings.combo_tiers) as t
    where t.key::int <= n
    order by t.key::int desc
    limit 1;
    if v_combo is not null and v_combo > 0 then
      v_discount := round(v_subtotal * v_combo / 100.0)::int;
    end if;
  end if;

  update public.orders
  set subtotal = v_subtotal, discount = v_discount, total = v_subtotal - v_discount + v_fee
  where id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_number,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'delivery_fee', v_fee,
    'total', v_subtotal - v_discount + v_fee
  );
end;
$$;

-- Check
select combo_tiers from public.site_settings where id = 1;
select name, color, price, compare_at_price from public.products order by price;
