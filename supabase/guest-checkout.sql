-- AROHA — order without signing in + influencer promo codes.
-- Paste this whole file into Supabase -> SQL Editor -> Run. Safe to run again.
--
-- What it does:
--   1. People can order without a Google sign-in (they give an email OR phone as contact).
--   2. A new "promo_codes" table. You add/stop codes from Admin -> Promo codes.
--   3. place_order now checks the promo code on the server and takes the % off
--      (on top of the bundle offer, after the bundle discount).

-- 1. Orders no longer need an account ---------------------------------------
alter table public.orders alter column user_id drop not null;
alter table public.orders alter column customer_email drop not null;
alter table public.orders add column if not exists contact text;
alter table public.orders add column if not exists promo_code text;
alter table public.orders add column if not exists promo_discount int not null default 0;
alter table public.orders add column if not exists discount int not null default 0;
create index if not exists orders_phone_idx on public.orders (phone, created_at desc);

-- 2. Promo codes ------------------------------------------------------------
create table if not exists public.promo_codes (
  code       text primary key check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  percent    int  not null check (percent between 1 and 90),
  owner      text,                         -- influencer's name / page
  active     boolean not null default true,
  max_uses   int check (max_uses is null or max_uses > 0),
  uses       int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.promo_codes enable row level security;
drop policy if exists "Admin manages promo codes" on public.promo_codes;
create policy "Admin manages promo codes" on public.promo_codes
  for all using (public.is_admin()) with check (public.is_admin());
-- Customers can't list the codes. They can only check one code they typed:
create or replace function public.check_promo(p_code text)
returns int
language sql stable security definer
set search_path = public
as $$
  select percent from public.promo_codes
  where code = upper(trim(coalesce(p_code, '')))
    and active and (max_uses is null or uses < max_uses);
$$;
revoke execute on function public.check_promo(text) from public;
grant  execute on function public.check_promo(text) to anon, authenticated;

-- 3. New place_order ----------------------------------------------------------
drop function if exists public.place_order(jsonb, text, text, text, text, text, text, text);

create or replace function public.place_order(
  p_items    jsonb,
  p_name     text,
  p_phone    text,
  p_address  text,
  p_area     text,
  p_payment  text,
  p_trx      text default null,
  p_note     text default null,
  p_contact  text default null,
  p_promo    text default null
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_email    text := auth.jwt() ->> 'email';
  v_contact  text := trim(coalesce(p_contact, ''));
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
  v_pieces   int := 0;
  v_combo    int;
  v_discount int := 0;
  v_code     text := nullif(upper(trim(coalesce(p_promo, ''))), '');
  v_pct      int;
  v_promo    int := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your bag is empty.';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'Too many items in one order.';
  end if;
  -- Contact: an email or a mobile number (signed-in people can leave it empty)
  if v_contact = '' then v_contact := coalesce(v_email, ''); end if;
  if v_contact ~ '@' then
    if v_contact !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_contact) > 120 then
      raise exception 'Please enter a valid email address.';
    end if;
    v_email := lower(v_contact);
  elsif regexp_replace(v_contact, '[^0-9]', '', 'g') ~ '^(88)?01[3-9][0-9]{8}$' then
    v_contact := regexp_replace(regexp_replace(v_contact, '[^0-9]', '', 'g'), '^88', '');
  else
    raise exception 'Please enter your email or mobile number under Contact.';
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

  -- Stop fake orders that would lock up stock: max 3 open orders per number per hour
  if (select count(*) from public.orders
      where phone = v_phone and status = 'pending'
        and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'You have placed several orders just now. Please wait, we will call you to confirm them.';
  end if;

  -- Promo code (checked here, so nobody can fake a discount in the browser)
  if v_code is not null then
    select percent into v_pct from public.promo_codes
    where code = v_code and active and (max_uses is null or uses < max_uses)
    for update;
    if v_pct is null then
      raise exception 'The promo code % is not valid any more. Remove it and try again.', v_code;
    end if;
  end if;

  select * into v_settings from public.site_settings where id = 1;
  v_fee := case when p_area = 'inside_dhaka'
                then coalesce(v_settings.delivery_inside, 70)
                else coalesce(v_settings.delivery_outside, 130) end;

  insert into public.orders (user_id, customer_email, contact, customer_name, phone, address,
                             delivery_area, payment_method, bkash_trx_id, note, delivery_fee, promo_code)
  values (v_uid, v_email, v_contact, trim(p_name), v_phone, trim(p_address),
          p_area, p_payment, nullif(trim(coalesce(p_trx, '')), ''), nullif(trim(coalesce(p_note, '')), ''),
          v_fee, case when v_pct is not null then v_code end)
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
    v_pieces := v_pieces + v_qty;
  end loop;

  -- Bundle offer: {"2":17,"3":20,"4":25} = % off the whole order by number of pieces
  if v_settings.combo_tiers is not null and v_pieces >= 2 then
    select (t.value)::int into v_combo
    from jsonb_each_text(v_settings.combo_tiers) as t
    where t.key::int <= v_pieces
    order by t.key::int desc
    limit 1;
    if v_combo is not null and v_combo > 0 then
      v_discount := round(v_subtotal * v_combo / 100.0)::int;
    end if;
  end if;

  -- Promo code: % off what's left after the bundle discount
  if v_pct is not null then
    v_promo := round((v_subtotal - v_discount) * v_pct / 100.0)::int;
    update public.promo_codes set uses = uses + 1 where code = v_code;
  end if;

  update public.orders
  set subtotal = v_subtotal, discount = v_discount, promo_discount = v_promo,
      total = v_subtotal - v_discount - v_promo + v_fee
  where id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_number,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'promo_code', case when v_pct is not null then v_code end,
    'promo_percent', v_pct,
    'promo_discount', v_promo,
    'delivery_fee', v_fee,
    'total', v_subtotal - v_discount - v_promo + v_fee
  );
end;
$$;
revoke execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text, text) from public;
grant  execute on function public.place_order(jsonb, text, text, text, text, text, text, text, text, text) to anon, authenticated;

-- Check
select column_name, is_nullable from information_schema.columns
where table_schema = 'public' and table_name = 'orders' and column_name in ('user_id', 'customer_email', 'contact', 'promo_code');
