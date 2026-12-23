-- Agenda en el calendario del iPhone: enlace privado /cal/<token>.ics (api/galeria.ts?cal=). Se puede aplicar más de una vez.
-- Solo agrega cosas nuevas: la app ya publicada no se entera.
-- El token lo hace el teléfono y se enseña una vez; aquí solo vive su sha256.
-- El dueño y su esposa pueden usar la misma cuenta: por eso hay un enlace por teléfono y crear uno NO anula los demás.
create table if not exists calendar_feed (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  user_id uuid not null,
  token_hash text not null unique,
  label text not null default '',
  opts jsonb not null default '{"direccion":true,"alarmas":true}',
  created_at timestamptz not null default now(),
  -- Última vez que un calendario lo leyó: sirve para decir «ya está conectado».
  read_at timestamptz,
  revoked_at timestamptz
);
create index if not exists calendar_feed_business on calendar_feed (business_id) where revoked_at is null;
alter table calendar_feed enable row level security;
revoke all on calendar_feed from anon, authenticated;

-- Un empleado con cuenta propia (role = 'employee') es miembro del negocio, pero no puede sacar la agenda completa.
create or replace function calendar_is_owner(p_business uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_member where business_id = p_business and user_id = auth.uid() and role = 'owner')
$$;

-- Texto sin teléfonos ni montos. `p_digits` menor a 10: un título; 10 o más: una dirección.
-- Título: se quita todo número de 3 cifras o más que no sea una medida (240x60, 90 cm) o un domicilio (depto 304); si habla de dinero, también los chicos.
-- Dirección: el número de la calle y el código postal se quedan; solo se va lo que tiene forma de teléfono o viene con una palabra de dinero.
create or replace function calendar_safe_text(p_text text, p_digits int default 7) returns text
language plpgsql immutable set search_path = public as $$
declare
  v text := left(coalesce(p_text, ''), 1000);
  m text;
  pat text;
  money boolean;
  -- Lo que se protege se escribe con otros «dígitos» y al final regresa a ser número.
  mark constant text := E'\uE000\uE001\uE002\uE003\uE004\uE005\uE006\uE007\uE008\uE009';
  word constant text := '\m(?:cobr(?:ar\w*|os?|an?|ó|é|anzas?|ando)|pag(?:ar\w*|os?|an?|ó|ué|ando)|abon(?:ar\w*|os?|an?|ó|é)|anticip\w*|adeud\w*|deb(?:en?|o|es|emos|er|ido|[ií]an?)|sald(?:os?|ar\w*)|rest(?:o|an?|antes?|ar[ií]an?)|total(?:es)?|precios?|falt(?:an?|antes?|ar[ií]an?|ar[aá]n?)|liquid\w*|cuestan?|cost(?:os?|ar\w*|ó)|enganches?|deposit(?:ar\w*|a|ó|é|en?)|transfer\w*|transfiere\w*|pendientes?|importes?|montos?|presupuestos?|vale|valen|cheques?|qued(?:ó|a|amos|aron|ar[ií]a)\s+en(?=\s+\$?\s?\d)(?!\s+\d{1,2}\s+de\s+[a-záéíóú]{4,})|sueldos?|prest(?:ar\w*|amos?|ó|é))\M';
  -- Una cantidad, también con espacio en los miles («12 500»), y lo que la acompaña.
  num constant text := '(?:\d{1,3}(?:[ .,'']\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d(?:[\d.,]*\d)?)';
  unit constant text := '(?:\s*(?:mil(?:\s+pesos|\s+\d{1,3})?|mill[oó]n(?:es)?|pesos|pesitos|varos|mxn|usd|d[oó]lares|dlls)\M)';
  one constant text := '(?:un[ao]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)';
  ten constant text := '(?:diez|once|doce|trece|catorce|quince|dieci\w+|veinte|veinti\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)';
  big constant text := '(?:mil(?:es)?|mill[oó]n(?:es)?|cien(?:to)?|(?:dos|tres|cuatro|seis|sete|ocho|nove)cient[oa]s|quinient[oa]s)';
  spoken constant text := '\m(?:(?:' || ten || '|' || one || ')\s+(?:y\s+' || one || '\s+)?)?' || big || '(?:\s+(?:y\s+)?(?:' || big || '|' || ten || '|' || one || '))*\M(?:\s+pesos\M)?';
