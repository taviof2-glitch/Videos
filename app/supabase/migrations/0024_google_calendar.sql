-- Calendario de Google: cada persona (dueño del negocio) conecta su cuenta y las citas llegan solas a un calendario «Houselite».
-- Va después de 0023 (usa calendar_safe_text, para que el iPhone y Google digan lo mismo).
-- Solo agrega cosas nuevas: la app publicada sigue igual antes y después. Se puede aplicar más de una vez.
-- Las tablas están cerradas. Lo que toca el permiso de Google pide, además de la sesión, la clave del servidor (DIGEST_KEY, tabla digest_key).

create table if not exists google_calendar (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  user_id uuid not null,
  -- Huella de la cuenta de Google: conectar otra vez la misma cuenta reusa su calendario y no duplica las alarmas.
  google_hash text not null,
  -- Permiso de renovación, cifrado por el servidor (AES-256-GCM). La base nunca ve el original.
  refresh_enc text not null,
  calendar_id text,
  label text not null default '',
  status text not null default 'ok' check (status in ('ok', 'reconectar')),
  last_ok timestamptz,
  -- Una sola vuelta a la vez: sin esto, una vuelta atrasada podría regresar la cita a su hora vieja.
  busy_until timestamptz,
  created_at timestamptz not null default now(),
  -- Cuándo se guardó este permiso: una vuelta que empezó antes no puede decir que ya no sirve.
  saved_at timestamptz not null default now(),
  unique (business_id, google_hash)
);

-- Lo que ya está en cada calendario: con la huella se manda solo lo que cambió y se sabe qué quitar.
create table if not exists google_calendar_event (
  connection_id uuid not null references google_calendar (id) on delete cascade,
  appointment_id uuid not null,
  sig text not null,
  day text not null default '',
  primary key (connection_id, appointment_id)
);

create table if not exists google_calendar_state (
  state_hash text primary key,
  business_id uuid not null,
  user_id uuid not null,
  verifier_enc text not null,
  label text not null default '',
  expires_at timestamptz not null
);

alter table google_calendar enable row level security;
alter table google_calendar_event enable row level security;
alter table google_calendar_state enable row level security;
revoke all on google_calendar, google_calendar_event, google_calendar_state from public, anon, authenticated;

create or replace function google_calendar_key(p_key text) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not coalesce((select encode(digest(coalesce(p_key, ''), 'sha256'), 'hex') = key_hash from digest_key where id = 1), false) then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
end $$;

-- La agenda completa es del dueño: una cuenta con papel de empleado no la puede conectar.
create or replace function google_calendar_owner(p_business uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from business_member where business_id = p_business and user_id = auth.uid() and role = 'owner') then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
end $$;

-- ¿Quien conectó sigue siendo dueño del negocio?
create or replace function google_calendar_alive(c google_calendar) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_member m where m.business_id = c.business_id and m.user_id = c.user_id and m.role = 'owner')
$$;

