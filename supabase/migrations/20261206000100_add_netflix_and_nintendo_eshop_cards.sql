do $$
declare
  v_usd_rate numeric;
  v_updated_at timestamptz := now();
begin
  select rate
    into v_usd_rate
    from public.exchange_rates
   where currency = 'USD'
   order by updated_at desc
   limit 1;

  insert into public.product_pricing (
    variant_id,
    product_id,
    profit_margin_percent,
    category,
    platform,
    stock,
    current_cost_usd,
    fallback_cost_usd,
    final_price_usd,
    final_price_bs,
    bcv_rate,
    applied_margin_percent,
    price_checked_at,
    updated_at
  )
  values
    (
      'v-netflix-15', 'g-netflix-15', 0, 'Suscripciones', 'Netflix', 50,
      null, null, 17.60,
      case when v_usd_rate is null then null else round(17.60 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-n5-us', 'g-nin-5', 0, 'Nintendo eShop / Gift Cards', 'Nintendo Switch', 25,
      null, null, 7.95,
      case when v_usd_rate is null then null else round(7.95 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-n10-us', 'g-nin-10', 0, 'Nintendo eShop / Gift Cards', 'Nintendo Switch', 25,
      null, null, 13.90,
      case when v_usd_rate is null then null else round(13.90 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-n65-us', 'g-nin-65', 0, 'Nintendo eShop / Gift Cards', 'Nintendo Switch', 25,
      null, null, 68.10,
      case when v_usd_rate is null then null else round(68.10 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at
    )
  on conflict (variant_id) do update set
    product_id = excluded.product_id,
    profit_margin_percent = excluded.profit_margin_percent,
    category = excluded.category,
    platform = excluded.platform,
    stock = excluded.stock,
    current_cost_usd = null,
    fallback_cost_usd = null,
    current_supplier = null,
    current_seller_name = null,
    current_offer_url = null,
    final_price_usd = excluded.final_price_usd,
    final_price_bs = excluded.final_price_bs,
    bcv_rate = excluded.bcv_rate,
    applied_margin_percent = 0,
    price_checked_at = excluded.price_checked_at,
    updated_at = excluded.updated_at;
end;
$$;

do $$
declare
  v_roblox_product_ids text[] := array[
    'g-roblox-10',
    'g-roblox-20',
    'g-roblox-75',
    'm-roblox-800',
    'm-roblox-2000'
  ];
begin
  if to_regclass('public.products') is null
     or not exists (
       select 1
         from information_schema.columns
        where table_schema = 'public'
          and table_name = 'products'
          and column_name = 'image_url'
     ) then
    return;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'id'
  ) then
    execute 'update public.products set image_url = $1 where id::text = any($2::text[])'
      using '/images/roblox-gift-card.svg', v_roblox_product_ids;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'product_id'
  ) then
    execute 'update public.products set image_url = $1 where product_id::text = any($2::text[])'
      using '/images/roblox-gift-card.svg', v_roblox_product_ids;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'name'
  ) then
    execute 'update public.products set image_url = $1 where name ilike $2'
      using '/images/roblox-gift-card.svg', '%roblox%';
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'title'
  ) then
    execute 'update public.products set image_url = $1 where title ilike $2'
      using '/images/roblox-gift-card.svg', '%roblox%';
  end if;
end;
$$;
