-- Seguimiento del cliente (/s/<código>): ahora también trae la garantía y los cambios pedidos a media obra, y el
-- cliente puede aceptar un cambio pendiente desde ahí. La etiqueta QR que se pega dentro del mueble lleva a esta página.
create or replace function public_job_extra(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_job jsonb;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{16,64}$' then return null; end if;
  select r.data->'job' into v_job from sync_row r
   where r.tbl in ('quote', 'txn') and r.deleted_at is null and r.data->'job'->>'trackToken' = p_token limit 1;
  if v_job is null then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'warrantyMonths', v_job->'warrantyMonths',
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('id', c->>'id', 'text', c->>'text', 'cents', c->'cents', 'status', c->>'status')), '[]'::jsonb)
                from jsonb_array_elements(coalesce(v_job->'changes', '[]'::jsonb)) c where c->>'status' <> 'rechazado')
  ));
end $$;

create or replace function public_accept_change(p_token text, p_change text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row sync_row; v_now text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); v_text text;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{16,64}$' or coalesce(p_change, '') !~ '^[0-9a-f-]{36}$' then return null; end if;
  select * into v_row from sync_row r
   where r.tbl in ('quote', 'txn') and r.deleted_at is null and r.data->'job'->>'trackToken' = p_token limit 1;
  if v_row is null then return null; end if;
  select c->>'text' into v_text from jsonb_array_elements(coalesce(v_row.data->'job'->'changes', '[]'::jsonb)) c where c->>'id' = p_change and c->>'status' = 'pendiente';
  if v_text is null then return jsonb_build_object('ok', false); end if;
  update sync_row set data = jsonb_set(jsonb_set(data, '{job,changes}',
      (select jsonb_agg(case when c->>'id' = p_change then c || jsonb_build_object('status', 'aceptado', 'acceptedAt', v_now, 'online', true) else c end)
         from jsonb_array_elements(data->'job'->'changes') c)), '{updatedAt}', to_jsonb(v_now))
   where business_id = v_row.business_id and tbl = v_row.tbl and id = v_row.id;
  return jsonb_build_object('ok', true, 'business', v_row.business_id, 'text', v_text);
end $$;

revoke all on function public_job_extra(text), public_accept_change(text, text) from public;
grant execute on function public_job_extra(text), public_accept_change(text, text) to anon, authenticated;
notify pgrst, 'reload schema';
