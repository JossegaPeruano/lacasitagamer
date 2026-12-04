alter table public.community_raffle_cycles
  add column if not exists voting_active boolean not null default false,
  add column if not exists voting_message text not null default '¿Cuál será el próximo sorteo? Tú decides, vota en Instagram.',
  add column if not exists voting_url text;

create or replace function public.set_community_raffle_progress(
  p_cycle_id uuid,
  p_current_amount_usd numeric
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_cycle public.community_raffle_cycles%rowtype;
  approved_amount numeric(12, 2);
begin
  if p_current_amount_usd is null or p_current_amount_usd < 0 or p_current_amount_usd > 1000000 then
    raise exception 'progress amount is invalid';
  end if;

  select * into selected_cycle
  from public.community_raffle_cycles
  where id = p_cycle_id
  for update;

  if not found then
    raise exception 'cycle does not exist';
  end if;

  select coalesce(sum(amount_usd), 0)::numeric(12, 2)
    into approved_amount
    from public.community_raffle_sales
   where cycle_id = p_cycle_id;

  update public.community_raffle_cycles
     set manual_adjustment_usd = p_current_amount_usd - approved_amount,
         current_amount_usd = p_current_amount_usd
   where id = p_cycle_id;

  return p_current_amount_usd;
end;
$$;