begin
  -- Un número copiado de la agenda del teléfono trae espacios y guiones raros, y marcas que no se ven.
  v := translate(v, E'\u00A0\u2007\u2009\u202F\u2010\u2011\u2012\u2013\u2014\u2019\u200B\u200E\u200F\u202A\u202B\u202C\u202D\u202E\u2060\u2066\u2067\u2068\u2069\uFEFF' || mark, '    -----''');
  if v !~ '\d' and v !~* spoken and v !~* ten then return left(trim(regexp_replace(v, '\s+', ' ', 'g')), 300); end if;

  -- El enlace del mapa y las coordenadas sirven para llegar. Si el enlace trae algo con forma de teléfono, solo se cuidan las coordenadas.
  loop
    pat := '(https?://(?!\S*[=/+]\d{10,13}(?![\d.]))(?:(?:www\.)?google\.[a-z.]{2,6}/maps|maps\.google\.|maps\.app\.goo\.gl/|goo\.gl/maps|(?:www\.|ul\.)?waze\.com/|maps\.apple\.com/)[^\s\uE000-\uE009]*|-?\d{1,3}\.\d{4,}(?:\s*,\s*|%2C)-?\d{1,3}\.\d{4,})';
    m := (regexp_match(v, pat, 'i'))[1];
    exit when m is null or m !~ '\d';
    v := replace(regexp_replace(v, pat, E'\uE00A', 'i'), E'\uE00A', translate(m, '0123456789', mark));
  end loop;

  -- «378*123*4567»: con asteriscos también es un teléfono, no una medida.
  v := regexp_replace(v, '(?<![\d*])(\d{3})\*(\d{3})\*(\d{4}|\d{2}\*\d{2})(?![\d*]|\s*(?:cm|mm)\M)|(?<![\d*])(\d{2})\*(\d{4})\*(\d{4})(?![\d*]|\s*(?:cm|mm)\M)', ' ', 'g');

  -- Teléfonos. Los grupos tienen que ser los de un teléfono: juntar números sueltos se llevaba el de la casa con el código postal.
  v := regexp_replace(v, '(\m(?:tel(?:s|[eé]fonos?|[eé]f)?|cel(?:s|ular(?:es)?)?|whats(?:app)?|wsp|m[oó]vil)\M[\s.:#,]{0,4})\+?[\d .\-/]*(?:\(\s*\d{2,3}\s*\))?[ .\-/]*\d[\d .\-/]*', '\1 ', 'gi');
  v := regexp_replace(v, '(?:\+\s?\d{1,3}[ .\-/]{0,3}(?:1[ .\-/]{1,3})?|(?<!\d)0(?:1|44|45)[ .\-/]{1,3})?(?:\(\s*\d{2,3}\s*\)[ .\-/]{0,3}(?:\d{7,8}|\d{3,4}[ .\-/]{1,3}\d{4}|\d{3}[ .\-/]{1,3}\d{2}[ .\-/]{1,3}\d{2}|\d{2}(?:[ .\-/]{1,3}\d{2}){3})|(?<!\d)(?<!\d[.,])(?:\d{3}[ .\-/]{1,3}\d{3}[ .\-/]{1,3}\d{4}|\d{3},\s?\d{3},\s?\d{4}|\d{2,3}[.\-/]\s?\d{7,8}|\d{5}[.\-/]\d{5}|\d{7,}))(?!\d)', ' ', 'g');
  v := regexp_replace(v, '(?:\+\s?\d{1,3}[ .\-/]{0,3})?(?<!\d)(?<!\d[.,])(?:\d{2}(?:[ .\-/]{1,3}\d{4}){2}|\d{4}(?:[ .\-/]{1,3}\d{3}){2}|\d{3}[ .\-/]{1,3}\d{4}[ .\-/]{1,3}\d{3}|\d{2}(?:[ .\-/]{1,3}\d{2}){4}(?![ .\-/]{1,3}\d{2}(?!\d))|\d{3}[ .\-/]{1,3}\d{3}(?:[ .\-/]{1,3}\d{2}){2}|\d{4}(?:[ .\-/]{1,3}\d{2}){3}|\d{3}(?:[ .\-/]{1,3}\d{2}){2}[ .\-/]{1,3}\d{3}|\d{4}[ .\-/]{1,3}\d{6}|\d{6}[ .\-/]{1,3}\d{4}|\d{3}[ .\-/]{1,3}\d{4}|\d{4}[ .\-/]{1,3}\d{4}(?![ .\-/]{1,3}\d{4}(?!\d))|\d{3}(?:[ .\-/]{1,3}\d{2}){2})(?!\d)', ' ', 'g');

  money := v ~* word;
  v := regexp_replace(v, '\$\s*' || num || '(?:' || unit || '|\s*k\M)?', ' ', 'gi');
  if p_digits < 10 then
    v := regexp_replace(v, num || '(?:' || unit || '|\s*k\M)', ' ', 'gi');
    v := regexp_replace(v, '\+?\d([ ().\-/]{0,3}\d){' || (greatest(p_digits, 2) - 1) || ',}', ' ', 'g');
    -- Medidas, horas, fechas y piezas. «2 x 500» es precio, no medida.
    loop
      pat := '((?<![\d.,])(?!\d{1,2}\s*[x×*]\s*\d{3,}(?!\s*(?:cm|mm|m\M|[x×*\d]))(?<!\d\d\s?[x×*]\s?\d\d\d))(?!\d{3,4}\s*[x×*]\s*\d(?![\d.,]|\s*(?:cm|mm|m\M|[x×*])))\d{1,4}(?:[.,]\d{1,2})?(?:\s*(?:cm|mm|mts?|"))?(?:\s*[x×*]\s*\d{1,4}(?:[.,]\d{1,2})?(?:\s*(?:cm|mm|mts?|m\M|"))?)+(?!\d)'
        || '|(?<![\d.,])\d{1,4}(?:[.,]\d{1,2})?\s*(?:(?:cms?|mms?|mts?|m|m2|metros?|cent[ií]metros?|mil[ií]metros?|pulgadas?|pies|kgs?|kilos?|litros?)\M|")'
        || '|(?<!\d)\d{1,2}:\d{2}(?!\d)|(?<!\d)\d{1,2}\s*[ap]\.?\s?m\M|\ma\s+las?\s+\d{1,2}(?!\d)|(?<![\d/])\d{1,2}/\d{1,2}(?![\d/])'
        || '|(?<!\d)\d{1,2}\s+(?:de\s+(?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\w*|(?:puerta|caj[oó]n|closet|cl[oó]set|mueble|pieza|hoja|tabla|silla|mesa|repisa|entrepa[ñn]o|cocina|base|alacena|bur[oó]|cama|d[ií]a|hora|semana|cliente|bisagra|jaladera|corredera)\w*)' || case when money then '' else
           '|\m(?:depto|departamento|casa|lote|cuarto|local|interior|int|n[uú]mero|n[uú]m|no)\M\.?\s*#?\s*\d{1,4}(?!\d)|#\s?\d{1,4}(?!\d)' end || ')';
      m := (regexp_match(v, pat, 'i'))[1];
      exit when m is null or m !~ '\d';
      v := replace(regexp_replace(v, pat, E'\uE00A', 'i'), E'\uE00A', translate(m, '0123456789', mark));
    end loop;
    v := regexp_replace(v, '\d{1,3}(?:[ .,'']\d{3})+(?:[.,]\d+)?(?!\d)|\d{3,}(?:[.,]\d+)?', ' ', 'g');
    v := regexp_replace(v, spoken, ' ', 'gi');
    if money then v := regexp_replace(v, '\d+(?:[.,]\d+)?|\m' || ten || '(?:\s+y\s+' || one || ')?\M', ' ', 'gi'); end if;
  else
    -- «Privada del Pago 120», «Calle de los Abonos 14»: la calle se llama así y el número es de la casa.
    loop
      pat := '(\m(?:calles?|privada|priv|pvda|cerrada|avenida|av|andador|callej[oó]n|camino|boulevard|blvd|bulevar|calzada|circuito|retorno|paseo|prolongaci[oó]n|glorieta|plaza|colonia|col|fraccionamiento|fracc)\M\.?\s+del?\s+(?:(?:la|las|los|el)\s+)?' || word || '\s*,?\s*(?:#|n[uú]m(?:ero)?\.?|no\.?)?\s*\d{1,4}(?!\d|[.,]\d|' || unit || '|\s*k\M))';
      m := (regexp_match(v, pat, 'i'))[1];
      exit when m is null or m !~ '\d';
      v := replace(regexp_replace(v, pat, E'\uE00A', 'i'), E'\uE00A', translate(m, '0123456789', mark));
    end loop;
    if money then
      -- «500 de anticipo», y «…, 500 anticipo» solo al empezar un pedazo: «Hidalgo 12 saldo» no es un monto.
      v := regexp_replace(v, num || '(?:' || unit || '|\s*k\M)?\s+(?:de|del|por|como|es)\s+(?:(?:el|la|los|su)\s+)?(' || word || ')(?![^\d,;]{0,40}\d)', ' \1', 'gi');
      v := regexp_replace(v, '(^|[,;(]\s*)' || num || '(?:' || unit || '|\s*k\M)?\s+(' || word || ')(?![^\d,;]{0,40}\d)', '\1\2', 'gi');
      -- El monto que sigue a la palabra; «cobrar en Hidalgo 12» es la dirección.
      v := regexp_replace(v, '(' || word || '(?:\s*[,:]\s*|(?:(?!\men\s+(?!efectivo|transfer|total|(?:la|el|su)\s+(?:casa|obra|taller|entrega|instalaci|puerta)))[^\d,;]){0,40}))' || num || '(?:' || unit || '|\s*k\M)?(?:\s*(?:y|o|m[aá]s|[+/\-])\s*' || num || '(?:' || unit || '|\s*k\M)?)*', '\1 ', 'gi');
      v := regexp_replace(v, spoken || '|\m' || ten || '(?:\s+y\s+' || one || ')?\M(?=\s+(?:pesos|de\s+' || word || '))', ' ', 'gi');
    end if;
    v := regexp_replace(v, '(^|[,;]\s*)' || num || unit, '\1', 'gi');
    v := regexp_replace(v, '(?<![\d.,])\d(?:[\d.,]*\d)?' || unit || '|(?<![\d.,])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?!\d)|' || spoken || '(?<=pesos)', ' ', 'gi');
    v := regexp_replace(v, '(\d[^,;]*[,;]\s*)\d{1,3}\s*k\M', '\1', 'gi');
  end if;

  -- Paréntesis vacíos y puntuación que quedó suelta.
  v := regexp_replace(v, '\$|\(\s*\)', ' ', 'g');
  v := regexp_replace(regexp_replace(v, '\s+', ' ', 'g'), '\s+([,;.)])', '\1', 'g');
  v := regexp_replace(regexp_replace(v, '([,;])(?:\s*[,;])+', '\1', 'g'), '^[\s,;:/+\-]+|[\s,;:/+\-]+$', '', 'g');
  return left(translate(v, mark, '0123456789'), 300);
