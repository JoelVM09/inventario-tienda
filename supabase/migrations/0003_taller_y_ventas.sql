-- Tablas nuevas (lista de espera, cotizaciones, donantes...), eliminar personas y catalogo publico.
-- Es compatible con la version anterior de la app: se puede aplicar antes de publicar la nueva.
-- "ver", "permitido", "aplicar" e "importar" reemplazan a las de 0001_base.sql.

create function private.tablas() returns text[] language sql immutable set search_path = '' as $$
  select array['articulos','ventas','clientes','ordenes','dinero','turnos','movimientos','proveedores','compras','combos','compat','notas','equipo','fotos','config',
    'espera','suspendidas','cotizaciones','donantes','fijos','precios','plantillas']
$$;
revoke execute on function private.tablas() from public, anon, authenticated;

create or replace function private.ver(y jsonb, t text, d jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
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
      -- para calcular los puntos en la caja hace falta saber quien recomendo a quien
      return jsonb_strip_nulls(jsonb_build_object('nombre', d->'nombre', 'telefono', d->'telefono', 'referidoPor', d->'referidoPor', 'referidoPremio', d->'referidoPremio', 'puntosAjustes', d->'puntosAjustes'));
    when 'dinero' then return case when private.puede(y, 'turno', 'reportes') then d end;
    when 'turnos' then
      if private.puede(y, 'turno', 'reportes') then return d; end if;
      return (select jsonb_object_agg(k, v) from jsonb_each(d) as e(k, v) where k in ('apertura', 'cierre'));
    when 'proveedores', 'compras' then return case when private.puede(y, 'compras') then d end;
    when 'fotos' then return case when private.puede(y, 'reparaciones') then d end;
    when 'equipo' then
      return case when private.puede(y, '*') then d else jsonb_build_object('nombre', d->'nombre', 'rol', d->'rol', 'activo', coalesce(d->'activo', 'true')) end;
    when 'espera' then return case when private.puede(y, 'caja', 'ventas', 'clientes', 'reparaciones') then d end;
    when 'suspendidas' then return case when private.puede(y, 'caja') then d end;
    when 'cotizaciones' then return case when private.puede(y, 'caja', 'ventas', 'reparaciones') then d end;
    when 'donantes' then
      if not private.puede(y, 'reparaciones', 'editar') then return null; end if;
      return case when d ? 'costo' and not private.puede(y, 'costos', 'compras') then d || '{"costo":null}' else d end;
    when 'fijos' then return case when private.puede(y, 'turno', 'reportes') then d end;
    when 'precios' then return case when private.puede(y, 'compras') then d end;
    when 'plantillas' then return case when private.puede(y, 'reparaciones') then d end;
    when 'config', 'combos', 'compat', 'notas', 'movimientos' then return d;
    else return null;
  end case;
end $$;

create or replace function private.permitido(y jsonb, t text, nuevo boolean, claves text[], actual jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if y->>'rol' = 'dueño' then return true; end if;
  if 'comisionPagada' = any (claves) and not private.puede(y, 'comisiones') then return false; end if;
  case t
    when 'articulos' then
      return private.puede(y, 'editar') or (not nuevo and (
        (claves <@ array['cantidad', 'imeis'] and private.puede(y, 'caja', 'ventas', 'reparaciones', 'compras', 'anular'))
        or (claves <@ array['cantidad', 'imeis', 'costo', 'lote'] and private.puede(y, 'compras'))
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
    when 'espera' then return private.puede(y, 'caja', 'ventas', 'clientes', 'reparaciones');
    when 'suspendidas' then return private.puede(y, 'caja');
    when 'cotizaciones' then return private.puede(y, 'caja', 'ventas', 'reparaciones');
    when 'donantes' then return private.puede(y, 'reparaciones', 'editar');
    when 'fijos' then return private.puede(y, 'turno');
    when 'precios' then return private.puede(y, 'compras');
    when 'plantillas' then return private.puede(y, 'reparaciones');
    when 'config' then return claves <@ array['categorias'] and private.puede(y, 'editar');
    else return false; -- equipo: solo el dueño
  end case;
end $$;

create or replace function private.aplicar(y jsonb, op jsonb) returns void language plpgsql set search_path = '' as $$
declare
  t text := op->>'t'; i text := op->>'id'; r private.registros; nuevo boolean; p jsonb; claves text[]; d jsonb;
begin
  if t is null or i is null or length(i) > 100 or jsonb_typeof(coalesce(op->'p', '{}')) <> 'object' then raise exception 'Cambio con formato incorrecto'; end if;
  if t <> all (private.tablas()) then raise exception 'Tabla desconocida'; end if;
  select * into r from private.registros where tabla = t and id = i;

  if coalesce((op->>'b')::boolean, false) then
    if not (y->>'rol' = 'dueño' or t in ('compat', 'notas') or (t in ('articulos', 'combos') and private.puede(y, 'editar'))
      or (t = 'clientes' and private.puede(y, 'clientes')) or (t = 'proveedores' and private.puede(y, 'compras'))
      or (t in ('espera', 'suspendidas', 'cotizaciones', 'donantes', 'fijos', 'precios', 'plantillas') and private.permitido(y, t, false, '{}', null))) or t = 'config' then
      raise exception 'No tienes permiso para eliminar en %', t;
    end if;
    if t = 'equipo' then -- al eliminar a una persona se borra tambien su cuenta: pierde el acceso y su correo queda libre
      if i = y->>'persona' then raise exception 'No puedes eliminarte a ti mismo'; end if; -- asi siempre queda un dueño
      delete from private.codigos where persona_id = i;
      delete from auth.users where id in (select user_id from private.miembros where persona_id = i);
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

create or replace function private.importar(p_filas jsonb, p_inicio boolean, p_fin boolean, p_equipo text) returns jsonb language plpgsql security definer set search_path = '' as $$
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
    if coalesce(f->>'t', '') <> all (private.tablas()) or length(f->>'id') not between 1 and 100 or jsonb_typeof(f->'d') <> 'object' then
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

-- ===== Catalogo para clientes: lo unico que se puede ver sin cuenta =====
-- Solo responde si el dueño lo activo en Ajustes, y solo con lo que ve un cliente: nunca costos, cantidades, codigos ni IMEI.
create function private.catalogo_config() returns jsonb language sql stable security definer set search_path = '' as $$
  select datos from private.registros where tabla = 'config' and id = 'config' and not borrado and datos->'catalogo'->>'activo' = 'true'
$$;
create function private.en_catalogo(d jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(d->>'inventario', 'telefonos') = 'telefonos' and coalesce(d->>'oculto', 'false') <> 'true'
    and case when jsonb_typeof(d->'cantidad') = 'number' then (d->>'cantidad')::numeric > 0 else false end
$$;
revoke execute on function private.catalogo_config(), private.en_catalogo(jsonb) from public, anon, authenticated;

create function public.catalogo() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c jsonb := private.catalogo_config(); precios boolean;
begin
  if c is null then return '{"activo":false}'; end if;
  precios := coalesce(c->'catalogo'->>'precios', 'true') = 'true';
  return jsonb_build_object('activo', true, 'precios', precios, 'mensaje', c->'catalogo'->'mensaje', 'prefijo', c->'prefijo',
    'negocio', jsonb_build_object('nombre', c->'negocio'->'nombre', 'lema', c->'negocio'->'lema', 'telefono', c->'negocio'->'telefono', 'direccion', c->'negocio'->'direccion', 'logo', c->'negocio'->'logo'),
    'articulos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', datos->'nombre', 'variante', datos->'variante', 'categoria', datos->'categoria', 'modelos', datos->'modelos',
        'condicion', datos->'condicion', 'precio', case when precios then datos->'precio' end, 'foto', coalesce(datos->>'imagen', '') <> '') order by lower(datos->>'nombre')), '[]')
      from private.registros where tabla = 'articulos' and not borrado and private.en_catalogo(datos)),
    -- grupos ya probados de cover y protector, para encontrar lo que sirve de otro modelo
    'compat', (select coalesce(jsonb_agg(jsonb_build_object('tipo', datos->'tipo', 'modelos', datos->'modelos')), '[]')
      from private.registros where tabla = 'compat' and not borrado and datos->>'verificado' = 'true' and coalesce(datos->>'descartado', 'false') <> 'true' and datos->>'tipo' in ('Cover', 'Protector')));
end $$;
create function public.catalogo_fotos(p_ids text[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.catalogo_config() is null or coalesce(array_length(p_ids, 1), 0) > 12 then return '{}'; end if;
  return (select coalesce(jsonb_object_agg(id, datos->'imagen'), '{}') from private.registros where tabla = 'articulos' and id = any (p_ids) and not borrado and private.en_catalogo(datos));
end $$;
revoke execute on function public.catalogo(), public.catalogo_fotos(text[]) from public;
grant execute on function public.catalogo(), public.catalogo_fotos(text[]) to anon, authenticated;
