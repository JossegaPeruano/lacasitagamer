alter table public.community_raffle_cycles
  add column if not exists game_1_title text not null default 'Steam Gift Card $20 USD',
  add column if not exists game_1_image_url text,
  add column if not exists game_2_title text not null default 'PlayStation Network Card $10 USD (USA)',
  add column if not exists game_2_image_url text,
  add column if not exists banner_subtitle text not null default 'Estos dos juegos están en la bolsa de recompensas quincenal',
  add column if not exists manual_adjustment_usd numeric(12, 2) not null default 0;

alter table public.community_raffle_entries
  add column if not exists customer_key text,
  add column if not exists customer_name text,
  add column if not exists customer_email text,
  add column if not exists customer_phone text,
  add column if not exists order_total_usd numeric(12, 2) not null default 0;

with entry_customer_data as (
  select
    entry.id as entry_id,
    entry.order_id,
    coalesce(sum(raffle_sale.amount_usd) filter (where sale.id is not null), 0)::numeric(12, 2) as order_total_usd,
    max(sale.customer_info ->> 'name') as customer_name,
    max(lower(nullif(trim(sale.customer_info ->> 'email'), ''))) as customer_email,
    max(nullif(trim(sale.customer_info ->> 'phone'), '')) as customer_phone
  from public.community_raffle_entries as entry
  left join public.community_raffle_sales as raffle_sale
    on raffle_sale.cycle_id = entry.cycle_id
  left join public.sales as sale
    on sale.id = raffle_sale.sale_id
   and sale.order_id = entry.order_id
  group by entry.id, entry.order_id
)
update public.community_raffle_entries as entry
set customer_name = data.customer_name,
    customer_email = data.customer_email,
    customer_phone = data.customer_phone,
    customer_key = coalesce(
      case when data.customer_email is not null then 'email:' || data.customer_email end,
      case
        when regexp_replace(coalesce(data.customer_phone, ''), '[^0-9]', '', 'g') <> ''
          then 'phone:' || regexp_replace(data.customer_phone, '[^0-9]', '', 'g')
      end,
      case when nullif(lower(trim(data.customer_name)), '') is not null
        then 'name:' || lower(trim(data.customer_name))
      end,
      'order:' || data.order_id::text
    ),
    order_total_usd = data.order_total_usd,
    ticket_count = 1 + floor(data.order_total_usd / 5)::integer
from entry_customer_data as data
where entry.id = data.entry_id;

alter table public.community_raffle_entries
  alter column customer_key set not null;

create index if not exists community_raffle_entries_customer_idx
  on public.community_raffle_entries (cycle_id, customer_key);

update public.community_raffle_cycles as cycle
set manual_adjustment_usd = cycle.current_amount_usd - coalesce((
  select sum(raffle_sale.amount_usd)
  from public.community_raffle_sales as raffle_sale
  where raffle_sale.cycle_id = cycle.id
), 0);

insert into public.community_raffle_cycles (
  cycle_number,
  prize_title,
  next_prize_title,
  game_1_title,
  game_2_title,
  banner_subtitle,
  target_amount_usd,
  status
)
select
  1,
  'Bolsa de Recompensas Quincenal',
  'Próximos premios por anunciar',
  'Steam Gift Card $20 USD',
  'PlayStation Network Card $10 USD (USA)',
  'Estos dos juegos están en la bolsa de recompensas quincenal',
  400.00,
  'active'
where not exists (select 1 from public.community_raffle_cycles)
on conflict do nothing;

revoke all on public.community_raffle_entries from anon;
grant select on public.community_raffle_entries to authenticated;

drop policy if exists "Admins can read raffle participants" on public.community_raffle_entries;
create policy "Admins can read raffle participants"
  on public.community_raffle_entries
  for select
  to authenticated
  using (
    auth.jwt() -> 'app_metadata' ->> 'role' = 'admin'
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'admin@lacasitagamer.com'
  );

