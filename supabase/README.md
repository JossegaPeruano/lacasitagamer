# Precios de proveedores

1. Ejecuta `migrations/20261109000000_supplier_pricing.sql` en el SQL Editor de Supabase. La migración crea las tablas de configuración y caché, desactiva el acceso directo desde `anon`/`authenticated` y agrega URLs de ejemplo para la variante `v-s10-glo`.
2. En Supabase Auth, crea la cuenta administrativa y asigna `{"role":"admin"}` a su `app_metadata` desde un entorno confiable. No asignes este rol desde el cliente.
3. Configura en local y en Vercel las variables de `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` es solo para el servidor; nunca la uses con el prefijo `NEXT_PUBLIC_`.
4. Inicia sesión con la cuenta administrativa, abre **Acceso Admin → Proveedores**, elige una variante y pulsa **Actualizar y comparar**. La comparación se guarda en Supabase y los clientes solo reciben `final_usd` y `final_bs`.

Las URLs solo se consultan en HTTPS y los hosts están limitados a `g2a.com`, `eneba.com` y `eldorado.gg`. La extracción HTML puede no funcionar si un proveedor cambia su página o bloquea solicitudes; en ese caso se usa `fallback_cost_usd`, cuando está configurado. El enlace de compra abre el sitio del proveedor para que una persona revise y complete su compra.

## Precios fijos de tarjetas PSN y Steam

Ejecuta `migrations/20261204000200_set_fixed_gift_card_prices.sql` para fijar `v-ps5-us` en USD 7.33, `v-ps10-us` en USD 12.80 y `v-s10-glo` en USD 12.95 con la última tasa USD guardada. Estas variantes quedan fuera de la sincronización automática de costos para conservar esos precios; las rutas de actualización de tasa continúan recalculando sus equivalentes en Bs.

## Tasa Binance P2P

1. Ejecuta `migrations/20261109160000_binance_exchange_rate.sql` en el SQL Editor de Supabase para crear el caché privado de tasas.
2. Configura `CRON_SECRET` como variable de entorno en Vercel y en el entorno local si necesitas probar la ruta de cron. No la expongas con el prefijo `NEXT_PUBLIC_`.
3. La ruta `/api/cron/binance-rate` actualiza la tasa de Binance P2P de ese flujo. Este repositorio no incluye `vercel.json`; configura el scheduler en Vercel o un scheduler externo y llama la ruta con `Authorization: Bearer <CRON_SECRET>`.
4. La tasa almacenada es la mediana de hasta diez ofertas válidas de venta USDT/VES devueltas por Binance P2P. La disponibilidad del cron programado depende del plan de Vercel; si el plan no admite esta frecuencia, configura un scheduler externo para llamar la misma ruta con `Authorization: Bearer <CRON_SECRET>`.

## Tasa Binance P2P y precios del catálogo

