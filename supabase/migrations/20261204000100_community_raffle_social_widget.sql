create table if not exists public.community_raffle_cycles (
  id uuid primary key default gen_random_uuid(),
  cycle_number integer not null default 1 check (cycle_number > 0),
  prize_title text not null default 'Steam Gift Card $20 USD',
  prize_image_url text,
  next_prize_title text default 'EA Sports FC / PlayStation $20 USD',
  next_prize_image_url text,
  target_amount_usd numeric(12, 2) not null default 400.00 check (target_amount_usd > 0),
  current_amount_usd numeric(12, 2) not null default 0 check (current_amount_usd >= 0),
  status text not null default 'active' check (status in ('active', 'completed')),
  winner_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists community_raffle_one_active_cycle_idx
  on public.community_raffle_cycles (status) where status = 'active';

create table if not exists public.social_widget_config (
  id boolean primary key default true check (id),
  instagram_handle text not null default '@lacasitagamer',
  instagram_url text not null default 'https://www.instagram.com/lacasitagamer/',
  followers_display text not null default '',
  banner_message text not null default 'Es nuestro portal de información de últimas noticias, precios y sorteos. ¡Síguenos ahí!',
  posts jsonb not null default '[]'::jsonb check (jsonb_typeof(posts) = 'array' and jsonb_array_length(posts) <= 3),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_raffle_entries (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.community_raffle_cycles(id) on delete cascade,
  order_id uuid not null,
  ticket_count integer not null default 1 check (ticket_count > 0),
  buyer_label text not null,
  created_at timestamptz not null default now(),
  unique (cycle_id, order_id)
);

create table if not exists public.community_raffle_sales (
  sale_id uuid primary key references public.sales(id) on delete cascade,
  cycle_id uuid not null references public.community_raffle_cycles(id) on delete cascade,
  amount_usd numeric(12, 2) not null check (amount_usd > 0),
  created_at timestamptz not null default now()
);

create index if not exists community_raffle_entries_cycle_idx
  on public.community_raffle_entries (cycle_id, created_at);

alter table public.community_raffle_cycles enable row level security;
alter table public.social_widget_config enable row level security;
alter table public.community_raffle_entries enable row level security;
alter table public.community_raffle_sales enable row level security;

revoke all on public.community_raffle_cycles, public.social_widget_config,
  public.community_raffle_entries, public.community_raffle_sales from anon, authenticated;
grant select on public.community_raffle_cycles, public.social_widget_config to anon, authenticated;
grant all on public.community_raffle_cycles, public.social_widget_config,
  public.community_raffle_entries, public.community_raffle_sales to service_role;

drop policy if exists "Community cycles are publicly readable" on public.community_raffle_cycles;
create policy "Community cycles are publicly readable"
  on public.community_raffle_cycles for select to anon, authenticated using (true);

drop policy if exists "Social widget config is publicly readable" on public.social_widget_config;
create policy "Social widget config is publicly readable"
  on public.social_widget_config for select to anon, authenticated using (true);

insert into public.community_raffle_cycles (cycle_number, prize_title, next_prize_title, target_amount_usd)
select 1, 'Steam Gift Card $20 USD', 'EA Sports FC / PlayStation $20 USD', 400.00
where not exists (select 1 from public.community_raffle_cycles);

insert into public.social_widget_config (id)
values (true)
on conflict (id) do nothing;

create or replace function public.touch_community_raffle_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists touch_community_raffle_updated_at on public.community_raffle_cycles;
create trigger touch_community_raffle_updated_at
before update on public.community_raffle_cycles
for each row execute function public.touch_community_raffle_updated_at();

drop trigger if exists touch_social_widget_updated_at on public.social_widget_config;
create trigger touch_social_widget_updated_at
before update on public.social_widget_config
for each row execute function public.touch_community_raffle_updated_at();

create or replace function public.credit_community_raffle_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  active_cycle public.community_raffle_cycles%rowtype;
  first_name text;
  last_name text;
  masked_name text;
begin
  if new.status not in ('aprobado', 'completado')
    or (tg_op = 'UPDATE' and old.status in ('aprobado', 'completado')) then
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

  update public.community_raffle_cycles
  set current_amount_usd = current_amount_usd + new.total
  where id = active_cycle.id;

  first_name := split_part(trim(coalesce(new.customer_info ->> 'name', 'Cliente')), ' ', 1);
  last_name := split_part(trim(coalesce(new.customer_info ->> 'name', '')), ' ', 2);
  masked_name := case
    when length(first_name) > 1 then left(first_name, 1) || repeat('*', greatest(length(first_name) - 2, 1)) || right(first_name, 1)
    else coalesce(nullif(first_name, ''), 'C') || '***'
  end;
  if last_name <> '' then
    masked_name := masked_name || ' ' || left(last_name, 1) || '.';
  end if;

  insert into public.community_raffle_entries (cycle_id, order_id, ticket_count, buyer_label)
  values (active_cycle.id, new.order_id, 1, masked_name)
  on conflict (cycle_id, order_id) do nothing;

  return new;
end;
$$;

drop trigger if exists credit_community_raffle_sale on public.sales;
create trigger credit_community_raffle_sale
after insert or update of status on public.sales
for each row execute function public.credit_community_raffle_sale();

create or replace function public.draw_community_raffle_winner(p_cycle_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_cycle public.community_raffle_cycles%rowtype;
  selected_winner text;
begin
  select * into selected_cycle
  from public.community_raffle_cycles
  where id = p_cycle_id and status = 'active'
  for update;

  if not found or selected_cycle.current_amount_usd < selected_cycle.target_amount_usd then
    raise exception 'cycle not eligible';
  end if;

  select buyer_label into selected_winner
  from public.community_raffle_entries
  where cycle_id = p_cycle_id and ticket_count > 0
  order by random()
  limit 1;

  if selected_winner is null then
    raise exception 'cycle not eligible';
  end if;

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
  select count(*)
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
    cycle_number, prize_title, prize_image_url, next_prize_title,
    next_prize_image_url, target_amount_usd, winner_label
  ) values (
    previous_cycle.cycle_number + 1,
    coalesce(previous_cycle.next_prize_title, previous_cycle.prize_title),
    previous_cycle.next_prize_image_url,
    previous_cycle.prize_title,
    previous_cycle.prize_image_url,
    previous_cycle.target_amount_usd,
    previous_cycle.winner_label
  )
  returning id into new_cycle_id;

  return new_cycle_id;
end;
$$;

revoke all on function public.draw_community_raffle_winner(uuid) from public, anon, authenticated;
revoke all on function public.get_public_raffle_ticket_count(uuid) from public, anon, authenticated;
revoke all on function public.start_community_raffle_cycle() from public, anon, authenticated;
grant execute on function public.draw_community_raffle_winner(uuid) to service_role;
grant execute on function public.get_public_raffle_ticket_count(uuid) to anon, authenticated;
grant execute on function public.start_community_raffle_cycle() to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_raffle_cycles'
    ) then
      alter publication supabase_realtime add table public.community_raffle_cycles;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'social_widget_config'
    ) then
      alter publication supabase_realtime add table public.social_widget_config;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'community_raffle_entries'
    ) then
      alter publication supabase_realtime add table public.community_raffle_entries;
    end if;
  end if;
end;
$$;
