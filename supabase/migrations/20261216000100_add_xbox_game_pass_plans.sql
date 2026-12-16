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

  if v_usd_rate is null or v_usd_rate <= 0 then
    raise exception 'No existe una tasa USD válida en public.exchange_rates.';
  end if;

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
      'v-gpe1m-glo', 's-gamepass-essential-1m', 0, 'Suscripciones', 'Multiplataforma', 50,
      null, null, 12.95, round(12.95 * v_usd_rate, 2), v_usd_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-gpe6m-glo', 's-gamepass-essential-6m', 0, 'Suscripciones', 'Multiplataforma', 50,
      null, null, 40.00, round(40.00 * v_usd_rate, 2), v_usd_rate, 0, v_updated_at, v_updated_at
    ),
    (
      'v-gpp1m-glo', 's-gamepass-premium-1m', 0, 'Suscripciones', 'Multiplataforma', 50,
      null, null, 17.65, round(17.65 * v_usd_rate, 2), v_usd_rate, 0, v_updated_at, v_updated_at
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
