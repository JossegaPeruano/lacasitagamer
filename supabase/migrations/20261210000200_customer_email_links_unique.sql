do $$
begin
  if not exists (
    select 1
    from pg_constraint as constraint_row
    where constraint_row.conrelid = 'public.customer_email_links'::regclass
      and constraint_row.contype in ('p', 'u')
      and constraint_row.conkey = array[
        (
          select attribute_row.attnum::smallint
          from pg_attribute as attribute_row
          where attribute_row.attrelid = constraint_row.conrelid
            and attribute_row.attname = 'email'
            and not attribute_row.attisdropped
        )
      ]::smallint[]
  ) then
    alter table public.customer_email_links
      add constraint customer_email_links_email_key unique (email);
  end if;
end;
$$;

notify pgrst, 'reload schema';
