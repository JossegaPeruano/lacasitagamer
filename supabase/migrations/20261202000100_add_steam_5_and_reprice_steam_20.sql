do $$
declare
  v_bcv_rate numeric;
  v_updated_at timestamptz := now();
begin
  select rate
    into v_bcv_rate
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
      'v-s5-glo',
      'g-steam-5',
      0,
      'Steam / Gift Cards',
      'PC (Steam)',
      45,
      null,
      null,
      7.33,
      case when v_bcv_rate is null then null else round(7.33 * v_bcv_rate, 2) end,
      v_bcv_rate,
      0,
      v_updated_at,
      v_updated_at
    ),
    (
      'v-s20-glo',
      'g-steam-20',
      0,
      'Steam / Gift Cards',
      'PC (Steam)',
      120,
      null,
      null,
      22.80,
      case when v_bcv_rate is null then null else round(22.80 * v_bcv_rate, 2) end,
      v_bcv_rate,
      0,
      v_updated_at,
      v_updated_at
    )
  on conflict (variant_id) do update set
    product_id = excluded.product_id,
    profit_margin_percent = excluded.profit_margin_percent,
    category = excluded.category,
    platform = excluded.platform,
    stock = excluded.stock,
    current_cost_usd = null,
    fallback_cost_usd = null,
    final_price_usd = excluded.final_price_usd,
    final_price_bs = excluded.final_price_bs,
    bcv_rate = excluded.bcv_rate,
    applied_margin_percent = excluded.applied_margin_percent,
    price_checked_at = excluded.price_checked_at,
    updated_at = excluded.updated_at;
end;
$$;