create or replace function public.credit_community_raffle_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  active_cycle public.community_raffle_cycles%rowtype;
  order_total numeric(12, 2);
  first_name text;
  last_name text;
  customer_name text;
  customer_email text;
  customer_phone text;
  customer_key text;
  masked_name text;
begin
  if new.status not in ('aprobado', 'completado', 'entregado')
    or (tg_op = 'UPDATE' and old.status in ('aprobado', 'completado', 'entregado')) then
    return new;
  end if;

  select * into active_cycle
  from public.community_raffle_cycles
  where status = 'active'
  order by cycle_number desc
  limit 1
  for update;

  if not found then
    return new;
  end if;

  insert into public.community_raffle_sales (sale_id, cycle_id, amount_usd)
  values (new.id, active_cycle.id, new.total)
  on conflict (sale_id) do nothing;

  if not found then
    return new;
  end if;

  select coalesce(sum(raffle_sale.amount_usd), 0)::numeric(12, 2)
    into order_total
    from public.community_raffle_sales as raffle_sale
    join public.sales as sale on sale.id = raffle_sale.sale_id
   where raffle_sale.cycle_id = active_cycle.id
     and sale.order_id = new.order_id;

  update public.community_raffle_cycles
     set current_amount_usd = (
       select coalesce(sum(raffle_sale.amount_usd), 0)
       from public.community_raffle_sales as raffle_sale
       where raffle_sale.cycle_id = active_cycle.id
     ) + manual_adjustment_usd
   where id = active_cycle.id;

  customer_name := nullif(trim(new.customer_info ->> 'name'), '');
  customer_email := lower(nullif(trim(new.customer_info ->> 'email'), ''));
  customer_phone := nullif(trim(new.customer_info ->> 'phone'), '');
  customer_key := coalesce(
    case when customer_email is not null then 'email:' || customer_email end,
    case
      when regexp_replace(coalesce(customer_phone, ''), '[^0-9]', '', 'g') <> ''
        then 'phone:' || regexp_replace(customer_phone, '[^0-9]', '', 'g')
    end,
    case when customer_name is not null then 'name:' || lower(customer_name) end,
    'order:' || new.order_id::text
  );

  first_name := split_part(coalesce(customer_name, 'Cliente'), ' ', 1);
  last_name := split_part(coalesce(customer_name, ''), ' ', 2);
  masked_name := case
    when length(first_name) > 1 then left(first_name, 1) || repeat('*', greatest(length(first_name) - 2, 1)) || right(first_name, 1)
    else coalesce(nullif(first_name, ''), 'C') || '***'
  end;
  if last_name <> '' then
    masked_name := masked_name || ' ' || left(last_name, 1) || '.';
  end if;

  insert into public.community_raffle_entries (
    cycle_id,
    order_id,
    ticket_count,
    buyer_label,
    customer_key,
    customer_name,
    customer_email,
    customer_phone,
    order_total_usd
  )
  values (
    active_cycle.id,
    new.order_id,
    1 + floor(order_total / 5)::integer,
    masked_name,
    customer_key,
    customer_name,
    customer_email,
    customer_phone,
    order_total
  )
  on conflict (cycle_id, order_id) do update
  set ticket_count = excluded.ticket_count,
      buyer_label = excluded.buyer_label,
      customer_key = excluded.customer_key,
      customer_name = excluded.customer_name,
      customer_email = excluded.customer_email,
      customer_phone = excluded.customer_phone,
      order_total_usd = excluded.order_total_usd;

  return new;
end;
$$;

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
  active_cycle public.community_raffle_cycles%rowtype;
  approved_amount numeric(12, 2);
begin
  if p_current_amount_usd is null or p_current_amount_usd < 0 or p_current_amount_usd > 1000000 then
    raise exception 'progress amount is invalid';
  end if;

  select * into active_cycle
  from public.community_raffle_cycles
  where id = p_cycle_id and status = 'active'
  for update;

  if not found then
    raise exception 'cycle is not active';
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

