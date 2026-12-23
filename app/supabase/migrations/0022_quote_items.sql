-- El enlace del cliente (/c/<código>) también recibe las medidas y el descuento de cada artículo, para que los renglones
-- sumen lo mismo que el total. Solo cambia la lista `items` de public_quote; se puede aplicar más de una vez.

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
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.data->>'name', 'quantity', i.data->'quantity', 'unit', i.data->>'unit', 'unitPriceCents', i.data->'unitPriceCents',
                'width', i.data->'width', 'height', i.data->'height', 'discountType', i.data->>'discountType', 'discountValue', i.data->'discountValue') order by (i.data->>'position')::int), '[]'::jsonb)
              from sync_row i where i.business_id = v_row.business_id and i.tbl = 'quoteItem' and i.parent_id = v_row.id and i.deleted_at is null)
  ));
end $$;

revoke all on function public_quote(text) from public;
grant execute on function public_quote(text) to anon, authenticated;
notify pgrst, 'reload schema';
