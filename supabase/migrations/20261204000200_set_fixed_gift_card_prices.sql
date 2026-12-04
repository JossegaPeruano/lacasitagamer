do $$
declare
  v_usd_rate numeric;
  v_updated_at timestamptz := now();
  v_updated_rows integer;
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

  update public.product_pricing
     set current_cost_usd = null,
         fallback_cost_usd = null,
         current_supplier = null,
         current_seller_name = null,
         current_offer_url = null,
         profit_margin_percent = 0,
         applied_margin_percent = 0,
         final_price_usd = case variant_id
           when 'v-ps5-us' then 7.33
           when 'v-ps10-us' then 12.80
           when 'v-s10-glo' then 12.95
         end,
         final_price_bs = round(
           case variant_id
             when 'v-ps5-us' then 7.33
             when 'v-ps10-us' then 12.80
             when 'v-s10-glo' then 12.95
           end * v_usd_rate,
           2
         ),
         bcv_rate = v_usd_rate,
         price_checked_at = v_updated_at,
         updated_at = v_updated_at
   where variant_id in ('v-ps5-us', 'v-ps10-us', 'v-s10-glo');

  get diagnostics v_updated_rows = row_count;
  if v_updated_rows <> 3 then
    raise exception 'Se esperaban 3 variantes en public.product_pricing y se actualizaron %.', v_updated_rows;
  end if;
end;
$$;
