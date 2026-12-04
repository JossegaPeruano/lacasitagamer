create table if not exists public.customer_email_links (
  email text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists customer_email_links_user_id_idx
  on public.customer_email_links (user_id);

alter table public.customer_email_links enable row level security;
revoke all on public.customer_email_links from anon, authenticated;
grant all on public.customer_email_links to service_role;

create or replace function public.link_my_sales_email()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  verified_email text := lower(nullif(trim(auth.jwt() ->> 'email'), ''));
begin
  if auth.uid() is null or verified_email is null then
    raise exception 'authentication required';
  end if;

  insert into public.customer_email_links (email, user_id)
  values (verified_email, auth.uid())
  on conflict (email) do nothing;
end;
$$;

create or replace function public.is_my_linked_customer_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.customer_email_links as email_link
    where email_link.user_id = auth.uid()
      and email_link.email = lower(coalesce(p_email, ''))
  );
$$;

create or replace function public.get_my_community_raffle_entries()
returns table (
  order_id uuid,
  ticket_count integer,
  order_total_usd numeric,
  cycle_number integer
)
language sql
stable
security definer
set search_path = public
as $$
  select entry.order_id, entry.ticket_count, entry.order_total_usd, cycle.cycle_number
  from public.community_raffle_entries as entry
  join public.community_raffle_cycles as cycle on cycle.id = entry.cycle_id
  where cycle.status = 'active'
    and auth.uid() is not null
    and exists (
      select 1
      from public.customer_email_links as email_link
      where email_link.user_id = auth.uid()
        and email_link.email = lower(coalesce(entry.customer_email, ''))
    );
$$;

drop policy if exists "Customers can read their own sales" on public.sales;
create policy "Customers can read their own sales"
  on public.sales
  for select
  to authenticated
  using (
    lower(coalesce(customer_info ->> 'email', '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.is_my_linked_customer_email(sales.customer_info ->> 'email')
  );

revoke all on function public.link_my_sales_email() from public, anon, authenticated;
revoke all on function public.is_my_linked_customer_email(text) from public, anon, authenticated;
revoke all on function public.get_my_community_raffle_entries() from public, anon, authenticated;
grant execute on function public.link_my_sales_email() to authenticated;
grant execute on function public.is_my_linked_customer_email(text) to authenticated;
grant execute on function public.get_my_community_raffle_entries() to authenticated;

create index if not exists sales_customer_email_idx
  on public.sales (lower(customer_info ->> 'email'));
