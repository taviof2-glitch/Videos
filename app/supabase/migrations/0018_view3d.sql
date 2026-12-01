-- 3D para el cliente (/v/<código>): el mueble, la cocina o el cuarto guardado con la cotización, para girarlo en su teléfono.
-- Solo existe si el negocio compartió el enlace (quote.view3d.token).
create index if not exists sync_row_view3d on sync_row ((data->'view3d'->>'token')) where data ? 'view3d';

create or replace function public_view3d(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_row sync_row; v_b jsonb;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{16,64}$' then return null; end if;
  select * into v_row from sync_row where tbl = 'quote' and deleted_at is null and data->'view3d'->>'token' = p_token limit 1;
  if v_row is null then return null; end if;
  select data into v_b from sync_row where business_id = v_row.business_id and tbl = 'business' and id = v_row.business_id;
  return jsonb_strip_nulls(jsonb_build_object(
    'business', jsonb_build_object('name', v_b->>'name', 'phone', v_b->>'phone', 'country', v_b->>'country', 'logo', v_b->>'logo'),
    'quoteTitle', v_row.data->>'title',
    'view', (v_row.data->'view3d') - 'token'
  ));
end $$;

revoke all on function public_view3d(text) from public;
grant execute on function public_view3d(text) to anon, authenticated;
notify pgrst, 'reload schema';