end $$;

-- Las citas de un negocio para un calendario: de hace 30 días a 12 meses, máximo 500 y primero las que vienen.
-- Nunca salen notas, montos ni teléfonos; del cliente, solo su nombre de pila. Uso interno (también le sirve a Google Calendar).
create or replace function calendar_events(p_business uuid, p_opts jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  with biz as (
    select data, (now() at time zone coalesce((select z.name from pg_timezone_names z where z.name = data->>'timezone'), 'America/Mexico_City'))::date as hoy
    from sync_row where business_id = p_business and tbl = 'business' and id = p_business and deleted_at is null
  ), citas as (
    select a.id, a.data as d, a.deleted_at, a.data->>'date' as dia, to_char(b.hoy, 'YYYY-MM-DD') as hoy
    from sync_row a, biz b
    where a.business_id = p_business and a.tbl = 'appointment'
      and a.data->>'date' ~ '^\d{4}-\d{2}-\d{2}$'
      and a.data->>'date' between to_char(b.hoy - 30, 'YYYY-MM-DD') and to_char(b.hoy + interval '12 months', 'YYYY-MM-DD')
      -- Una borrada sale un mes como cancelada; después simplemente ya no viene.
      and (a.deleted_at is null or a.deleted_at > now() - interval '30 days')
  ), elegidas as (
    select * from citas
    order by dia < hoy, case when dia >= hoy then dia end, dia desc, id
    limit 500
  )
  select jsonb_build_object(
    'name', left(coalesce(b.data->>'name', ''), 80),
    'timezone', b.data->>'timezone',
    'events', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', e.id,
        'rev', case when jsonb_typeof(e.d->'rev') = 'number' then e.d->'rev' end,
        'kind', case when e.d->>'kind' = 'otro' and coalesce(e.d->>'recordatorio', '') = 'true' then 'recordatorio' else e.d->>'kind' end,
        'who', nullif(calendar_safe_text(substring(trim(c.data->>'name') from '(?i)^(?:(?:don|doña|sra?|srita|arq|ing|lic|dra?|prof)\.?\s+)?\S+')), ''),
        'title', nullif(calendar_safe_text(e.d->>'title'), ''),
        'address', case when p_opts->>'direccion' is distinct from 'false' then nullif(calendar_safe_text(e.d->>'address', 10), '') end,
        'date', e.dia,
        'time', case when e.d->>'time' ~ '^([01]\d|2[0-3]):[0-5]\d$' then e.d->>'time' end,
        'alarms', case when p_opts->>'alarmas' = 'false' then '[]'::jsonb when jsonb_typeof(e.d->'alarms') = 'array' then e.d->'alarms' end,
        'done', case when e.d->>'done' = 'true' then true end,
        'cancelled', case when e.deleted_at is not null then true end,
        'updatedAt', e.d->>'updatedAt')) order by e.dia, e.id)
      from elegidas e
      left join sync_row c on c.business_id = p_business and c.tbl = 'contact' and c.id::text = e.d->>'contactId'
    ), '[]'::jsonb))
  from biz b
