-- Endurecimiento de la revisión de diciembre 2026. Se puede aplicar más de una vez.
-- La app y las funciones de Vercel ya publicadas siguen trabajando antes y después de aplicarla.

-- 1) Cotizador en línea: public_lead solo entra con la clave del servidor (DIGEST_KEY) y con la IP del cliente que manda
--    api/cotiza.ts. Antes cualquiera podía llamarla directo con la llave pública (texto y estimado libres) y todos los
--    clientes reales compartían el cupo de la IP de Vercel. Además: máximo 3 solicitudes por hora con el mismo teléfono.
alter table order_throttle add column if not exists who text;
create index if not exists order_throttle_who on order_throttle (business_id, who, at);

drop function if exists public_lead(text, text, text, text, text, bigint);
create or replace function public_lead(p_token text, p_name text, p_phone text, p_what text, p_notes text, p_estimate bigint, p_key text, p_ip text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ok boolean; v_biz uuid; v_ip text; v_phone text; v_id uuid := gen_random_uuid(); v_number bigint;
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select encode(digest(coalesce(p_key, ''), 'sha256'), 'hex') = key_hash into v_ok from digest_key where id = 1;
  if not coalesce(v_ok, false) then raise exception 'sin permiso'; end if;
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{16,64}$' then raise exception 'not_found'; end if;
  select business_id into v_biz from sync_row where tbl = 'business' and deleted_at is null and data->>'leadToken' = p_token limit 1;
  if v_biz is null then raise exception 'not_found'; end if;
  v_phone := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  if length(trim(coalesce(p_name, ''))) < 2 or length(v_phone) < 10 then raise exception 'bad_contact'; end if;
  v_ip := left(coalesce(nullif(trim(coalesce(p_ip, '')), ''), 'unknown'), 60);
  delete from order_throttle where at < now() - interval '1 day';
  if (select count(*) from order_throttle where ip = v_ip and at > now() - interval '10 minutes') >= 5
     or (select count(*) from order_throttle where business_id = v_biz and who = right(v_phone, 10) and at > now() - interval '1 hour') >= 3
     or (select count(*) from order_throttle where business_id = v_biz) >= 200 then raise exception 'rate_limited'; end if;
  insert into order_throttle (business_id, ip, who) values (v_biz, v_ip, right(v_phone, 10));
  perform pg_advisory_xact_lock(hashtextextended(v_biz::text, 0));
  v_number := sync_apply_row(v_biz, 'order', jsonb_build_object(
    'id', v_id, 'businessId', v_biz, 'number', 0, 'numberPending', true,
    'customerName', left(trim(p_name), 60) || ' · ' || left(regexp_replace(p_phone, '[^\d+ ]', '', 'g'), 20),
    'notes', left('Desde el cotizador en línea. ' || trim(coalesce(p_notes, '')), 400),
    'status', 'pending', 'totalCents', greatest(0, least(coalesce(p_estimate, 0), 100000000)), 'source', 'web', 'createdAt', v_now, 'updatedAt', v_now));
  perform sync_apply_children(v_biz, 'orderItem', v_id, jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(), 'orderId', v_id, 'position', 0, 'name', left(trim(coalesce(p_what, 'Mueble a la medida')), 120),
    'quantity', 1, 'unitPriceCents', greatest(0, least(coalesce(p_estimate, 0), 100000000)))));
  return jsonb_build_object('ok', true, 'business', v_biz, 'number', v_number);
end $$;
revoke all on function public_lead(text, text, text, text, text, bigint, text, text) from public;
grant execute on function public_lead(text, text, text, text, text, bigint, text, text) to anon, authenticated;

-- 2) Pedidos del catálogo: además del cupo por IP, un tope por hora del negocio (un ataque repartido en muchas IP ya no
--    llena de avisos el teléfono). El resto de la función es igual a la de 0004.
create or replace function place_order(p_slug text, p_customer text, p_notes text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_biz uuid;
  v_ip text;
  v_id uuid := gen_random_uuid();
  v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_item jsonb;
  v_prod sync_row;
  v_var sync_row;
  v_qty numeric;
  v_price bigint;
  v_total bigint := 0;
  v_lines jsonb := '[]';
  v_pos int := 0;
  v_number bigint;
begin
  select c.business_id into v_biz from catalog_page c where c.slug = lower(coalesce(p_slug, '')) and c.enabled;
  if v_biz is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'bad_items' using errcode = '22023';
  end if;

  -- Límite: 5 pedidos cada 10 minutos por IP, 30 por hora y 200 al día por negocio (aunque lleguen de muchas IP).
  v_ip := coalesce(nullif(split_part(coalesce(nullif(current_setting('request.headers', true), '')::jsonb->>'x-forwarded-for', ''), ',', 1), ''), 'unknown');
  delete from order_throttle where at < now() - interval '1 day';
  if (select count(*) from order_throttle where ip = v_ip and at > now() - interval '10 minutes') >= 5
     or (select count(*) from order_throttle where business_id = v_biz and at > now() - interval '1 hour') >= 30
     or (select count(*) from order_throttle where business_id = v_biz) >= 200 then
    raise exception 'rate_limited' using errcode = '53400';
  end if;
  insert into order_throttle (business_id, ip) values (v_biz, v_ip);

  -- Mismo candado que sync_push: los rev del negocio siguen el orden de confirmación.
  perform pg_advisory_xact_lock(hashtextextended(v_biz::text, 0));

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'q')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 1000 then raise exception 'bad_quantity' using errcode = '22023'; end if;
    select * into v_prod from sync_row where business_id = v_biz and tbl = 'product' and left(id::text, 8) = v_item->>'p'
      and deleted_at is null and coalesce((data->>'visibleInCatalog')::boolean, false) limit 1;
    if not found then raise exception 'product_unavailable' using errcode = '22023'; end if;
    v_price := (v_prod.data->>'priceCents')::bigint;
    v_var := null;
    if coalesce((v_prod.data->>'hasVariants')::boolean, false) then
      select * into v_var from sync_row where business_id = v_biz and tbl = 'productVariant' and left(id::text, 8) = v_item->>'v'
        and data->>'productId' = v_prod.id::text and deleted_at is null limit 1;
      if not found then raise exception 'product_unavailable' using errcode = '22023'; end if;
      v_price := coalesce((v_var.data->>'priceCents')::bigint, v_price);
    end if;
    v_total := v_total + round(v_qty * v_price);
    v_lines := v_lines || jsonb_strip_nulls(jsonb_build_object(
      'id', gen_random_uuid(), 'orderId', v_id, 'position', v_pos, 'productId', v_prod.id, 'variantId', v_var.id,
      'name', case when v_var.id is null then v_prod.data->>'name' else (v_prod.data->>'name') || ' (' || (v_var.data->>'name') || ')' end,
      'quantity', v_qty, 'unitPriceCents', v_price));
    v_pos := v_pos + 1;
  end loop;

  v_number := sync_apply_row(v_biz, 'order', jsonb_build_object(
    'id', v_id, 'businessId', v_biz, 'number', 0, 'numberPending', true,
    'customerName', left(trim(coalesce(p_customer, '')), 80), 'notes', left(trim(coalesce(p_notes, '')), 400),
    'status', 'pending', 'totalCents', v_total, 'source', 'catalog', 'createdAt', v_now, 'updatedAt', v_now));
  perform sync_apply_children(v_biz, 'orderItem', v_id, v_lines);
  return jsonb_build_object('number', v_number, 'totalCents', v_total);
