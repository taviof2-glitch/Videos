-- Gadget de la pantalla de inicio: enlace privado de solo lectura (api/galeria.ts?metricas=). Se puede aplicar más de una vez.
-- Solo salen totales del negocio: ni nombres, ni teléfonos, ni conceptos. En la nube queda la huella del enlace, no el enlace.
create table if not exists metrics_feed (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  user_id uuid not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  revoked_at timestamptz
);
create index if not exists metrics_feed_business on metrics_feed (business_id) where revoked_at is null;
alter table metrics_feed enable row level security;
revoke all on metrics_feed from anon, authenticated;

-- Las mismas cuentas que hace la app: balance.ts (cobrado y gastado), cashcut.ts (meta), incoming.ts (te deben) y jobs.ts (obras).
create or replace function metrics_totals(p_business uuid, p_now timestamptz default now()) returns jsonb
language sql stable security definer set search_path = public as $$
  with biz as (
    select b.data as d, z.tz, (p_now at time zone z.tz)::date as hoy
    from sync_row b, lateral (select coalesce((select n.name from pg_timezone_names n where n.name = b.data->>'timezone'), 'America/Mexico_City') as tz) z
    where b.business_id = p_business and b.tbl = 'business' and b.id = p_business and b.deleted_at is null
  ), txn as (
    select t.id, t.data->>'type' as tipo, t.data->>'status' as estado, (t.data->>'amountCents')::bigint as cents, t.data->'job' as job,
      t.data->>'dueDate' as vence, coalesce(t.data->>'noJob', '') = 'true' as sin_obra, ((t.data->>'date')::timestamptz at time zone b.tz)::date as dia
    from sync_row t, biz b where t.business_id = p_business and t.tbl = 'txn' and t.deleted_at is null
  ), pay as (
    select p.data->>'transactionId' as txn, p.data->>'direction' as dir, (p.data->>'amountCents')::bigint as cents, ((p.data->>'date')::timestamptz at time zone b.tz)::date as dia
    from sync_row p, biz b where p.business_id = p_business and p.tbl = 'payment' and p.deleted_at is null
  ), quote as (
    select q.id, q.data->>'status' as estado, q.data->>'transactionId' as txn, (q.data->>'totalCents')::bigint as cents, q.data->'job' as job,
      q.data->>'payDate' as pago, q.data->>'validUntil' as vigente, coalesce(q.data->>'noJob', '') = 'true' as sin_obra
    from sync_row q where q.business_id = p_business and q.tbl = 'quote' and q.deleted_at is null
  ), caja as (
    select dia, case when tipo = 'sale' then cents else 0 end as entra, case when tipo = 'sale' then 0 else cents end as sale from txn where estado = 'paid'
    union all
    select dia, case when dir = 'in' then cents else 0 end, case when dir = 'in' then 0 else cents end from pay
  ), venta as (
    select t.*, case when t.estado = 'credit' then greatest(0, t.cents - coalesce((select sum(p.cents) from pay p where p.txn = t.id::text), 0)) else 0 end as falta
    from txn t where t.tipo = 'sale'
  ), obra as (
    select q.job, v.estado as venta, case when q.job->>'paid' = 'true' then 0 when v.id is not null then v.falta else greatest(0, q.cents) end as falta
    from quote q left join venta v on v.id::text = q.txn where jsonb_typeof(q.job) = 'object'
    union all
    select v.job, v.estado, case when v.job->>'paid' = 'true' then 0 else v.falta end
    from venta v where jsonb_typeof(v.job) = 'object' and not exists (select 1 from quote q where q.txn = v.id::text and jsonb_typeof(q.job) = 'object')
  ), deben as (
    select falta, coalesce(nullif(job->>'payDate', ''), nullif(job->>'deliveryDate', '')) as dia from obra
      where falta > 0 and (job->>'stage' <> 'liquidado' or venta = 'credit')
    union all
    select falta, nullif(vence, '') from venta v
      where falta > 0 and jsonb_typeof(v.job) is distinct from 'object' and not exists (select 1 from quote q where q.txn = v.id::text and jsonb_typeof(q.job) = 'object')
    union all
    select cents, nullif(pago, '') from quote where cents > 0 and estado = 'accepted' and txn is null and not sin_obra and jsonb_typeof(job) is distinct from 'object'
  )
  select jsonb_build_object(
    'hoy', b.hoy,
    'moneda', coalesce(b.d->>'currency', 'MXN'),
    'dia', (select jsonb_build_object('cobrado', coalesce(sum(entra), 0), 'gastado', coalesce(sum(sale), 0)) from caja where dia = b.hoy),
    'vendido', (select coalesce(sum(cents), 0) from venta where date_trunc('month', dia) = date_trunc('month', b.hoy)),
    'meta', coalesce((b.d->>'monthGoalCents')::bigint, 0),
    'meses', (select jsonb_agg(jsonb_build_object('mes', to_char(m, 'YYYY-MM'),
        'cobrado', (select coalesce(sum(entra), 0) from caja where date_trunc('month', dia) = m),
        'gastado', (select coalesce(sum(sale), 0) from caja where date_trunc('month', dia) = m)) order by m)
      from generate_series(date_trunc('month', b.hoy::timestamp) - interval '5 months', date_trunc('month', b.hoy::timestamp), interval '1 month') m),
    'deben', (select jsonb_build_object('total', coalesce(sum(falta), 0), 'vencido', coalesce(sum(falta) filter (where dia < b.hoy::text), 0)) from deben),
    'obras', (select jsonb_build_object('activas', count(*) filter (where job->>'stage' <> 'liquidado'),
        'atrasadas', count(*) filter (where coalesce(job->>'deliveryDate', '') <> '' and job->>'deliveryDate' < b.hoy::text and job->>'stage' not in ('instalado', 'liquidado')),
        'proxima', min(job->>'deliveryDate') filter (where job->>'deliveryDate' >= b.hoy::text and job->>'stage' not in ('instalado', 'liquidado'))) from obra),
    'cotizaciones', (select count(*) from quote where estado = 'pending' and coalesce(vigente, '9') >= b.hoy::text))
  from biz b