-- 1) Empieza a conectar: guarda el código de un solo uso, por 10 minutos y a nombre de quien lo pidió.
create or replace function google_calendar_begin(p_key text, p_business uuid, p_state_hash text, p_verifier text, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform google_calendar_key(p_key);
  perform google_calendar_owner(p_business);
  if coalesce(p_state_hash, '') !~ '^[0-9a-f]{64}$' or length(coalesce(p_verifier, '')) not between 20 and 500 then raise exception 'no válido' using errcode = '22023'; end if;
  delete from google_calendar_state where expires_at < now();
  if (select count(*) from google_calendar_state where user_id = auth.uid()) >= 10 then raise exception 'rate_limited' using errcode = '53400'; end if;
  insert into google_calendar_state (state_hash, business_id, user_id, verifier_enc, label, expires_at)
  values (p_state_hash, p_business, auth.uid(), p_verifier, left(coalesce(p_label, ''), 40), now() + interval '10 minutes');
end $$;

-- 2) Regreso de Google: el código se borra al usarlo; repetido o vencido no regresa nada.
create or replace function google_calendar_take(p_key text, p_state_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v google_calendar_state;
begin
  perform google_calendar_key(p_key);
  delete from google_calendar_state where state_hash = p_state_hash returning * into v;
  if v.state_hash is null or v.expires_at < now()
     or not exists (select 1 from business_member m where m.business_id = v.business_id and m.user_id = v.user_id and m.role = 'owner') then return null; end if;
  return jsonb_build_object('business', v.business_id, 'user', v.user_id, 'verifier', v.verifier_enc, 'label', v.label);
end $$;

-- 3) Guarda la conexión. La misma cuenta de Google en el mismo negocio es la misma conexión.
create or replace function google_calendar_save(p_key text, p_business uuid, p_user uuid, p_google text, p_refresh text, p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v google_calendar;
begin
  perform google_calendar_key(p_key);
  if not exists (select 1 from business_member where business_id = p_business and user_id = p_user and role = 'owner') then raise exception 'sin permiso' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('google_calendar' || p_business::text, 0));
  if not exists (select 1 from google_calendar where business_id = p_business and google_hash = p_google)
     and (select count(*) from google_calendar c where c.business_id = p_business and google_calendar_alive(c)) >= 5 then raise exception 'demasiadas' using errcode = '53400'; end if;
  insert into google_calendar (business_id, user_id, google_hash, refresh_enc, label)
  values (p_business, p_user, p_google, p_refresh, left(coalesce(p_label, ''), 40))
  on conflict (business_id, google_hash) do update set user_id = excluded.user_id, refresh_enc = excluded.refresh_enc, label = excluded.label, status = 'ok', saved_at = now()
  returning * into v;
  return jsonb_build_object('id', v.id, 'calendar', v.calendar_id);
end $$;