$$;

-- El enlace es de quien lo creó: si esa persona ya no es dueña, no sirve, no se enseña y no ocupa lugar.
create or replace function calendar_feed_alive(f calendar_feed) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_member m where m.business_id = f.business_id and m.user_id = f.user_id and m.role = 'owner')
$$;

create or replace function calendar_feed_create(p_business uuid, p_hash text, p_label text, p_opts jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not calendar_is_owner(p_business) then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'bad_token' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('calendar_feed' || p_business::text, 0));
  if (select count(*) from calendar_feed f where f.business_id = p_business and f.revoked_at is null and calendar_feed_alive(f)) >= 6 then raise exception 'too_many' using errcode = '22023'; end if;
  insert into calendar_feed (business_id, user_id, token_hash, label, opts)
  values (p_business, auth.uid(), p_hash, left(trim(coalesce(p_label, '')), 40), jsonb_build_object(
    'direccion', p_opts->>'direccion' is distinct from 'false', 'alarmas', p_opts->>'alarmas' is distinct from 'false'))
  returning id into v_id;
  return v_id;
end $$;

-- Los enlaces que siguen sirviendo, para verlos y quitarlos desde cualquier teléfono del dueño. Nunca sale el token ni su hash.
create or replace function calendar_feed_list(p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not calendar_is_owner(p_business) then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'opts', opts, 'createdAt', created_at, 'readAt', read_at) order by created_at)
    from calendar_feed f where f.business_id = p_business and f.revoked_at is null and calendar_feed_alive(f)), '[]'::jsonb);
