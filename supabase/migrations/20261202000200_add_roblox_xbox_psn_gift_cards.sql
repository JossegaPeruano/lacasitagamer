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
      'v-rb10-us', 'g-roblox-10', 0, 'Roblox / Gift Cards', 'Roblox', 50,
      null, null, 13.20,
      case when v_bcv_rate is null then null else round(13.20 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-rb20-us', 'g-roblox-20', 0, 'Roblox / Gift Cards', 'Roblox', 45,
      null, null, 22.80,
      case when v_bcv_rate is null then null else round(22.80 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-rb75-us', 'g-roblox-75', 0, 'Roblox / Gift Cards', 'Roblox', 25,
      null, null, 78.70,
      case when v_bcv_rate is null then null else round(78.70 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-x10-us', 'g-xbox-10', 0, 'Xbox / Gift Cards', 'Multiplataforma', 40,
      null, null, 12.95,
      case when v_bcv_rate is null then null else round(12.95 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-x20-us', 'g-xbox-20', 0, 'Xbox / Gift Cards', 'Multiplataforma', 30,
      null, null, 22.90,
      case when v_bcv_rate is null then null else round(22.90 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-x40-us', 'g-xbox-40', 0, 'Xbox / Gift Cards', 'Multiplataforma', 25,
      null, null, 44.50,
      case when v_bcv_rate is null then null else round(44.50 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-ps20-us', 'g-psn-20', 0, 'PlayStation / Gift Cards', 'PlayStation', 40,
      null, null, 23.40,
      case when v_bcv_rate is null then null else round(23.40 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-ps50-us', 'g-psn-50', 0, 'PlayStation / Gift Cards', 'PlayStation 5', 40,
      null, null, 53.99,
      case when v_bcv_rate is null then null else round(53.99 * v_bcv_rate, 2) end,
      v_bcv_rate, 0, v_updated_at, v_updated_at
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
