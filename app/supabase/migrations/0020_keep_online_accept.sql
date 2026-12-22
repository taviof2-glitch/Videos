-- 1) Lo que el cliente acepta en línea (cotización en /c/ o un cambio a media obra en /s/) ya no se pierde cuando un
--    teléfono sube después una copia vieja de esa misma fila. Es sync_apply_row de 0001 con ese cuidado antes de guardar.
-- 2) Una cotización vencida ya no se puede aceptar desde el enlace.
-- 3) La página de la cotización sabe si el taller ya puso el precio de la opción que eligió el cliente (optionApplied).
create or replace function sync_apply_row(p_business uuid, p_tbl text, p_data jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p_data->>'id')::uuid;
  v_kind text := sync_table_kind(p_tbl);
  v_old sync_row;
  v_data jsonb := p_data;
  v_number bigint;
  v_counter text;
begin
  if v_kind is null or v_kind = 'child' then raise exception 'bad_table %', p_tbl using errcode = '22023'; end if;
  if p_tbl = 'business' then
    if v_id <> p_business then raise exception 'bad_business' using errcode = '22023'; end if;
  elsif (p_data->>'businessId') is distinct from p_business::text then
    raise exception 'bad_business' using errcode = '22023';
  end if;

  select * into v_old from sync_row where business_id = p_business and tbl = p_tbl and id = v_id for update;

  if v_kind = 'ledger' then
    if not found then
      insert into sync_row (business_id, tbl, id, data, deleted_at)
      values (p_business, p_tbl, v_id, v_data, (v_data->>'deletedAt')::timestamptz);
    elsif v_old.deleted_at is null and (v_data->>'deletedAt') is not null then
      update sync_row set data = v_old.data || jsonb_build_object('deletedAt', v_data->'deletedAt'),
        deleted_at = (v_data->>'deletedAt')::timestamptz
      where business_id = p_business and tbl = p_tbl and id = v_id;
    elsif v_old.data is distinct from v_data then
      -- Cambio descartado: se vuelve a enviar la fila para que ese dispositivo la corrija.
      update sync_row set data = data where business_id = p_business and tbl = p_tbl and id = v_id;
    end if;
    return null;
  end if;

  -- El borrado gana: una edición que llega después de borrar se descarta, y la fila borrada
  -- se vuelve a enviar (rev nuevo) para que el dispositivo que la editó se entere.
  if found and v_old.deleted_at is not null then
    if v_old.data is distinct from v_data then
      update sync_row set data = data where business_id = p_business and tbl = p_tbl and id = v_id;
    end if;
    return null;
  end if;

  -- Folios: la app marca con numberPending los creados sin conexión.
  v_counter := case p_tbl when 'quote' then 'quote' when 'order' then 'order' end;
  if v_counter is not null then
    if found and (v_old.data ? 'number') and not coalesce((v_old.data->>'numberPending')::boolean, false) then
      -- Ya tiene folio definitivo: nunca cambia.
      v_data := (v_data - 'numberPending') || jsonb_build_object('number', v_old.data->'number');
    elsif coalesce((v_data->>'numberPending')::boolean, false) then
      insert into business_counter (business_id, name, last_value) values (p_business, v_counter, 1)
      on conflict (business_id, name) do update set last_value = business_counter.last_value + 1
      returning last_value into v_number;
      v_data := (v_data - 'numberPending') || jsonb_build_object('number', v_number);
    elsif (v_data->>'number') is not null then
      -- Folio que ya traía el dispositivo (datos anteriores a la sincronización): el contador no baja de él.
      insert into business_counter (business_id, name, last_value) values (p_business, v_counter, (v_data->>'number')::bigint)
      on conflict (business_id, name) do update set last_value = greatest(business_counter.last_value, excluded.last_value);
    end if;
  end if;

  -- Lo que el cliente aceptó en su enlace no se pierde si un teléfono sube una copia que todavía no lo había visto
  -- (sin señal en el taller). La copia que sí lo vio ya trae acceptedOnline, así que el dueño puede seguir cambiando el estado.
  if v_old.id is not null and p_tbl = 'quote' and (v_old.data ? 'acceptedOnline') and not (v_data ? 'acceptedOnline') then
    v_data := v_data || jsonb_build_object('acceptedOnline', v_old.data->'acceptedOnline');
    if v_data->>'status' = 'pending' then v_data := v_data || jsonb_build_object('status', 'accepted'); end if;
    -- La opción que vale es la del cliente, aunque el taller ya hubiera puesto otra: entonces falta poner ese precio.
    if (v_old.data ? 'chosenOption') and v_data->'chosenOption' is distinct from v_old.data->'chosenOption' then
      v_data := v_data || jsonb_build_object('chosenOption', v_old.data->'chosenOption', 'optionApplied', false);
    end if;
  end if;
  -- Igual con los cambios a media obra que el cliente aceptó en su enlace de seguimiento.
  if v_old.id is not null and p_tbl in ('quote', 'txn')
     and jsonb_typeof(v_data->'job'->'changes') = 'array' and jsonb_typeof(v_old.data->'job'->'changes') = 'array' then
    v_data := jsonb_set(v_data, '{job,changes}', (
      select coalesce(jsonb_agg(case when o.c is not null and c.v->>'status' = 'pendiente'
                                     then c.v || jsonb_build_object('status', 'aceptado', 'acceptedAt', o.c->'acceptedAt', 'online', true)
                                     else c.v end order by c.n), '[]'::jsonb)
      from jsonb_array_elements(v_data->'job'->'changes') with ordinality c(v, n)
      left join lateral (select x as c from jsonb_array_elements(v_old.data->'job'->'changes') x
                         where x->>'id' = c.v->>'id' and x->>'online' = 'true' and x->>'status' = 'aceptado' limit 1) o on true));
  end if;

  insert into sync_row (business_id, tbl, id, data, deleted_at)
  values (p_business, p_tbl, v_id, v_data, (v_data->>'deletedAt')::timestamptz)
  on conflict (business_id, tbl, id) do update set data = excluded.data, deleted_at = excluded.deleted_at;
  return v_number;
