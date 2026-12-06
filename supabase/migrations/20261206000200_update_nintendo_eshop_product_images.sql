do $$
declare
  v_nintendo_product_ids text[] := array[
    'g-nin-5',
    'g-nin-10',
    'g-nin-20',
    'g-nin-50',
    'g-nin-65'
  ];
  v_image_url constant text := '/images/nintendo-eshop.svg';
begin
  if to_regclass('public.products') is null
     or not exists (
       select 1
         from information_schema.columns
        where table_schema = 'public'
          and table_name = 'products'
          and column_name = 'image_url'
     ) then
    return;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'id'
  ) then
    execute 'update public.products set image_url = $1 where id::text = any($2::text[])'
      using v_image_url, v_nintendo_product_ids;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'product_id'
  ) then
    execute 'update public.products set image_url = $1 where product_id::text = any($2::text[])'
      using v_image_url, v_nintendo_product_ids;
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'name'
  ) then
    execute 'update public.products set image_url = $1 where name ilike $2'
      using v_image_url, '%nintendo%eshop%';
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'products' and column_name = 'title'
  ) then
    execute 'update public.products set image_url = $1 where title ilike $2'
      using v_image_url, '%nintendo%eshop%';
  end if;
end;
$$;