create or replace function public.draw_community_raffle_winner(p_cycle_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_cycle public.community_raffle_cycles%rowtype;
  selected_winner text;
  total_tickets bigint;
  winning_ticket bigint;
begin
  select * into selected_cycle
  from public.community_raffle_cycles
  where id = p_cycle_id and status = 'active'
  for update;

  if not found or selected_cycle.current_amount_usd < selected_cycle.target_amount_usd then
    raise exception 'cycle not eligible';
  end if;

  select coalesce(sum(ticket_count), 0)::bigint into total_tickets
  from public.community_raffle_entries
  where cycle_id = p_cycle_id and ticket_count > 0;

  if total_tickets = 0 then
    raise exception 'cycle not eligible';
  end if;

  winning_ticket := floor(random() * total_tickets)::bigint + 1;

  select buyer_label into selected_winner
  from (
    select buyer_label, sum(ticket_count) over (order by created_at, order_id) as ticket_ceiling
    from public.community_raffle_entries
    where cycle_id = p_cycle_id and ticket_count > 0
  ) as weighted_entries
  where ticket_ceiling >= winning_ticket
  order by ticket_ceiling
  limit 1;

  update public.community_raffle_cycles
  set status = 'completed', winner_label = selected_winner
  where id = p_cycle_id;

  return selected_winner;
end;
$$;

create or replace function public.get_public_raffle_ticket_count(p_cycle_id uuid)
returns bigint
language sql
security definer
set search_path = public
as $$
  select coalesce(sum(ticket_count), 0)::bigint
  from public.community_raffle_entries
  where cycle_id = p_cycle_id and ticket_count > 0;
$$;

create or replace function public.start_community_raffle_cycle()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  previous_cycle public.community_raffle_cycles%rowtype;
  new_cycle_id uuid;
begin
  if exists (select 1 from public.community_raffle_cycles where status = 'active') then
    raise exception 'cycle already active';
  end if;

  select * into previous_cycle
  from public.community_raffle_cycles
  order by cycle_number desc
  limit 1
  for update;

  if not found or previous_cycle.status <> 'completed' then
    raise exception 'previous cycle must be completed';
  end if;

  insert into public.community_raffle_cycles (
    cycle_number,
    prize_title,
    prize_image_url,
    next_prize_title,
    next_prize_image_url,
    target_amount_usd,
    winner_label,
    game_1_title,
    game_1_image_url,
    game_2_title,
    game_2_image_url,
    banner_subtitle
  ) values (
    previous_cycle.cycle_number + 1,
    coalesce(previous_cycle.next_prize_title, previous_cycle.prize_title),
    previous_cycle.next_prize_image_url,
    previous_cycle.prize_title,
    previous_cycle.prize_image_url,
    previous_cycle.target_amount_usd,
    previous_cycle.winner_label,
    previous_cycle.game_1_title,
    previous_cycle.game_1_image_url,
    previous_cycle.game_2_title,
    previous_cycle.game_2_image_url,
    previous_cycle.banner_subtitle
  )
  returning id into new_cycle_id;

  return new_cycle_id;
end;
$$;

revoke all on function public.draw_community_raffle_winner(uuid) from public, anon, authenticated;
revoke all on function public.set_community_raffle_progress(uuid, numeric) from public, anon, authenticated;
revoke all on function public.get_public_raffle_ticket_count(uuid) from public, anon, authenticated;
revoke all on function public.start_community_raffle_cycle() from public, anon, authenticated;
grant execute on function public.draw_community_raffle_winner(uuid) to service_role;
grant execute on function public.set_community_raffle_progress(uuid, numeric) to service_role;
grant execute on function public.get_public_raffle_ticket_count(uuid) to anon, authenticated;
grant execute on function public.start_community_raffle_cycle() to service_role;