- Ejecuta `migrations/20261110182000_exchange_rates_currency.sql` para agregar `exchange_rates.currency`; luego ejecuta `migrations/20261127000100_binance_p2p_primary_rate.sql` para hacer Binance P2P la fuente principal, retirar la tasa BCV antigua y guardar el origen correcto. Ejecuta también `migrations/20261127000300_binance_p2p_buy_rate_grants.sql` para dar permisos de lectura/escritura a `service_role` y forzar una consulta nueva en vez de reutilizar la tasa anterior.
- Ejecuta `migrations/20261110183000_steam_pricing_upsert_defaults.sql` para que el upsert limitado de la variante Steam complete los campos obligatorios `product_id` y `profit_margin_percent` sin enviarlos desde la ruta.
- Ejecuta `migrations/20261110190000_supplier_price_check_history.sql` para convertir `supplier_price_checks` en un historial con un ID propio, sin unicidad por variante/proveedor.
- `/api/bcv-rate` consulta `https://api.montosve.com/v1/fx/rates?trade_type=buy` con `MONTOSVE_API_KEY` en `X-API-Key`; acepta únicamente la fila de `data[]` con `market: "binance_p2p"`, `currency_pair: "USDT/VES"` y `trade_type: "buy"`. Si MontosVE falla o no tiene clave, usa `promedio` de `https://ve.dolarapi.com/v1/dolares/paralelo`. La respuesta distingue `source: "montosve"`/`"fallback"` de `rate_source: "binance_p2p"`/`"dolarapi_paralelo"` e incluye `trade_type` y `source_updated_at`. Persiste el proveedor en `exchange_rates` con `currency = 'USD'`, actualiza `product_pricing.bcv_rate` y calcula Bs. desde el precio final USD. El navegador consulta la ruta sin caché.
- Ejecuta `migrations/20261126000100_fixed_margin_catalog_repricing.sql` y después `migrations/20261127000100_binance_p2p_primary_rate.sql` para instalar la función atómica del cron con margen fijo de USD 3.00 y origen de tasa explícito.
- `/api/cron/test-steam` fuerza una consulta nueva a MontosVE (BUY) con respaldo DolarAPI y actualiza los precios USD y Bs. con margen fijo de USD 3.00. Procesa filas con `current_cost_usd` o `fallback_cost_usd`; reporta como omitidas las filas sin costo base. Requiere `Authorization: Bearer <CRON_SECRET>` y devuelve el proveedor (`source`), el origen (`rate_source`) y el tipo de operación (`trade_type`) usados.
- La etiqueta pública muestra Binance P2P; cuando se activa el respaldo, indica DolarAPI. No se usa la tasa BCV.
- Las comparaciones de proveedores se mantienen separadas del cron. La tabla `supplier_price_checks` conserva el historial de las comparaciones que se ejecutan desde las herramientas de proveedores.

## Sincronización de PlayStation Network Card

Ejecuta `migrations/20261111123000_playstation_price_sync.sql` para registrar `v-ps10-us` (`g-psn-10`), la categoría `PlayStation / Gift Cards`, la plataforma `PlayStation` y el stock inicial. La sincronización de precios de proveedor se realiza desde `/api/cron/sync-catalog` y las herramientas administrativas; `/api/cron/test-steam` ya no consulta proveedores.

El catálogo muestra PlayStation Network Card $10 USD (USA) dentro de Gift Cards, con la variante `PlayStation` / `US Store`; el precio utiliza el snapshot sincronizado cuando está disponible.

Ejecuta `migrations/20261111150000_dynamic_tiered_pricing.sql` para retirar el trigger previo que fijaba el margen de Steam en 33%. La ruta `/api/cron/sync-catalog` conserva su margen escalonado: 33% más un buffer de $0.40 si el costo base es menor a $20, 20% entre $20 y $49.99, y 8% desde $50. En cambio, `/api/cron/test-steam` usa el margen fijo de USD 3.00 definido arriba. Ambas rutas guardan el precio final USD y su conversión a Bs. según Binance P2P o el respaldo DolarAPI.

Ejecuta `migrations/20261111190000_atomic_catalog_price_sync.sql` y después `migrations/20261111193000_sync_exchange_rate_and_recalculate_catalog.sql` para instalar la sincronización atómica que utiliza `/api/cron/sync-catalog`. La tasa Binance P2P (o el respaldo DolarAPI), los costos base y los precios escalonados de esa ruta se actualizan dentro de una transacción PostgreSQL; la migración `20261127000100_binance_p2p_primary_rate.sql` añade el origen explícito. `/api/cron/test-steam` usa la función de margen fijo de USD 3.00.

## Ofertas de Steam Eneba/G2A

Ejecuta `migrations/20261202000200_add_roblox_xbox_psn_gift_cards.sql` para registrar las tarjetas Roblox de $10/$20/$75 USD, Xbox de $10/$20/$40 USD y PlayStation de $20/$50 USD con los precios finales configurados en el catálogo. Las filas guardan los precios USD exactos y su conversión en Bs. con la tasa USD vigente; `/api/bcv-rate` vuelve a calcular `final_price_bs` cuando cambia la tasa.

Ejecuta `migrations/20261202000100_add_steam_5_and_reprice_steam_20.sql` para registrar Steam Gift Card $5 USD a $7.33 y actualizar la tarjeta Steam $20 USD existente a $22.80. La migración fija esos precios USD y deja sin costo base las dos variantes para que las sincronizaciones automáticas de márgenes no los reemplacen. `final_price_bs` se calcula con la tasa USD vigente si existe; `/api/bcv-rate` actualiza la conversión cuando cambia la tasa.

