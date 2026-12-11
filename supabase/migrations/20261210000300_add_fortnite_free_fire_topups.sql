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
    ('v-fn-saldo15-glo', 'm-fortnite-15', 0, 'Monedas', 'Epic Games', 50, null, null, 17.65,
      case when v_usd_rate is null then null else round(17.65 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at),
    ('v-fn-saldo20-glo', 'm-fortnite-20', 0, 'Monedas', 'Epic Games', 50, null, null, 23.65,
      case when v_usd_rate is null then null else round(23.65 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at),
    ('v-fn-saldo50-glo', 'm-fortnite-50', 0, 'Monedas', 'Epic Games', 50, null, null, 53.40,
      case when v_usd_rate is null then null else round(53.40 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at),
    ('v-fn-saldo100-glo', 'm-fortnite-100', 0, 'Monedas', 'Epic Games', 50, null, null, 103.75,
      case when v_usd_rate is null then null else round(103.75 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at),
    ('v-ff-310-31-glo', 'm-freefire-310', 0, 'Monedas', 'Garena Free Fire', 100, null, null, 5.90,
      case when v_usd_rate is null then null else round(5.90 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at),
    ('v-ff-1060-glo', 'm-freefire-1060', 0, 'Monedas', 'Garena Free Fire', 100, null, null, 13.65,
      case when v_usd_rate is null then null else round(13.65 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at),
    ('v-ff-2180-218-glo', 'm-freefire-2180', 0, 'Monedas', 'Garena Free Fire', 100, null, null, 24.00,
      case when v_usd_rate is null then null else round(24.00 * v_usd_rate, 2) end,
      v_usd_rate, 0, v_updated_at, v_updated_at)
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
  v_fortnite_product_ids text[] := array[
    'm-fortnite-15',
    'm-fortnite-20',
    'm-fortnite-50',
    'm-fortnite-100'
  ];
  v_free_fire_product_ids text[] := array[
    'm-freefire-310',
    'm-freefire-1060',
    'm-freefire-2180'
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
      using '/images/products/fortnite-vbucks.svg', v_fortnite_product_ids;
    execute 'update public.products set image_url = $1 where id::text = any($2::text[])'
      using '/images/products/free-fire-diamonds.svg', v_free_fire_product_ids;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'product_id'
  ) then
    execute 'update public.products set image_url = $1 where product_id::text = any($2::text[])'
      using '/images/products/fortnite-vbucks.svg', v_fortnite_product_ids;
    execute 'update public.products set image_url = $1 where product_id::text = any($2::text[])'
      using '/images/products/free-fire-diamonds.svg', v_free_fire_product_ids;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'name'
  ) then
    execute 'update public.products set image_url = $1 where name ilike $2'
      using '/images/products/fortnite-vbucks.svg', '%fortnite%';
    execute 'update public.products set image_url = $1 where name ilike $2'
      using '/images/products/free-fire-diamonds.svg', '%free fire%';
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'title'
  ) then
    execute 'update public.products set image_url = $1 where title ilike $2'
      using '/images/products/fortnite-vbucks.svg', '%fortnite%';
    execute 'update public.products set image_url = $1 where title ilike $2'
      using '/images/products/free-fire-diamonds.svg', '%free fire%';
  end if;
end;
$$;
