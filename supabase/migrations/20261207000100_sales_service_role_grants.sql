alter table public.sales enable row level security;

revoke insert, update, delete on public.sales from anon, authenticated;

grant select, insert, update, delete on public.sales to service_role;
