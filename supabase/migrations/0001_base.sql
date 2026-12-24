-- VM Movil: base de datos en la nube.
-- Las tablas viven en el esquema "private", que no se puede leer desde internet.
-- La app solo usa las funciones de "public" del final, y cada una revisa quien llama y que permisos tiene.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public;

create sequence private.rev_seq;

-- Todo lo de la app: un registro por articulo, venta, orden... "rev" sube con cada cambio (asi cada equipo pide solo lo nuevo)
create table private.registros (
  tabla text not null,
  id text not null,
  datos jsonb not null default '{}',
  borrado boolean not null default false,
  importado boolean not null default false,
  rev bigint not null,
  peso integer not null default 0,
  actualizado timestamptz not null default now(),
  primary key (tabla, id)
);
create index registros_rev on private.registros (rev);

-- Paquetes de cambios ya recibidos: si un equipo repite uno, no se aplica dos veces
create table private.lotes (id text primary key, autor uuid, fecha timestamptz not null default now());
-- Une cada cuenta (correo y contraseña) con una persona del equipo. El rol esta en registros, tabla "equipo"
create table private.miembros (
  user_id uuid primary key references auth.users (id) on delete cascade,
  persona_id text not null unique,
  creado timestamptz not null default now()
);
-- Codigos de invitacion de un solo uso (se guarda su huella, no el codigo)
create table private.codigos (huella text primary key, persona_id text not null, vence timestamptz not null);
-- Correos con permiso para crear su cuenta ahora mismo (ver el disparador de auth.users)
create table private.altas (correo text primary key, vence timestamptz not null);
-- Cada equipo numera sus facturas con su propia letra, para que nunca se repitan
create table private.dispositivos (
  n integer generated always as identity (start with 0 minvalue 0),
  id text primary key, serie text not null, visto timestamptz not null default now()
);
create table private.estado (id boolean primary key default true check (id), importado timestamptz, principal text);
insert into private.estado default values;

alter table private.registros enable row level security;
alter table private.lotes enable row level security;
alter table private.miembros enable row level security;
alter table private.codigos enable row level security;
alter table private.altas enable row level security;
alter table private.dispositivos enable row level security;
alter table private.estado enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- ===== Quien llama y que puede =====
create function private.yo() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('persona', e.id, 'nombre', e.datos->>'nombre', 'rol', e.datos->>'rol', 'permisos',
    case when e.datos->>'rol' = 'dueño' then '["*"]'::jsonb
      else coalesce((select c.datos->'permisos'->(e.datos->>'rol') from private.registros c where c.tabla = 'config' and c.id = 'config'),
        case e.datos->>'rol' when 'vendedor' then '["caja","ventas","reparaciones","clientes","turno"]'::jsonb
          when 'tecnico' then '["reparaciones","clave"]'::jsonb else '[]'::jsonb end) end)
  from private.miembros m
  join private.registros e on e.tabla = 'equipo' and e.id = m.persona_id and not e.borrado
  where m.user_id = (select auth.uid()) and coalesce(e.datos->>'activo', 'true') <> 'false'
$$;