end $$;

revoke all on function sync_apply_row(uuid, text, jsonb) from public, anon, authenticated;

-- El cliente acepta (con la opción que eligió). Solo cotizaciones pendientes y vigentes.
create or replace function public_accept_quote(p_token text, p_option int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row sync_row; v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); v_tz text;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{16,64}$' then return null; end if;
  select * into v_row from sync_row where tbl = 'quote' and deleted_at is null and data->>'shareToken' = p_token limit 1;
  if v_row is null then return null; end if;
  if v_row.data->>'status' <> 'pending' then return jsonb_build_object('ok', false, 'status', v_row.data->>'status'); end if;
  -- «Hoy» es el del negocio; si su zona no es válida, la del centro de México.
  select z.name into v_tz from sync_row b join pg_timezone_names z on z.name = b.data->>'timezone'
   where b.business_id = v_row.business_id and b.tbl = 'business' and b.id = v_row.business_id;
  if coalesce(v_row.data->>'validUntil', '') <> ''
     and left(v_row.data->>'validUntil', 10) < to_char(now() at time zone coalesce(v_tz, 'America/Mexico_City'), 'YYYY-MM-DD') then
    return jsonb_build_object('ok', false, 'status', 'expired');
  end if;
  if p_option is not null and (p_option < 0 or p_option >= coalesce(jsonb_array_length(v_row.data->'options'), 0)) then p_option := null; end if;
  update sync_row set data = data || jsonb_strip_nulls(jsonb_build_object('status', 'accepted', 'acceptedOnline', v_now, 'chosenOption', p_option, 'updatedAt', v_now,
      -- El precio que estaba puesto sirve solo si es el de esta misma opción; si eligió otra, falta ponerlo.
      'optionApplied', case when p_option is not null and v_row.data ? 'optionApplied'
                            then v_row.data->>'optionApplied' = 'true' and v_row.data->>'chosenOption' = p_option::text end))
   where business_id = v_row.business_id and tbl = 'quote' and id = v_row.id;
  return jsonb_build_object('ok', true, 'business', v_row.business_id, 'title', v_row.data->>'title', 'number', v_row.data->'number');
end $$;

-- Igual que en 0013, más optionApplied, que va siempre (true o false): si la página no lo recibe, sabe que el servidor es el anterior.
create or replace function public_quote(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row sync_row; v_b jsonb; v_c text;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{16,64}$' then return null; end if;
  select * into v_row from sync_row where tbl = 'quote' and deleted_at is null and data->>'shareToken' = p_token limit 1;
  if v_row is null then return null; end if;
  select data into v_b from sync_row where business_id = v_row.business_id and tbl = 'business' and id = v_row.business_id;
  select split_part(data->>'name', ' ', 1) into v_c from sync_row where business_id = v_row.business_id and tbl = 'contact' and id::text = v_row.data->>'contactId';
  return jsonb_strip_nulls(jsonb_build_object(
    'business', jsonb_build_object('name', v_b->>'name', 'phone', v_b->>'phone', 'country', v_b->>'country', 'logo', v_b->>'logo', 'currency', coalesce(v_b->>'currency', 'MXN'), 'payInfo', v_b->'payInfo'),
    'customer', v_c,
    'number', v_row.data->'number', 'title', v_row.data->>'title', 'status', v_row.data->>'status',
    'validUntil', v_row.data->>'validUntil', 'totalCents', v_row.data->'totalCents', 'taxCents', v_row.data->'taxCents', 'taxRate', v_row.data->'taxRate',
    'advanceCents', v_row.data->'advanceCents', 'notes', v_row.data->>'notes',
    'options', v_row.data->'options', 'chosenOption', v_row.data->'chosenOption', 'optionApplied', coalesce(v_row.data->'optionApplied', 'false'::jsonb), 'acceptedOnline', v_row.data->>'acceptedOnline',
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.data->>'name', 'quantity', i.data->'quantity', 'unit', i.data->>'unit', 'unitPriceCents', i.data->'unitPriceCents') order by (i.data->>'position')::int), '[]'::jsonb)
              from sync_row i where i.business_id = v_row.business_id and i.tbl = 'quoteItem' and i.parent_id = v_row.id and i.deleted_at is null)
  ));
end $$;

revoke all on function public_quote(text) from public;
grant execute on function public_quote(text) to anon, authenticated;
revoke all on function public_accept_quote(text, int) from public;
grant execute on function public_accept_quote(text, int) to anon, authenticated;
notify pgrst, 'reload schema';