1. Ejecuta `migrations/20261110140000_steam_offer_pricing.sql` y `migrations/20261110150000_steam_margin_33.sql` para guardar vendedor y enlace directo por oferta, el precio ganador, el margen aplicado y el total en Bs. La segunda migración fija el margen de `v-s10-glo` en 33%. La primera también fija las URLs públicas de Eneba y G2A para esa variante.
2. Las comparaciones se realizan desde la herramienta administrativa de proveedores; el endpoint `/api/cron/test-steam` ya no consulta Eneba ni G2A.
3. El parser de proveedores solo acepta ofertas no patrocinadas presentes en estado JSON público cuya moneda USD se pueda verificar. No simula un navegador ni sortea desafíos; si la página no expone ofertas parseables, informa proveedor no disponible y no actualiza el precio ganador.
4. El cron de test-steam actualiza todos los costos base configurados usando Binance P2P (con respaldo DolarAPI) y suma USD 3.00. La tienda lee los precios finales USD y Bs. guardados en `product_pricing`.

La ruta dinámica `/api/bcv-rate` devuelve la tasa de `exchange_rates` si tiene menos de 12 horas; si no, obtiene Binance P2P BUY de MontosVE, usa DolarAPI paralelo si hace falta, persiste el origen elegido en Supabase y actualiza los importes en Bs. de los precios USD existentes. Si ambas fuentes fallan, utiliza la última tasa válida guardada cuando existe. La página solicita esta ruta sin caché al cargar y cada minuto, sin reutilizar tasas guardadas en `localStorage`; los endpoints son dinámicos y los crons revalidan `/` al terminar.

`GET /api/product-prices` usa `SUPABASE_SERVICE_ROLE_KEY` solo en el servidor para leer `product_pricing`; la consulta tiene un límite de 10 segundos y registra el mensaje/código/detalles de errores en el log del servidor. Devuelve un error JSON controlado con HTTP 500 o 503, no 502.

No hay un cron programado en `vercel.json` en este repositorio. Configura `/api/cron/test-steam` en Vercel o en un scheduler externo según el plan y el límite de MontosVE (500 solicitudes/mes en el plan gratuito); una frecuencia de dos horas consume aproximadamente 360 solicitudes al mes. En Vercel Hobby solo se admite una ejecución diaria, por lo que para una frecuencia mayor se necesita un plan compatible o scheduler externo. Configura `CRON_SECRET`, `MONTOSVE_API_KEY` y el `SUPABASE_SERVICE_ROLE_KEY` real en el entorno de despliegue; aplica las migraciones, especialmente la de grants, antes de esperar persistencia de la tasa y los precios.

El checkout separa el precio de los productos del cargo de servicio de USD 0.40. El total incluye el subtotal descontado cuando aplica Gamer Cash Points más ese cargo; Pago Móvil muestra el desglose en USD y Bs. según la tasa Binance P2P (o DolarAPI si está activo el respaldo). El cargo cubre procesamiento digital, soporte y administración.

## Checkout, ventas y Supabase Realtime