create function private.puede(y jsonb, variadic lista text[]) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(y->'permisos' ? '*' or y->'permisos' ?| lista, false)
$$;
-- Para las reglas de las fotos
create function private.puedo(permiso text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.puede(private.yo(), permiso)
$$;

-- ===== Que parte de cada registro puede ver =====
create function private.sin_costos(lista jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(case when x ? 'costo' then x || '{"costo":null}' else x end order by n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(lista) = 'array' then lista else '[]'::jsonb end) with ordinality as t(x, n)
$$;

create function private.ver(y jsonb, t text, d jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare costos boolean := private.puede(y, 'costos', 'reportes', 'comisiones');
begin
  case t
    when 'articulos' then
      return case when d ? 'costo' and not private.puede(y, 'costos', 'compras') then d || '{"costo":null}' else d end;
    when 'ventas' then
      if not private.puede(y, 'caja', 'ventas', 'anular', 'reportes', 'comisiones') then return null; end if;
      return case when costos then d else d || jsonb_build_object('items', private.sin_costos(d->'items')) end;
    when 'ordenes' then
      if not private.puede(y, 'reparaciones', 'ventas', 'reportes', 'comisiones') then return null; end if;
      return case when costos then d else d || jsonb_build_object('piezas', private.sin_costos(d->'piezas')) end;
    when 'clientes' then
      if private.puede(y, 'clientes', 'ventas') then return d; end if;
      if not private.puede(y, 'caja', 'reparaciones') then return null; end if;
      return jsonb_build_object('nombre', d->'nombre', 'telefono', d->'telefono');
    when 'dinero' then return case when private.puede(y, 'turno', 'reportes') then d end;
    when 'turnos' then
      if private.puede(y, 'turno', 'reportes') then return d; end if;
      return (select jsonb_object_agg(k, v) from jsonb_each(d) as e(k, v) where k in ('apertura', 'cierre'));
    when 'proveedores', 'compras' then return case when private.puede(y, 'compras') then d end;
    when 'fotos' then return case when private.puede(y, 'reparaciones') then d end;
    when 'equipo' then
      return case when private.puede(y, '*') then d else jsonb_build_object('nombre', d->'nombre', 'rol', d->'rol', 'activo', coalesce(d->'activo', 'true')) end;
    when 'config', 'combos', 'compat', 'notas', 'movimientos' then return d;
    else return null;
  end case;
end $$;

-- ===== Que cambios puede hacer =====
create function private.permitido(y jsonb, t text, nuevo boolean, claves text[], actual jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if y->>'rol' = 'dueño' then return true; end if;
  if 'comisionPagada' = any (claves) and not private.puede(y, 'comisiones') then return false; end if;
  case t
    when 'articulos' then
      return private.puede(y, 'editar') or (not nuevo and (
        (claves <@ array['cantidad', 'imeis'] and private.puede(y, 'caja', 'ventas', 'reparaciones', 'compras', 'anular'))
        or (claves <@ array['cantidad', 'imeis', 'costo'] and private.puede(y, 'compras'))
        or (claves <@ array['sku'] and coalesce(actual->>'sku', '') = '')));
    when 'movimientos' then return nuevo and private.puede(y, 'caja', 'ventas', 'reparaciones', 'compras', 'anular', 'editar');
    when 'ventas' then
      if nuevo then return private.puede(y, 'caja'); end if;
      if claves && array['anulada', 'fechaAnulacion'] then return private.puede(y, 'anular'); end if;
      return private.puede(y, 'ventas', 'comisiones') and claves <@ array['items', 'abonos', 'devoluciones', 'historial', 'fechaPagado', 'cliente', 'clienteId', 'comisionPagada'];
    when 'dinero' then return case when nuevo then private.puede(y, 'caja', 'ventas', 'reparaciones', 'turno', 'compras', 'comisiones', 'anular') else private.puede(y, 'turno') end;
    when 'turnos' then return private.puede(y, 'turno');
    when 'clientes' then return private.puede(y, 'clientes') or ((nuevo or claves <@ array['telefono']) and private.puede(y, 'caja', 'ventas', 'reparaciones'));
    when 'ordenes' then return private.puede(y, 'reparaciones') or (not nuevo and private.puede(y, 'ventas', 'comisiones') and claves <@ array['pagos', 'fechaPagado', 'historial', 'comisionPagada']);
    when 'fotos' then return nuevo and private.puede(y, 'reparaciones');
    when 'proveedores', 'compras' then return private.puede(y, 'compras');
    when 'combos' then return private.puede(y, 'editar');
    when 'compat', 'notas' then return true;
    when 'config' then return claves <@ array['categorias'] and private.puede(y, 'editar');
    else return false; -- equipo: solo el dueño
  end case;
end $$;

-- ===== Unir cambios =====
-- Para comparar dos elementos de una lista sin fijarse en el costo (hay quien no lo ve)
create function private.sc(x jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(x) = 'object' then x - 'costo' else x end
$$;

-- Aplica solo lo que cambio: p = campos nuevos, q = campos quitados, mas = sumas (existencias), l = listas donde se agrega o quita
create function private.fusionar(d jsonb, op jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; x jsonb; arr jsonb; i integer;
begin
  d := d || coalesce(op->'p', '{}');
  if jsonb_typeof(op->'q') = 'array' then d := d - array(select jsonb_array_elements_text(op->'q')); end if;
  if jsonb_typeof(op->'mas') = 'object' then
    for k, v in select * from jsonb_each(op->'mas') loop
      d := d || jsonb_build_object(k, coalesce((d->>k)::numeric, 0) + (v #>> '{}')::numeric);
    end loop;
  end if;
  if jsonb_typeof(op->'l') = 'object' then
    for k, v in select * from jsonb_each(op->'l') loop
      arr := case when jsonb_typeof(d->k) = 'array' then d->k else '[]'::jsonb end;
      for x in select * from jsonb_array_elements(coalesce(v->'menos', '[]')) loop
        select n - 1 into i from jsonb_array_elements(arr) with ordinality as e(y, n) where private.sc(y) = private.sc(x) order by n limit 1;
        if i is not null then arr := arr - i; end if;
      end loop;
      for x in select * from jsonb_array_elements(coalesce(v->'mas', '[]')) loop
        if k not in ('imeis', 'fotos') or not arr @> jsonb_build_array(x) then arr := arr || jsonb_build_array(x); end if;
      end loop;
      d := d || jsonb_build_object(k, arr);
    end loop;
  end if;
  return d;
end $$;

-- Quien no ve costos manda "costo": null; aqui se completa con el costo verdadero
create function private.poner_costos(lista jsonb, vieja jsonb) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(
    case when jsonb_typeof(x) = 'object' and x->'costo' = 'null'::jsonb then
      case when jsonb_typeof(vieja->(n::int - 1)->'costo') = 'number' then x || jsonb_build_object('costo', vieja->(n::int - 1)->'costo')
        when jsonb_typeof(a.datos->'costo') = 'number' then x || jsonb_build_object('costo', a.datos->'costo')
        else x - 'costo' end
    else x end order by n), '[]'::jsonb)
  from jsonb_array_elements(lista) with ordinality as t(x, n)
  left join private.registros a on a.tabla = 'articulos' and a.id = x->>'id'
$$;

-- Lo que nunca debe guardarse en la nube
create function private.limpiar(t text, d jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select d - 'id' - 'actualizado' - 'clave' - 'pin' - 'sal' - 'recuperacion' - (case t when 'articulos' then 'estado' when 'fotos' then 'data' else 'id' end)
$$;

create function private.escribir(t text, i text, d jsonb, imp boolean) returns void language plpgsql set search_path = '' as $$
declare tam integer := octet_length(d::text);
begin
  if tam > 3000000 then raise exception 'Un registro es demasiado grande'; end if;
  insert into private.registros as r (tabla, id, datos, rev, peso, importado) values (t, i, d, nextval('private.rev_seq'), tam, imp)
  on conflict (tabla, id) do update set datos = excluded.datos, borrado = false, rev = excluded.rev, peso = excluded.peso, importado = excluded.importado, actualizado = now();
end $$;

create function private.aplicar(y jsonb, op jsonb) returns void language plpgsql set search_path = '' as $$
declare
  t text := op->>'t'; i text := op->>'id'; r private.registros; nuevo boolean; p jsonb; claves text[]; d jsonb;
begin
  if t is null or i is null or length(i) > 100 or jsonb_typeof(coalesce(op->'p', '{}')) <> 'object' then raise exception 'Cambio con formato incorrecto'; end if;
  if t not in ('articulos','ventas','clientes','ordenes','dinero','turnos','movimientos','proveedores','compras','combos','compat','notas','equipo','fotos','config') then raise exception 'Tabla desconocida'; end if;
  select * into r from private.registros where tabla = t and id = i;

  if coalesce((op->>'b')::boolean, false) then
    if not (y->>'rol' = 'dueño' or t in ('compat', 'notas') or (t in ('articulos', 'combos') and private.puede(y, 'editar'))
      or (t = 'clientes' and private.puede(y, 'clientes')) or (t = 'proveedores' and private.puede(y, 'compras'))) or t = 'config' then
      raise exception 'No tienes permiso para eliminar en %', t;
    end if;
    update private.registros set borrado = true, datos = '{}', peso = 0, rev = nextval('private.rev_seq'), actualizado = now() where tabla = t and id = i and not borrado;
    return;
  end if;

  nuevo := r.id is null or r.borrado;
  if nuevo and t <> 'config' and not coalesce((op->>'n')::boolean, false) then return; end if; -- ya lo borraron en otro equipo
  p := private.limpiar(t, coalesce(op->'p', '{}'));
  claves := array(select jsonb_object_keys(p)) || array(select jsonb_object_keys(coalesce(op->'mas', '{}'))) || array(select jsonb_object_keys(coalesce(op->'l', '{}')))
    || array(select jsonb_array_elements_text(coalesce(op->'q', '[]')));
  if not private.permitido(y, t, nuevo, claves, r.datos) then raise exception 'No tienes permiso para cambiar %', t; end if;

  if t = 'articulos' and not nuevo and not private.puede(y, 'costos', 'compras') then p := p - 'costo'; end if;
  if t = 'ventas' and jsonb_typeof(p->'items') = 'array' then p := p || jsonb_build_object('items', private.poner_costos(p->'items', r.datos->'items')); end if;
  if t = 'ordenes' then
    if jsonb_typeof(p->'piezas') = 'array' then p := p || jsonb_build_object('piezas', private.poner_costos(p->'piezas', null)); end if;
    if jsonb_typeof(op->'l'->'piezas'->'mas') = 'array' then op := jsonb_set(op, '{l,piezas,mas}', private.poner_costos(op->'l'->'piezas'->'mas', null)); end if;
  end if;
  if nuevo and t in ('movimientos', 'dinero', 'turnos') and y->>'rol' <> 'dueño' then p := p || jsonb_build_object('usuario', y->>'nombre'); end if;

  d := private.fusionar(case when nuevo then '{}'::jsonb else r.datos end, op || jsonb_build_object('p', p));
  if t = 'articulos' and coalesce((d->>'porImei')::boolean, false) then d := d || jsonb_build_object('cantidad', jsonb_array_length(coalesce(d->'imeis', '[]'))); end if;
  perform private.escribir(t, i, d, false);
end $$;

create function private.hay_dueno() returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from private.miembros m join private.registros e on e.tabla = 'equipo' and e.id = m.persona_id
    where not e.borrado and e.datos->>'rol' = 'dueño' and coalesce(e.datos->>'activo', 'true') <> 'false')
$$;

-- ===== Sincronizar: sube lo pendiente y baja lo nuevo en una sola llamada =====
create function private.sincronizar(p_lotes jsonb, p_desde bigint, p_firma text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  y jsonb := private.yo(); firma text; lote jsonb; op jsonb; hechos jsonb := '[]'; malos jsonb := '[]'; filas jsonb; ultimo bigint; todo boolean := false; motivo text;
begin
  if y is null then return '{"error":"sin_acceso"}'; end if;
  if jsonb_typeof(p_lotes) = 'array' and jsonb_array_length(p_lotes) > 0 then
    perform pg_advisory_xact_lock(7421); -- de uno en uno: asi "rev" siempre avanza en orden
    y := private.yo();
    if y is null then return '{"error":"sin_acceso"}'; end if;
    for lote in select * from jsonb_array_elements(p_lotes) loop
      if exists (select 1 from private.lotes where id = lote->>'id') then hechos := hechos || jsonb_build_array(lote->'id'); continue; end if;
      begin
        insert into private.lotes (id, autor) values (lote->>'id', auth.uid());
        for op in select * from jsonb_array_elements(lote->'ops') loop perform private.aplicar(y, op); end loop;
        if not private.hay_dueno() then raise exception 'Debe quedar al menos un dueño con cuenta'; end if;
        hechos := hechos || jsonb_build_array(lote->'id');
      exception when raise_exception or data_exception or integrity_constraint_violation then
        get stacked diagnostics motivo = message_text;
        malos := malos || jsonb_build_array(jsonb_build_object('id', lote->'id', 'error', motivo));
      end;
    end loop;
    y := private.yo();
    if y is null then return jsonb_build_object('error', 'sin_acceso', 'hechos', hechos); end if;
  end if;

  firma := md5((y - 'nombre')::text);
  if p_firma is distinct from firma or coalesce(p_desde, 0) <= 0 then p_desde := 0; todo := true; end if; -- cambiaron sus permisos: baja todo otra vez
  with cerca as materialized (
    select * from private.registros where rev > p_desde and (p_desde > 0 or not borrado) order by rev limit 1500
  ), suma as (select *, sum(peso + 200) over (order by rev) - peso as acumulado from cerca),
  pagina as materialized (select * from suma where acumulado <= 2500000)
  select max(rev), coalesce(jsonb_agg(case when borrado then jsonb_build_object('t', tabla, 'id', id, 'r', rev, 'b', true)
      else jsonb_build_object('t', tabla, 'id', id, 'r', rev, 'd', v) end order by rev) filter (where borrado or v is not null), '[]')
    into ultimo, filas
  from (select pagina.*, case when borrado then null else private.ver(y, tabla, datos) end as v from pagina) q;
  ultimo := coalesce(ultimo, p_desde);
  return jsonb_build_object('hechos', hechos, 'rechazados', malos, 'filas', filas, 'rev', ultimo, 'todo', todo, 'firma', firma, 'persona', y->'persona',
    'mas', exists (select 1 from private.registros where rev > ultimo and (p_desde > 0 or not borrado)),
    'importado', (select importado is not null from private.estado));
end $$;

-- ===== Subir por primera vez los datos de un equipo (solo el dueño y solo una vez) =====
create function private.importar(p_filas jsonb, p_inicio boolean, p_fin boolean, p_equipo text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare y jsonb := private.yo(); f jsonb; libre text;
begin
  if y is null or y->>'rol' <> 'dueño' then raise exception 'Solo el dueño puede subir los datos'; end if;
  perform pg_advisory_xact_lock(7421);
  if (select importado from private.estado) is not null then raise exception 'La nube ya tiene los datos de la tienda'; end if;
  if p_inicio then
    if exists (select 1 from private.registros where not importado and not borrado and tabla not in ('equipo', 'config')) then raise exception 'La nube ya tiene datos hechos en otro equipo'; end if;
    delete from private.registros where importado; -- una subida anterior que quedo a medias
  end if;
  for f in select * from jsonb_array_elements(coalesce(p_filas, '[]')) loop
    if f->>'t' not in ('articulos','ventas','clientes','ordenes','dinero','turnos','movimientos','proveedores','compras','combos','compat','notas','equipo','fotos','config') or length(f->>'id') not between 1 and 100 or jsonb_typeof(f->'d') <> 'object' then
      raise exception 'Dato con formato incorrecto';
    end if;
    if exists (select 1 from private.miembros where f->>'t' = 'equipo' and persona_id = f->>'id') then continue; end if;
    perform private.escribir(f->>'t', f->>'id', private.limpiar(f->>'t', f->'d'), true);
  end loop;
  if p_fin then
    update private.estado set importado = now(), principal = p_equipo;
    -- el equipo que traia las facturas sigue con su numeracion de siempre, sin letra
    select serie into libre from private.dispositivos where id = p_equipo;
    if libre is not null and libre <> '' then
      update private.dispositivos set serie = libre where serie = '';
      update private.dispositivos set serie = '' where id = p_equipo;
    end if;
  end if;
  return jsonb_build_object('total', (select count(*) from private.registros where importado and not borrado));
end $$;

create function private.registrar_equipo(p_id text) returns text language plpgsql security definer set search_path = '' as $$
declare s text; num integer;
begin
  if private.yo() is null or length(p_id) not between 8 and 100 then return null; end if;
  perform pg_advisory_xact_lock(7422);
  update private.dispositivos set visto = now() where id = p_id returning serie into s;
  if s is not null then return s; end if;
  insert into private.dispositivos (id, serie) values (p_id, '?') returning n into num;
  s := case when num = 0 then '' when num < 26 then chr(65 + num) else 'Z' || num end; -- '', B, C, D...
  update private.dispositivos set serie = s where id = p_id;
  return s;
end $$;

-- ===== Cuentas =====
create function private.huella(codigo text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(regexp_replace(codigo, '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;
create function private.nuevo_codigo(p_persona text) returns text language plpgsql set search_path = '' as $$
declare c text; b bytea := extensions.gen_random_bytes(12);
begin
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b, g) % 32 + 1, 1), '' order by g) into c from generate_series(0, 11) g;
  delete from private.codigos where persona_id = p_persona or vence < now();
  insert into private.codigos values (private.huella(c), p_persona, now() + interval '7 days');
  return substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4);
end $$;

-- El dueño crea el codigo con el que una persona pone (o cambia) su propia contraseña
create function private.crear_codigo(p_persona text) returns text language plpgsql security definer set search_path = '' as $$
declare y jsonb := private.yo();
begin
  if y is null or y->>'rol' <> 'dueño' then raise exception 'Solo el dueño puede crear codigos'; end if;
  if not exists (select 1 from private.registros where tabla = 'equipo' and id = p_persona and not borrado and coalesce(datos->>'activo', 'true') <> 'false') then raise exception 'Esa persona no esta en el equipo'; end if;
  return private.nuevo_codigo(p_persona);
end $$;

create function private.cuentas() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare y jsonb := private.yo();
begin
  if y is null or y->>'rol' <> 'dueño' then raise exception 'Solo el dueño puede ver las cuentas'; end if;
  return (select coalesce(jsonb_object_agg(m.persona_id, u.email), '{}') from private.miembros m join auth.users u on u.id = m.user_id);
end $$;

-- Solo para quien administra Supabase, desde su SQL Editor:  select private.codigo_dueno('Nombre');
-- Crea al dueño la primera vez; despues sirve para darle un codigo nuevo si olvido la contraseña.
create function private.codigo_dueno(p_nombre text) returns text language plpgsql set search_path = '' as $$
declare i text;
begin
  select id into i from private.registros where tabla = 'equipo' and not borrado and datos->>'rol' = 'dueño' and lower(datos->>'nombre') = lower(trim(p_nombre)) limit 1;
  if i is null then
    if private.hay_dueno() then raise exception 'Ya hay un dueño con otro nombre. Escribe el nombre igual que en la app.'; end if;
    i := 'dueno-' || replace(gen_random_uuid()::text, '-', '');
    perform private.escribir('equipo', i, jsonb_build_object('nombre', trim(p_nombre), 'rol', 'dueño', 'activo', true), false);
  end if;
  return private.nuevo_codigo(i);
end $$;

-- Nadie puede registrarse solo: una cuenta nueva solo entra si trae un codigo valido
create function private.revisar_alta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.altas where correo = lower(new.email) and vence > now();
  if not found then raise exception 'Registro cerrado'; end if;
  return new;
end $$;
create trigger vm_registro_cerrado before insert on auth.users for each row execute function private.revisar_alta();

-- ===== Lo unico que se ve desde internet =====
create function public.sincronizar(p_lotes jsonb, p_desde bigint, p_firma text) returns jsonb language sql set search_path = '' as 'select private.sincronizar(p_lotes, p_desde, p_firma)';
create function public.importar(p_filas jsonb, p_inicio boolean, p_fin boolean, p_equipo text) returns jsonb language sql set search_path = '' as 'select private.importar(p_filas, p_inicio, p_fin, p_equipo)';
create function public.registrar_equipo(p_id text) returns text language sql set search_path = '' as 'select private.registrar_equipo(p_id)';
create function public.crear_codigo(p_persona text) returns text language sql set search_path = '' as 'select private.crear_codigo(p_persona)';
create function public.cuentas() returns jsonb language sql set search_path = '' as 'select private.cuentas()';

-- Las usa solo la funcion "cuentas" del servidor
create function public.cuenta_validar(p_codigo text, p_correo text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c private.codigos; e jsonb; u uuid;
begin
  select * into c from private.codigos where huella = private.huella(p_codigo) and vence > now();
  if c.huella is null then return null; end if;
  select datos into e from private.registros where tabla = 'equipo' and id = c.persona_id and not borrado and coalesce(datos->>'activo', 'true') <> 'false';
  if e is null then return null; end if;
  select user_id into u from private.miembros where persona_id = c.persona_id;
  if u is null then
    insert into private.altas values (lower(p_correo), now() + interval '2 minutes') on conflict (correo) do update set vence = excluded.vence;
  end if;
  return jsonb_build_object('persona', c.persona_id, 'nombre', e->>'nombre', 'user', u);
end $$;
create function public.cuenta_ligar(p_codigo text, p_user uuid) returns boolean language plpgsql security definer set search_path = '' as $$
declare per text;
begin
  delete from private.codigos where huella = private.huella(p_codigo) and vence > now() returning persona_id into per;
  if per is null then return false; end if;
  insert into private.miembros (user_id, persona_id) values (p_user, per) on conflict (persona_id) do nothing;
  return exists (select 1 from private.miembros where user_id = p_user and persona_id = per);
end $$;

-- ===== Permisos de las funciones =====
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.sincronizar(jsonb, bigint, text), private.importar(jsonb, boolean, boolean, text), private.registrar_equipo(text),
  private.crear_codigo(text), private.cuentas(), private.puedo(text) to authenticated;
revoke execute on function public.sincronizar(jsonb, bigint, text), public.importar(jsonb, boolean, boolean, text), public.registrar_equipo(text),
  public.crear_codigo(text), public.cuentas(), public.cuenta_validar(text, text), public.cuenta_ligar(text, uuid) from public, anon, authenticated;
grant execute on function public.sincronizar(jsonb, bigint, text), public.importar(jsonb, boolean, boolean, text), public.registrar_equipo(text),
  public.crear_codigo(text), public.cuentas() to authenticated;
grant execute on function public.cuenta_validar(text, text), public.cuenta_ligar(text, uuid) to service_role;
