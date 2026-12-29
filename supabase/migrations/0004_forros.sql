-- Biblioteca de forros: una foto por diseño, unida a un articulo general del inventario ("Forro de 200").
-- Es compatible con la version anterior de la app: se aplica antes de publicar la nueva.
-- "tablas", "ver", "permitido", "aplicar" y "catalogo" reemplazan a las de 0003_taller_y_ventas.sql.

create or replace function private.tablas() returns text[] language sql immutable set search_path = '' as $$
  select array['articulos','ventas','clientes','ordenes','dinero','turnos','movimientos','proveedores','compras','combos','compat','notas','equipo','fotos','config',
    'espera','suspendidas','cotizaciones','donantes','fijos','precios','plantillas','forros']
$$;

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
    when 'config', 'combos', 'compat', 'notas', 'movimientos', 'forros' then return d;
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
    -- quien vende solo puede bajar o devolver la cantidad de esa foto
    when 'forros' then return private.puede(y, 'editar') or (not nuevo and claves <@ array['cantidad', 'agotado'] and private.puede(y, 'caja', 'ventas', 'anular'));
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
    if not (y->>'rol' = 'dueño' or t in ('compat', 'notas') or (t in ('articulos', 'combos', 'forros') and private.puede(y, 'editar'))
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

create or replace function public.catalogo() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c jsonb := private.catalogo_config(); precios boolean;
begin
  if c is null then return '{"activo":false}'; end if;
  precios := coalesce(c->'catalogo'->>'precios', 'true') = 'true';
  return jsonb_build_object('activo', true, 'precios', precios, 'mensaje', c->'catalogo'->'mensaje', 'prefijo', c->'prefijo',
    'negocio', jsonb_build_object('nombre', c->'negocio'->'nombre', 'lema', c->'negocio'->'lema', 'telefono', c->'negocio'->'telefono', 'direccion', c->'negocio'->'direccion', 'logo', c->'negocio'->'logo'),
    'articulos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', datos->'nombre', 'variante', datos->'variante', 'categoria', datos->'categoria', 'modelos', datos->'modelos',
        'condicion', datos->'condicion', 'precio', case when precios then datos->'precio' end, 'foto', coalesce(datos->>'imagen', '') <> '') order by lower(datos->>'nombre')), '[]')
      from private.registros where tabla = 'articulos' and not borrado and private.en_catalogo(datos)),
    -- la biblioteca de forros: una foto por diseño. El precio es el de su articulo del inventario ("Forro de 200")
    'forros', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'codigo', coalesce(f.datos->>'serie', '') || coalesce(f.datos->>'numero', ''), 'modelos', f.datos->'modelos', 'nota', f.datos->'nota',
        'precio', case when precios then coalesce(a.datos->'precio', f.datos->'precio') end) order by (f.datos->>'creado') desc), '[]')
      from private.registros f left join private.registros a on a.tabla = 'articulos' and a.id = f.datos->>'articulo' and not a.borrado
      where f.tabla = 'forros' and not f.borrado and case when jsonb_typeof(f.datos->'cantidad') = 'number' then (f.datos->>'cantidad')::numeric > 0 else false end),
    -- grupos ya probados de cover y protector, para encontrar lo que sirve de otro modelo
    'compat', (select coalesce(jsonb_agg(jsonb_build_object('tipo', datos->'tipo', 'modelos', datos->'modelos')), '[]')
      from private.registros where tabla = 'compat' and not borrado and datos->>'verificado' = 'true' and coalesce(datos->>'descartado', 'false') <> 'true' and datos->>'tipo' in ('Cover', 'Protector')));
end $$;