-- Negocios con algún calendario conectado, o con uno por quitar porque su dueño ya no lo es (revisión diaria).
create or replace function google_calendar_businesses(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform google_calendar_key(p_key);
  return coalesce((select jsonb_agg(distinct business_id) from google_calendar c where c.status = 'ok' or not google_calendar_alive(c)), '[]'::jsonb);
end $$;

-- 4) Aparta las conexiones del negocio y regresa sus citas de ayer a un año, más las que ya están en el calendario.
--    p_session: la pide un teléfono, y su cuenta tiene que ser del negocio (basta ser miembro: no se le regresa la agenda, solo se pone al día).
--    De la cita salen únicamente los campos que van al calendario; ni notas, ni teléfonos, ni montos.
create or replace function google_calendar_work(p_key text, p_business uuid, p_session boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[]; v_out uuid[]; v_total int; v_zone text; v_from text; v_to text; v_until timestamptz := now() + interval '70 seconds';
begin
  perform google_calendar_key(p_key);
  if p_session and not exists (select 1 from business_member where business_id = p_business and user_id = auth.uid()) then raise exception 'sin permiso' using errcode = '42501'; end if;
  select count(*) into v_total from google_calendar c where c.business_id = p_business and c.status = 'ok' and google_calendar_alive(c);
  with libres as (
    update google_calendar c set busy_until = v_until
    where c.business_id = p_business and c.status = 'ok' and (c.busy_until is null or c.busy_until < now())
      and google_calendar_alive(c)
    returning c.id)
  select coalesce(array_agg(id), '{}') into v_ids from libres;
  -- Las de quien ya no es dueño también se apartan, pero solo para quitarlas: el servidor borra su calendario y su permiso.
  with libres as (
    update google_calendar c set busy_until = v_until
    where c.business_id = p_business and (c.busy_until is null or c.busy_until < now()) and not google_calendar_alive(c)
    returning c.id)
  select coalesce(array_agg(id), '{}') into v_out from libres;
  -- Lo de hace dos meses ya no se va a tocar.
  delete from google_calendar_event where connection_id = any (v_ids) and day < to_char(now() - interval '60 days', 'YYYY-MM-DD');
  select data->>'timezone' into v_zone from sync_row where business_id = p_business and tbl = 'business' and id = p_business;
  v_from := to_char(now() - interval '1 day', 'YYYY-MM-DD');
  v_to := to_char(now() + interval '12 months', 'YYYY-MM-DD');
  return jsonb_build_object('zone', coalesce(v_zone, ''), 'busy', v_total - cardinality(v_ids), 'connections', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'business', c.business_id, 'google', c.google_hash, 'refresh', c.refresh_enc, 'calendar', c.calendar_id, 'lease', c.busy_until,
      'rows', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', coalesce(r.id, e.appointment_id), 'sig', e.sig, 'deleted', r.id is null or r.deleted_at is not null,
          'kind', case when r.data->>'recordatorio' = 'true' then 'recordatorio' else r.data->>'kind' end,
          'date', r.data->>'date', 'time', r.data->>'time', 'title', calendar_safe_text(r.data->>'title'), 'address', calendar_safe_text(r.data->>'address', 10),
          'done', coalesce(r.data->>'done' = 'true', false), 'alarms', r.data->'alarms',
          'who', (select calendar_safe_text(substring(trim(k.data->>'name') from '(?i)^(?:(?:don|doña|sra?|srita|arq|ing|lic|dra?|prof)\.?\s+)?\S+')) from sync_row k where k.business_id = p_business and k.tbl = 'contact' and k.id::text = r.data->>'contactId' and k.deleted_at is null)
        ) order by r.data->>'date', r.data->>'time'), '[]'::jsonb)
        from (select * from sync_row where business_id = p_business and tbl = 'appointment') r
        full join (select * from google_calendar_event where connection_id = c.id) e on e.appointment_id = r.id
        where e.appointment_id is not null or (r.deleted_at is null and r.data->>'date' between v_from and v_to)
      )))
    from google_calendar c where c.id = any (v_ids)), '[]'::jsonb),
    'leaving', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'business', c.business_id, 'google', c.google_hash, 'refresh', c.refresh_enc, 'calendar', c.calendar_id, 'lease', c.busy_until,
        'shared', exists (select 1 from google_calendar o where o.google_hash = c.google_hash and o.id <> c.id)))
      from google_calendar c where c.id = any (v_out)), '[]'::jsonb));
end $$;

-- Quita la conexión de quien ya no es dueño, cuando el servidor ya la limpió en Google.
create or replace function google_calendar_forget(p_key text, p_id uuid, p_lease timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform google_calendar_key(p_key);
  delete from google_calendar c where c.id = p_id and c.busy_until = p_lease and not google_calendar_alive(c);
  return found;
end $$;

-- 5) Termina la vuelta: apunta lo mandado y lo quitado, y suelta la conexión. Un calendario nuevo empieza sin nada apuntado.
--    Regresa falso si la vuelta perdió su turno, o si pide «reconectar» por un permiso que ya se cambió por otro.
create or replace function google_calendar_done(p_key text, p_id uuid, p_lease timestamptz, p_calendar text, p_sent jsonb, p_gone jsonb, p_status text, p_ok boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v google_calendar; v_old boolean;
begin
  perform google_calendar_key(p_key);
  select * into v from google_calendar where id = p_id for update;
  if v.id is null or (p_lease is not null and v.busy_until is distinct from p_lease) then return false; end if;
  -- El turno dura 70 segundos desde que empezó la vuelta (google_calendar_work).
  v_old := p_status = 'reconectar' and p_lease is not null and v.saved_at > p_lease - interval '70 seconds';
  if p_calendar is not null and p_calendar is distinct from v.calendar_id then delete from google_calendar_event where connection_id = p_id; end if;
  insert into google_calendar_event (connection_id, appointment_id, sig, day)
    select p_id, (x->>'id')::uuid, x->>'sig', coalesce(x->>'day', '') from jsonb_array_elements(coalesce(p_sent, '[]'::jsonb)) x
    on conflict (connection_id, appointment_id) do update set sig = excluded.sig, day = excluded.day;
  delete from google_calendar_event where connection_id = p_id and appointment_id in (select value::uuid from jsonb_array_elements_text(coalesce(p_gone, '[]'::jsonb)));
  update google_calendar set calendar_id = coalesce(p_calendar, calendar_id), status = case when v_old then status else coalesce(p_status, status) end,
    last_ok = case when p_ok then now() else last_ok end, busy_until = case when p_lease is null then busy_until else null end where id = p_id;
  return not coalesce(v_old, false);
end $$;

-- Teléfonos del dueño de una conexión que caducó, para avisarle. Los aparatos que usa un empleado con PIN no reciben este aviso.
create or replace function google_calendar_subs(p_key text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform google_calendar_key(p_key);
  return coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from google_calendar c join push_subscription s on s.business_id = c.business_id and s.user_id = c.user_id
    where c.id = p_id and not exists (select 1 from sync_row e where e.business_id = c.business_id and e.tbl = 'employee' and e.id::text = s.employee_id and e.data->>'role' = 'employee')), '[]'::jsonb);