1. Ejecuta `migrations/20261110230000_sales_checkout.sql` en el SQL Editor de Supabase. Crea `public.sales`, limita la lectura a administradores autenticados y publica los cambios en `supabase_realtime`. Cada fila representa una variante del pedido; las filas comparten `order_id` y `customer_info` conserva el resumen agregado, incluido el total completo.
2. Ejecuta `migrations/20261110223000_payment_proofs.sql` para crear el bucket privado `payment-proofs` usado por comprobantes Binance. La columna `orders.payment_proof_path` es legado; los pedidos nuevos almacenan la ruta privada dentro de `sales.customer_info`.
3. Ejecuta también `migrations/20261111000000_sales_public_checkout.sql` para completar el esquema y los campos de pago. El checkout ahora envía `POST /api/sales`; el servidor valida los productos y precios, guarda las filas y el comprobante con `SUPABASE_SERVICE_ROLE_KEY`, y devuelve el UUID del pedido solo tras confirmar el INSERT. Cada fila incluye tanto `method`/`reference` como `payment_method`/`payment_reference`; la migración `20261127000200_server_side_sales_checkout.sql` retira permisos públicos, pero conserva el acceso de `service_role`. Durante el diagnóstico, las respuestas HTTP 500 incluyen `diagnostic.message` y `diagnostic.code`; retira ese detalle una vez identificado el error. No expongas la clave de servicio.
4. Aplica también `migrations/20261110231500_sales_manual_fulfillment.sql` para habilitar el estado `completado` y almacenar `delivered_key` por variante. El admin debe verificar el pago y luego pegar la clave de cada producto en **Enviar clave / Despachar**.
5. Después de guardar correctamente, el cliente va a `/checkout/success?orderId=...`; la página consulta únicamente el estado/clave usando el UUID del pedido y escucha el canal Realtime `order-delivery:<orderId>`. Al despachar, el servidor publica una señal y el cliente vuelve a consultar su pedido para mostrar la clave sin exponer los datos del cliente.
6. Verifica que `supabase_realtime` esté habilitada y que las conexiones Broadcast estén permitidas. La cuenta admin debe cumplir la política (rol `admin` en `app_metadata` o email administrativo configurado). La migración `20261110220000_orders_realtime.sql` y `/api/orders` corresponden al flujo anterior basado en `orders`; ya no son necesarios para pedidos nuevos.
7. El servidor valida y guarda comprobantes PNG/JPG/WebP de hasta 5 MB; el panel admin genera enlaces firmados temporales para verlos. No se conceden permisos públicos al bucket. El checkout muestra los datos de Pago Móvil configurados en la interfaz (Banco Provincial, cédula/RIF y teléfono) con botones para copiar. No se incluyó una dirección/UID de Binance porque debe confirmarse y configurarse por un canal seguro antes de recibir USDT.
8. Después de desplegar el checkout servidor, aplica `migrations/20261127000200_server_side_sales_checkout.sql` para retirar los permisos y políticas heredados de inserción/lectura pública y carga directa de comprobantes. Se conserva la lectura autenticada necesaria para que Realtime notifique a administradores; el GET de pedidos del panel usa la ruta protegida del servidor.

## Bolsa comunitaria e Instagram

Ejecuta `migrations/20261204000100_community_raffle_social_widget.sql` y luego `migrations/20261204000300_quincenal_raffle_games_weighted_tickets.sql` en el SQL Editor de Supabase, después de las migraciones de ventas, en particular `20261110230000_sales_checkout.sql` y `20261110231500_sales_manual_fulfillment.sql`. La primera migración crea el ciclo y widget iniciales; la segunda añade los dos juegos, el subtítulo, el ajuste manual, el ranking por cliente y el sorteo ponderado. Las tablas públicas necesarias se publican en `supabase_realtime`; las filas de participantes solo son legibles por administradores autenticados.

Cada venta de `public.sales` que pase por primera vez a `aprobado`, `completado` o `entregado` acredita su monto USD una sola vez en la bolsa activa. Las ventas del mismo `order_id` se consolidan en un registro y reciben `1 + FLOOR(total_del_pedido / 5)` tickets; los clientes se agrupan por correo, teléfono o nombre. La portada muestra una franja compacta con respaldo visual y actualiza el progreso mediante Realtime. En **Administración → MODIFICADOR DE SORTEOS**, configura los dos juegos, meta, progreso manual e Instagram; revisa el ranking y sortea ponderando cada ticket. El sorteo requiere que la bolsa alcance su meta, y luego se puede iniciar una nueva bolsa. Configura `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` en los entornos correspondientes; la clave de servicio solo se usa en servidor.

## Perfil de compras de cliente

Ejecuta `migrations/20261204000400_customer_profile_email_links.sql` después de la migración de tickets ponderados. Las compras siguen siendo de invitado y el checkout no envía enlaces automáticamente; el cliente solicita un Magic Link desde `/perfil` cuando quiere consultar sus compras. La migración permite leer `sales` únicamente si el correo del pedido coincide con el correo autenticado o con un correo previamente vinculado a ese mismo usuario. `link_my_sales_email()` vincula solo el correo verificado del JWT, y `get_my_community_raffle_entries()` devuelve únicamente los tickets de la cuenta autenticada del ciclo activo. Los clientes pueden cambiar nombre, correo (con confirmación de Supabase) y contraseña en el perfil; los correos vinculados conservan el acceso al historial después de cambiar de dirección.