end $$;

-- Quita un enlace, o todos si no se dice cuál.
create or replace function calendar_feed_revoke(p_business uuid, p_id uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not calendar_is_owner(p_business) then raise exception 'forbidden' using errcode = '42501'; end if;
  update calendar_feed set revoked_at = now() where business_id = p_business and revoked_at is null and (p_id is null or id = p_id);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- La lee el calendario, sin sesión: solo con el token. Malo, anulado o de alguien que ya no es dueño: null, sin decir cuál.
create or replace function calendar_feed_read(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_feed calendar_feed;
begin
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
  select f.* into v_feed from calendar_feed f
  where f.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and f.revoked_at is null
    and calendar_feed_alive(f);
  if not found then return null; end if;
  update calendar_feed set read_at = now() where id = v_feed.id and (read_at is null or read_at < now() - interval '5 minutes');
  return calendar_events(v_feed.business_id, v_feed.opts);
end $$;

revoke all on function calendar_is_owner(uuid), calendar_safe_text(text, int), calendar_events(uuid, jsonb), calendar_feed_alive(calendar_feed) from public, anon, authenticated;
revoke all on function calendar_feed_create(uuid, text, text, jsonb), calendar_feed_list(uuid), calendar_feed_revoke(uuid, uuid), calendar_feed_read(text) from public, anon, authenticated;
grant execute on function calendar_feed_create(uuid, text, text, jsonb), calendar_feed_list(uuid), calendar_feed_revoke(uuid, uuid) to authenticated;
grant execute on function calendar_feed_read(text) to anon, authenticated;

notify pgrst, 'reload schema';