end $$;

-- 6) Lo que enseña la pantalla. Sin permisos ni identificadores de Google.
create or replace function google_calendar_status(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform google_calendar_owner(p_business);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'status', status, 'lastOk', last_ok, 'mine', user_id = auth.uid()) order by created_at)
    from google_calendar c where business_id = p_business and google_calendar_alive(c)), '[]'::jsonb);
end $$;

-- 7) Desconectar en dos pasos: primero se aparta y se regresa lo necesario para quitarlo de Google; al final se borra.
create or replace function google_calendar_drop(p_key text, p_business uuid, p_id uuid, p_final boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v google_calendar;
begin
  perform google_calendar_key(p_key);
  perform google_calendar_owner(p_business);
  select * into v from google_calendar where id = p_id and business_id = p_business for update;
  if v.id is null then return null; end if;
  if p_final then
    delete from google_calendar where id = p_id;
    return jsonb_build_object('ok', true);
  end if;
  if v.busy_until > now() then raise exception 'ocupado' using errcode = '55P03'; end if;
  update google_calendar set busy_until = now() + interval '70 seconds' where id = p_id;
  return jsonb_build_object('refresh', v.refresh_enc, 'calendar', v.calendar_id, 'google', v.google_hash,
    -- Con la misma cuenta de Google en otro negocio, quitar el permiso apagaría también aquel.
    'shared', exists (select 1 from google_calendar o where o.google_hash = v.google_hash and o.id <> v.id));
end $$;

revoke all on function google_calendar_key(text), google_calendar_owner(uuid), google_calendar_alive(google_calendar), google_calendar_forget(text, uuid, timestamptz), google_calendar_begin(text, uuid, text, text, text), google_calendar_take(text, text),
  google_calendar_save(text, uuid, uuid, text, text, text), google_calendar_businesses(text), google_calendar_work(text, uuid, boolean),
  google_calendar_done(text, uuid, timestamptz, text, jsonb, jsonb, text, boolean), google_calendar_subs(text, uuid),
  google_calendar_status(uuid), google_calendar_drop(text, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function google_calendar_begin(text, uuid, text, text, text), google_calendar_status(uuid), google_calendar_drop(text, uuid, uuid, boolean) to authenticated;
grant execute on function google_calendar_work(text, uuid, boolean) to anon, authenticated;
grant execute on function google_calendar_take(text, text), google_calendar_save(text, uuid, uuid, text, text, text), google_calendar_businesses(text),
  google_calendar_done(text, uuid, timestamptz, text, jsonb, jsonb, text, boolean), google_calendar_subs(text, uuid), google_calendar_forget(text, uuid, timestamptz) to anon;

notify pgrst, 'reload schema';
