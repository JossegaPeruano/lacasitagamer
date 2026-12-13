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
  values (
    'v-netflix-25', 'g-netflix-25', 0, 'Suscripciones', 'Netflix', 50,
    null, null, 27.50,
    case when v_usd_rate is null then null else round(27.50 * v_usd_rate, 2) end,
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