$$;

-- El enlace es de quien lo creó: si esa persona ya no es dueña, no sirve.
create or replace function metrics_feed_read(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_feed metrics_feed;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
  select f.* into v_feed from metrics_feed f
  where f.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and f.revoked_at is null
    and exists (select 1 from business_member m where m.business_id = f.business_id and m.user_id = f.user_id and m.role = 'owner');
  if not found then return null; end if;
  update metrics_feed set read_at = now() where id = v_feed.id and (read_at is null or read_at < now() - interval '5 minutes');
  return metrics_totals(v_feed.business_id);
end $$;

-- Cuántos gadgets siguen conectados y cuándo leyó el último. Nunca sale el enlace ni su huella.
create or replace function metrics_feed_status(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not calendar_is_owner(p_business) then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select jsonb_build_object('count', count(*), 'readAt', max(read_at)) from metrics_feed where business_id = p_business and revoked_at is null);
end $$;

create or replace function metrics_feed_revoke(p_business uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not calendar_is_owner(p_business) then raise exception 'forbidden' using errcode = '42501'; end if;
  update metrics_feed set revoked_at = now() where business_id = p_business and revoked_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function metrics_totals(uuid, timestamptz) from public, anon, authenticated;
revoke all on function metrics_feed_read(text), metrics_feed_status(uuid), metrics_feed_revoke(uuid) from public, anon, authenticated;
grant execute on function metrics_feed_read(text) to anon, authenticated;
grant execute on function metrics_feed_status(uuid), metrics_feed_revoke(uuid) to authenticated;

notify pgrst, 'reload schema';
