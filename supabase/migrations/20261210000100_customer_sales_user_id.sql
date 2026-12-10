alter table public.sales
  add column if not exists user_id uuid references auth.users(id) on delete set null;

update public.sales as sale
set user_id = email_link.user_id
from public.customer_email_links as email_link
where lower(trim(coalesce(sale.customer_info ->> 'email', ''))) = email_link.email
  and sale.user_id is null;

create index if not exists sales_user_id_idx
  on public.sales (user_id)
  where user_id is not null;

drop policy if exists "Customers can read their own sales" on public.sales;
create policy "Customers can read their own sales"
  on public.sales
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or lower(trim(coalesce(customer_info ->> 'email', '')))
      = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    or public.is_my_linked_customer_email(customer_info ->> 'email')
  );