end $$;

-- 3) Avisos: solo se guardan suscripciones de los servidores de avisos conocidos (Chrome/Android, Firefox, iPhone, Edge).
--    Antes se aceptaba cualquier https:// y el servidor le hacía POST después.
create or replace function push_subscribe(p_business uuid, p_endpoint text, p_p256dh text, p_auth text, p_employee text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not push_is_member(p_business) then raise exception 'sin permiso'; end if;
  if length(coalesce(p_endpoint, '')) > 1000
     or coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
  then raise exception 'suscripción no válida'; end if;
  insert into push_subscription (endpoint, business_id, user_id, p256dh, auth, employee_id)
  values (p_endpoint, p_business, auth.uid(), p_p256dh, p_auth, nullif(p_employee, ''))
  on conflict (endpoint) do update set business_id = excluded.business_id, user_id = excluded.user_id,
    p256dh = excluded.p256dh, auth = excluded.auth, employee_id = excluded.employee_id;
end $$;

-- 4) Resumen del día: las filas viajan sin lo pesado (fotos, firmas, 3D, logo), que el resumen no usa.
--    Antes cada mañana se mandaban completas todas las cotizaciones y ventas con obra (1 a 2 MB cada una).
create or replace function push_digest_data(p_key text)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_ok boolean;
begin
  select encode(digest(coalesce(p_key, ''), 'sha256'), 'hex') = key_hash into v_ok from digest_key where id = 1;
  if not coalesce(v_ok, false) then raise exception 'sin permiso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'businessId', b.business_id,
      'subs', (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) from push_subscription s where s.business_id = b.business_id),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('tbl', r.tbl, 'data', case
                 when r.tbl in ('quote', 'txn') then
                   (r.data #- '{job,photos}' #- '{job,before}' #- '{job,signature}') - array['refPhoto', 'refMore', 'measurePhotos', 'view3d', 'contract', 'visit', 'house']
                 when r.tbl = 'business' then r.data - 'logo'
                 else r.data end)), '[]') from sync_row r
               where r.business_id = b.business_id and r.deleted_at is null and (
                 r.tbl in ('business', 'appointment', 'payment')
                 or (r.tbl = 'contact' and r.data->>'type' = 'customer')
                 or (r.tbl = 'quote' and (r.data->>'status' in ('pending', 'accepted') or r.data ? 'job'))
                 or (r.tbl = 'txn' and r.data->>'type' = 'sale' and (r.data->>'status' = 'credit' or r.data ? 'job'))
                 -- Para el resumen del domingo: todas las ventas y gastos de los últimos 8 días.
                 or (r.tbl = 'txn' and r.data->>'date' >= to_char(now() - interval '8 days', 'YYYY-MM-DD'))
               ))
    ))
    from (select distinct business_id from push_subscription) b
  ), '[]'::jsonb);
end $$;

-- 5) Bajada: la página también se corta por peso (unos 3 MB, siempre al menos una fila). Con obras con fotos, 500 filas
--    en una sola respuesta no terminaban de llegar con mala señal. La app sigue pidiendo mientras la página venga pesada.
create or replace function sync_pull(p_business uuid, p_after bigint, p_limit int default 500)
returns table (tbl text, id uuid, parent_id uuid, data jsonb, deleted_at timestamptz, rev bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not sync_is_member(p_business) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select q.tbl, q.id, q.parent_id, q.data, q.deleted_at, q.rev from (
      select p.*, sum(octet_length(p.data::text)) over (order by p.rev) as acc, row_number() over (order by p.rev) as n
      from (
        select s.tbl, s.id, s.parent_id, s.data, s.deleted_at, s.rev from sync_row s
        where s.business_id = p_business and s.rev > p_after
        order by s.rev
        limit least(greatest(p_limit, 1), 1000)
      ) p
    ) q
    where q.n = 1 or q.acc <= 3000000
    order by q.rev;
end $$;

notify pgrst, 'reload schema';
