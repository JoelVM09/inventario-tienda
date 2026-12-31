// ===== 11. RESPALDOS, EQUIPO (usuarios y PIN) y AJUSTES =====

// ----- Respaldos -----
const CLAVE_RESPALDO = "vm_ultimo_respaldo";
const diasSinRespaldo = () => { const g = Number(localStorage.getItem(CLAVE_RESPALDO)); return g ? Math.floor((Date.now() - g) / DIA) : null; };
const anotarRespaldo = () => localStorage.setItem(CLAVE_RESPALDO, String(Date.now()));

// Todo lo que hay en la app. No incluye las claves de los telefonos ni los PIN del equipo.
async function construirRespaldo(conFotos) {
  const tablas = Object.fromEntries(TABLAS.map((t) => [t, db[t]]));
  tablas.ordenes = db.ordenes.map(({ clave, ...o }) => o);
  tablas.equipo = db.equipo.map(({ pin, sal, recuperacion, ...e }) => e);
  if (conFotos) tablas.fotos = await leer("fotos");
  return { app: "inventario", version: 3, fecha: ahoraISO(), config: cfg, ...tablas };
}
async function exportarRespaldo(prefijo = "respaldo-vm-movil-") {
  descargarArchivo(JSON.stringify(await construirRespaldo(cfg.respaldo.fotos)), prefijo + fechaLocal() + ".json", "application/json");
  anotarRespaldo();
}

// Copia interna: protege de errores (borrar o restaurar mal), pero no de perder el telefono
async function guardarCopia(motivo) {
  const datos = await construirRespaldo(false);
  const copia = { id: "copia-" + Date.now(), fecha: datos.fecha, motivo, articulos: db.articulos.length, ventas: db.ventas.length, ordenes: db.ordenes.length, datos };
  const bd = await abrirBD();
  const ids = await new Promise((ok, mal) => { const p = bd.transaction("copias").objectStore("copias").getAllKeys(); p.onsuccess = () => ok(p.result.sort()); p.onerror = () => mal(p.error); });
  const sobran = ids.slice(0, Math.max(0, ids.length + 1 - cfg.respaldo.internas));
  await transaccion(["copias"], (almacen) => { almacen("copias").put(copia); sobran.forEach((id) => almacen("copias").delete(id)); });
}

// Carpeta elegida por el usuario (puede ser la de Google Drive de la computadora)
const hayCarpetas = "showDirectoryPicker" in window;
async function escribirEnCarpeta(pedirPermiso) {
  const c = await leer("meta", "carpeta");
  if (!c) return "sin";
  const opciones = { mode: "readwrite" };
  let permiso = await c.carpeta.queryPermission(opciones);
  if (permiso !== "granted" && pedirPermiso) permiso = await c.carpeta.requestPermission(opciones);
  if (permiso !== "granted") return "permiso";
  const archivo = await c.carpeta.getFileHandle("respaldo-vm-movil-" + fechaLocal() + ".json", { create: true });
  const salida = await archivo.createWritable();
  await salida.write(JSON.stringify(await construirRespaldo(cfg.respaldo.fotos)));
  await salida.close();
  anotarRespaldo();
  return "listo";
}

let estadoCarpeta = "sin"; // "sin", "permiso", "listo" o "error"
let ultimoRespaldado = 0;
let respaldando = false;
async function respaldoAutomatico(forzar = false) {
  const cada = cfg.respaldo.cada;
  if (sesion && usuario?.rol !== "dueño") return; // los demas no ven todo: su copia saldria incompleta
  if (respaldando || (cada === "nunca" && !forzar)) return;
  respaldando = true;
  try {
    const ultima = Number(localStorage.getItem("vm_ultima_copia")) || 0;
    const toca = forzar || (cada === "diario" && fechaLocal(new Date(ultima)) !== fechaLocal()) || (cada === "semanal" && Date.now() - ultima >= 7 * DIA);
    if (toca && (db.articulos.length || db.ventas.length || db.ordenes.length)) {
      await guardarCopia("Automatica");
      localStorage.setItem("vm_ultima_copia", String(Date.now()));
    }
    // La carpeta se actualiza cuando toca, y tambien si hubo cambios despues del ultimo respaldo de hoy
    const antes = estadoCarpeta;
    const pendiente = ultimoCambio > ultimoRespaldado;
    const momento = Date.now();
    if (toca || (cada === "diario" && pendiente) || estadoCarpeta === "sin") {
      const c = await leer("meta", "carpeta");
      estadoCarpeta = !c ? "sin" : toca || pendiente ? await escribirEnCarpeta(false) : (await c.carpeta.queryPermission({ mode: "readwrite" })) === "granted" ? "listo" : "permiso";
      if (estadoCarpeta === "listo") ultimoRespaldado = momento;
    }
    if (antes !== estadoCarpeta) refrescar();
  } catch (error) {
    console.warn("Respaldo automatico:", error);
    if (estadoCarpeta !== "sin") estadoCarpeta = "error";
  } finally { respaldando = false; }
}

// ----- Revisar un archivo antes de aceptarlo -----
const esTexto = (x) => x === undefined || typeof x === "string";
const esNumero = (x) => x === undefined || (typeof x === "number" && Number.isFinite(x));
const esPositivo = (x) => x === undefined || (esNumero(x) && x >= 0);
const esFecha = (x) => x === undefined || x === "" || (typeof x === "string" && !Number.isNaN(Date.parse(x)));
const esImagen = (x) => x === undefined || x === "" || (typeof x === "string" && x.startsWith("data:image/"));
const esLista = (x, fn = () => true) => x === undefined || (Array.isArray(x) && x.every((y) => y !== null && y !== undefined && fn(y)));
const obligatorio = (x, fn) => x !== undefined && fn(x);
const esTrabajo = (t) => obligatorio(t.precio, esPositivo) && esTexto(t.servicio) && esTexto(t.falla) && esPositivo(t.garantiaDias);
const REVISAR = {
  articulos: (a) => obligatorio(a.nombre, esTexto) && Number.isInteger(a.cantidad) && obligatorio(a.precio, esPositivo) && esPositivo(a.costo) && (a.minimo === undefined || (Number.isInteger(a.minimo) && a.minimo >= 0)) &&
    esImagen(a.imagen) && [a.categoria, a.sku, a.ubicacion, a.comentario, a.modelos, a.familia, a.variante, a.condicion, a.origen].every(esTexto) && esPositivo(a.garantiaDias) && esLista(a.imeis, (i) => typeof i.imei === "string" && esTexto(i.color) && esTexto(i.gb)) && (a.inventario === undefined || a.inventario in INVENTARIOS),
  ventas: (v) => obligatorio(v.fecha, esFecha) && v.fecha !== "" && obligatorio(v.total, esPositivo) && [v.cliente, v.vendedor, v.metodo, v.clienteId].every(esTexto) && (v.numero === undefined || (Number.isInteger(v.numero) && v.numero > 0)) && esPositivo(v.comisionPct) &&
    [v.fechaPagado, v.fechaAnulacion, v.comisionPagada].every(esFecha) && esLista(v.abonos, (p) => obligatorio(p.monto, esNumero) && esFecha(p.fecha)) && esLista(v.ajustes, (p) => obligatorio(p.monto, esNumero) && esFecha(p.fecha)) && esLista(v.devoluciones, (d) => obligatorio(d.monto, esPositivo) && obligatorio(d.reembolso, esPositivo)) &&
    Array.isArray(v.items) && esLista(v.items, (i) => obligatorio(i.nombre, esTexto) && Number.isInteger(i.cantidad) && i.cantidad > 0 && obligatorio(i.precio, esPositivo) && [i.costo, i.precioLista, i.rebaja, i.devueltas, i.alStock, i.cambios, i.garantiaDias, i.comisionPct].every(esPositivo) && esTexto(i.tecnico) && esTexto(i.area) && esTexto(i.forro) && esTexto(i.detalle) && esFecha(i.comisionPagada) && esLista(i.imeis) && esLista(i.telefonos, (x) => typeof x.imei === "string" && esTexto(x.color) && esTexto(x.gb))),
  ordenes: (o) => obligatorio(o.fecha, esFecha) && Number.isInteger(o.folio) && obligatorio(o.precio, esNumero) && [o.cliente, o.telefono, o.marca, o.modelo, o.imei, o.falla, o.tecnico, o.servicio].every(esTexto) && [o.fechaEntrega, o.fechaListo, o.fechaPrometida, o.fechaPagado].every(esFecha) &&
    esImagen(o.firma) && esImagen(o.firmaEntrega) && Array.isArray(o.pagos) && esLista(o.pagos, (p) => obligatorio(p.monto, esNumero) && esFecha(p.fecha)) && Array.isArray(o.piezas) && esLista(o.piezas, (p) => obligatorio(p.costo, esPositivo) && obligatorio(p.cantidad, esPositivo)) && Array.isArray(o.historial) && esLista(o.historial) && esLista(o.accesorios) && esLista(o.fotos) &&
    esLista(o.trabajos, esTrabajo) && esLista(o.externos, (x) => x.estado in ESTADOS_EXTERNO && obligatorio(x.costo, esPositivo) && obligatorio(x.salida, esFecha)) && (o.diagnostico === undefined || (Array.isArray(o.diagnostico?.pasos) && Array.isArray(o.diagnostico.piezas))) && esPositivo(o.deposito),
  clientes: (c) => obligatorio(c.nombre, esTexto) && [c.telefono, c.etiquetas, c.notas, c.correo, c.direccion].every(esTexto) && esLista(c.interacciones) && esLista(c.puntosAjustes, (x) => obligatorio(x.puntos, esNumero)),
  dinero: (d) => obligatorio(d.monto, esNumero) && obligatorio(d.fecha, esFecha) && obligatorio(d.tipo, esTexto) && esNumero(d.ganado) && esNumero(d.pagado) && esTexto(d.persona),
  turnos: (t) => obligatorio(t.apertura, esFecha) && obligatorio(t.fondo, esNumero),
  movimientos: (m) => obligatorio(m.nombre, esTexto) && obligatorio(m.cambio, esNumero) && obligatorio(m.fecha, esFecha),
  proveedores: (p) => obligatorio(p.nombre, esTexto) && esTexto(p.telefono),
  compras: (c) => Number.isInteger(c.numero) && c.estado in ESTADOS_COMPRA && Array.isArray(c.items) && esLista(c.items, (i) => obligatorio(i.costo, esPositivo) && obligatorio(i.cantidad, esPositivo)),
  combos: (c) => obligatorio(c.nombre, esTexto) && obligatorio(c.precio, esPositivo) && Array.isArray(c.items) && (c.general ? obligatorio(c.general.forro, esPositivo) && c.general.protector in PROTECTORES_COMBO : c.items.length > 0) && esLista(c.items, (i) => obligatorio(i.cantidad, esPositivo) && i.cantidad > 0),
  compat: (c) => obligatorio(c.tipo, esTexto) && Array.isArray(c.modelos) && c.modelos.length > 0 && c.modelos.every((m) => typeof m === "string") && esLista(c.articulos, esTexto),
  espera: (e) => obligatorio(e.cliente, esTexto) && obligatorio(e.que, esTexto) && e.estado in ESTADOS_ESPERA && [e.telefono, e.modelo, e.tipo, e.articuloId].every(esTexto) && obligatorio(e.fecha, esFecha) && esFecha(e.conseguido) && esLista(e.fotos, esImagen),
  suspendidas: (s) => Array.isArray(s.carrito?.lineas) && esLista(s.carrito.lineas, (l) => typeof l.id === "string" && obligatorio(l.cantidad, esPositivo)) && obligatorio(s.fecha, esFecha) && obligatorio(s.total, esNumero) && esTexto(s.nota),
  cotizaciones: (c) => Number.isInteger(c.numero) && obligatorio(c.fecha, esFecha) && obligatorio(c.vence, esFecha) && obligatorio(c.cliente, esTexto) && ["pendiente", "aceptada", "rechazada"].includes(c.estado) &&
    (c.tipo === "pantalla" ? obligatorio(c.modelo, esTexto) && esPositivo(c.dias) && Array.isArray(c.opciones) && esLista(c.opciones, (o) => esTexto(o.calidad) && obligatorio(o.sin, esPositivo) && obligatorio(o.con, esPositivo)) : c.tipo === "reparacion" ? Array.isArray(c.trabajos) && c.trabajos.length > 0 && esLista(c.trabajos, esTrabajo) : Array.isArray(c.lineas) && esLista(c.lineas, (l) => typeof l.id === "string" && obligatorio(l.nombre, esTexto) && obligatorio(l.cantidad, esPositivo) && obligatorio(l.precio, esPositivo))),
  donantes: (d) => obligatorio(d.nombre, esTexto) && obligatorio(d.fecha, esFecha) && esPositivo(d.costo) && Array.isArray(d.partes) && esLista(d.partes, (p) => typeof p.id === "string" && obligatorio(p.nombre, esTexto) && p.estado in ESTADOS_PARTE && esPositivo(p.devolvio) && esFecha(p.fecha)) &&
    esImagen(d.imagen) && [d.modelos, d.categoria, d.proveedor, d.lugar, d.nota, d.articuloId].every(esTexto),
  fijos: (f) => obligatorio(f.nombre, esTexto) && obligatorio(f.monto, esPositivo) && CADA_FIJO.some((c) => c[0] === f.cada) && /^\d{4}-\d{2}-\d{2}$/.test(f.proximo) && Number.isInteger(f.dia) && esTexto(f.metodo),
  precios: (p) => obligatorio(p.nombre, esTexto) && obligatorio(p.costo, esPositivo) && obligatorio(p.fecha, esFecha) && [p.proveedor, p.proveedorId, p.articuloId, p.nota].every(esTexto),
  plantillas: (p) => obligatorio(p.falla, esTexto) && esTexto(p.marca) && Array.isArray(p.pasos) && Array.isArray(p.piezas) && [...p.pasos, ...p.piezas].every((x) => typeof x === "string"),
  forros: (f) => Number.isInteger(f.numero) && Number.isInteger(f.cantidad) && obligatorio(f.modelos, esTexto) && obligatorio(f.precio, esPositivo) && [f.articulo, f.nota, f.serie].every(esTexto) && [f.creado, f.agotado].every(esFecha),
  notas: (n) => obligatorio(n.titulo, esTexto) && obligatorio(n.html, esTexto) && obligatorio(n.editada, esFecha),
  equipo: (e) => obligatorio(e.nombre, esTexto) && ["dueño", "vendedor", "tecnico"].includes(e.rol),
  fotos: (f) => obligatorio(f.data, esImagen),
};

// Devuelve { tablas, config, viejo, texto } o una explicacion del problema
function revisarRespaldo(datos) {
  if (!datos || typeof datos !== "object" || !Array.isArray(datos.articulos)) return { error: "El archivo no es un respaldo de esta app." };
  const viejo = !(datos.version >= 3);
  let tablas = {};
  for (const t of [...TABLAS, "fotos"]) {
    if (datos[t] === undefined) continue;
    if (viejo && t !== "articulos" && t !== "ventas") continue;
    const malo = !Array.isArray(datos[t]) ? 0 : datos[t].findIndex((r) => !r || typeof r !== "object" || typeof r.id !== "string" || !REVISAR[t](r));
    if (!Array.isArray(datos[t]) || malo >= 0) return { error: "El respaldo tiene un dato dañado en " + t + " (numero " + (malo + 1) + "). No se cambio nada." };
    tablas[t] = datos[t];
  }
  if (viejo) { // respaldos de la version anterior: uno por pestaña
    const inventario = datos.inventario === "piezas" ? "piezas" : "telefonos";
    const deTelefonos = (t) => new Set(db[t].filter((x) => x.inventario !== "piezas").map((x) => x.id));
    tablas = adaptarViejos({ articulos: tablas.articulos, ventas: tablas.ventas || [] }, inventario, { articulos: deTelefonos("articulos"), ventas: deTelefonos("ventas") });
    const nombres = (Array.isArray(datos.vendedores) ? datos.vendedores : []).filter((n) => typeof n === "string" && n.trim() && !db.equipo.some((e) => e.nombre === n.trim()));
    tablas.equipo = [...new Set(nombres.map((n) => n.trim()))].map((nombre) => ({ id: nuevoId(), nombre, rol: "vendedor", activo: true }));
  }
  tablas.articulos = tablas.articulos.map(normalizar);
  let config = null;
  if (!viejo && datos.config && typeof datos.config === "object") {
    config = unir(DEFECTOS, datos.config);
    if (!/^#[0-9a-f]{6}$/i.test(config.negocio.color)) config.negocio.color = DEFECTOS.negocio.color;
    if (!esImagen(config.negocio.logo)) config.negocio.logo = "";
    config.bancos = config.bancos.filter((b) => typeof b === "string" && b);
    if (!config.calidad.every((c) => typeof c?.servicio === "string" && Array.isArray(c.pruebas) && c.pruebas.every((p) => typeof p === "string"))) config.calidad = structuredClone(DEFECTOS.calidad);
  }
  const cuenta = (t, uno, varios) => plural((tablas[t] || []).length, uno, varios);
  return { tablas, config, viejo, texto: [cuenta("articulos", "articulo", "articulos"), cuenta("ventas", "venta", "ventas"), !viejo && cuenta("ordenes", "reparacion", "reparaciones"), !viejo && cuenta("clientes", "cliente", "clientes")].filter(Boolean).join(", ") };
}

// Los respaldos no traen claves ni PIN: si el registro ya existe aqui, conserva los suyos
function conservarSecretos(tablas) {
  if (tablas.ordenes) tablas.ordenes = tablas.ordenes.map((o) => (enTaller(o) && buscar("ordenes", o.id)?.clave ? { ...o, clave: buscar("ordenes", o.id).clave } : o));
  if (tablas.equipo) tablas.equipo = tablas.equipo.map((e) => {
    const { pin, sal, recuperacion } = buscar("equipo", e.id) || {};
    return pin ? { ...e, pin, sal, recuperacion } : e;
  });
}

async function importarRespaldo(archivo) {
  let datos;
  try { datos = JSON.parse(await archivo.text()); } catch { return avisar("El archivo no es un respaldo valido."); }
  const r = revisarRespaldo(datos);
  if (r.error) return avisar(r.error);
  const hecho = typeof datos.fecha === "string" && esFecha(datos.fecha) ? ", del " + formatoFecha(datos.fecha) : "";
  const como = await preguntar("Usar respaldo", [h("p", { clase: "texto" }, "Trae " + r.texto + hecho + "."),
    h("p", { clase: "texto" }, "Combinar: agrega lo que falta, y lo que ya existe queda como estaba en el respaldo (incluida su cantidad)."),
    !r.viejo && h("p", { clase: "texto" }, "Reemplazar: borra lo que hay ahora y deja la app igual al respaldo."),
    sesion && h("p", { clase: "nota-aviso" }, icono("alerta"), "Esto cambia los datos de TODOS los equipos conectados a la nube."),
    h("p", { clase: "nota" }, "En los dos casos se guarda antes una copia interna, por si quieres volver atras.")],
  [["Combinar", "", "combinar"], ...(r.viejo ? [] : [["Reemplazar todo", "rojo", "reemplazar"]]), ["Cancelar", "secundario", null]]);
  if (!como) return;
  await aplicarRespaldo(r, como === "reemplazar");
}

async function aplicarRespaldo(r, reemplazar) {
  try {
    await guardarCopia(reemplazar ? "Antes de restaurar" : "Antes de importar");
    conservarSecretos(r.tablas);
    if (reemplazar && sesion) { // en la nube el cambio va por el mismo camino de siempre, y llega a todos los equipos
      const nuevas = { ...r.tablas, equipo: (r.tablas.equipo || []).filter((e) => !db.equipo.some((x) => x.id === e.id || simple(x.nombre) === simple(e.nombre))) };
      const borrar = Object.fromEntries(TABLAS.filter((t) => t !== "equipo").map((t) => { const ids = new Set((nuevas[t] || []).map((x) => x.id)); return [t, db[t].filter((x) => !ids.has(x.id)).map((x) => x.id)]; }));
      await guardar(nuevas, borrar);
      if (r.config) await guardarConfig(r.config);
    } else if (reemplazar) {
      const tablas = [...TABLAS, ...(r.tablas.fotos ? ["fotos"] : []), "meta"];
      await transaccion(tablas, (almacen) => { // todo o nada: si algo falla, lo que habia no se borra
        for (const t of tablas) {
          if (t === "meta") continue;
          almacen(t).clear();
          for (const x of r.tablas[t] || []) almacen(t).put(x);
        }
        if (r.config) almacen("meta").put({ ...r.config, id: "config" });
      });
    } else {
      await guardar(r.tablas);
      const cats = structuredClone(cfg.categorias);
      for (const a of r.tablas.articulos) if (!cats[a.inventario].includes(a.categoria)) cats[a.inventario].push(a.categoria);
      await guardarConfig({ categorias: cats });
    }
  } catch (error) {
    return avisar("No se pudo usar el respaldo. No se hizo ningun cambio.\n" + (error?.message || ""));
  }
  await cargarTodo();
  if (usuario) usuario = buscar("equipo", usuario.id) || null;
  avisarOtrasPestanas();
  await avisar("Listo. Ahora hay " + plural(db.articulos.length, "articulo", "articulos") + ", " + plural(db.ventas.length, "venta", "ventas") + " y " + plural(db.ordenes.length, "reparacion", "reparaciones") + ".");
  arrancarSesion();
}

async function verCopias() {
  const copias = (await leer("copias")).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  const caja = h("div", { clase: "lista" });
  const v = ventana({ titulo: "Copias internas", cuerpo: [h("p", { clase: "nota" }, "Sirven para deshacer un error. No tienen fotos de reparaciones y se pierden si se borran los datos del navegador."), caja] });
  listaPorPartes(caja, copias, (c) => h("div", { clase: "renglon" }, h("span", null, formatoFecha(c.fecha), h("small", null, c.motivo + ". " + c.articulos + " articulos, " + c.ventas + " ventas, " + c.ordenes + " reparaciones")),
    boton("Volver a esta", "secundario", async () => {
      if (!(await confirmar("La app quedara como estaba el " + formatoFecha(c.fecha) + ".\nLo que hay ahora se guarda como otra copia.", "Volver a esa copia", true))) return;
      const r = revisarRespaldo(c.datos);
      if (r.error) return avisar(r.error);
      v.cerrar();
      aplicarRespaldo(r, true);
    })), "Todavia no hay copias.");
}

// ----- PIN del equipo -----
// Los PIN se guardan revueltos (hash), no como texto. Ordenan quien ve que en este aparato;
// no son una caja fuerte: alguien con conocimientos y acceso al aparato podria saltarlos.
async function revolver(texto, sal) {
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(texto), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(sal), iterations: 150000 }, clave, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const ROLES = [["dueño", "Dueño: ve y cambia todo"], ["vendedor", "Vendedor"], ["tecnico", "Tecnico"]];

// Se borra de la lista, pero lo que hizo se conserva con su nombre. En la nube pierde su cuenta y su acceso.
async function eliminarPersona(p, f) {
  if (usuario?.id === p.id) return avisar("No puedes eliminarte a ti mismo.");
  if (!sesion && p.rol === "dueño" && p.pin && p.activo !== false && db.equipo.length > 1 && !db.equipo.some((e) => e.id !== p.id && e.rol === "dueño" && e.pin && e.activo !== false)) return avisar("Es el unico dueño con PIN. Ponle PIN a otro dueño primero.");
  const suyas = db.ordenes.filter((o) => enTaller(o) && o.tecnico === p.nombre).length;
  if (!(await confirmar("Eliminar a " + p.nombre + " del equipo?\nSus ventas, reparaciones y comisiones anteriores se conservan con su nombre." + (sesion ? "\nPierde su cuenta, y la copia de su equipo se borra cuando se conecte." : "") + (suyas ? "\nTiene " + plural(suyas, "equipo asignado", "equipos asignados") + " en el taller: pasaselos a otro tecnico." : ""), "Eliminar", true))) return;
  await guardar({}, { equipo: [p.id] });
  f.cerrar();
  mostrarAviso(p.nombre + " ya no esta en el equipo");
  dibujarMenu(); navegar();
}
function editarPersona(p) {
  const f = formulario({
    titulo: p ? "Editar a " + p.nombre : "Agregar al equipo",
    campos: [
      !p && campo("Nombre", entrada("nombre", "", { required: true, maxlength: 40 })), campo("Rol", lista("rol", ROLES, p?.rol || "vendedor")),
      campo(p?.pin ? "PIN nuevo (vacio: no cambia)" : "PIN para entrar (opcional)", entrada("pin", "", { type: "password", inputmode: "numeric", pattern: "[0-9]{4,8}", title: "De 4 a 8 numeros", maxlength: 8, autocomplete: "new-password" }), "De 4 a 8 numeros. La app empieza a pedir PIN cuando el dueño tiene uno."),
      p?.pin && marca("quitarPin", "Quitar el PIN"), p && marca("activo", "Trabaja aqui actualmente", p.activo !== false),
    ],
    extra: p && usuario?.id !== p.id && boton("Eliminar del equipo", "secundario peligro", () => eliminarPersona(p, f)),
    async alGuardar(d) {
      if (!p && db.equipo.some((e) => simple(e.nombre) === simple(d.nombre))) { await avisar("Ya hay alguien con ese nombre."); return false; }
      const nueva = { ...(p ? buscar("equipo", p.id) : { id: nuevoId(), nombre: d.nombre }), rol: d.rol, activo: p ? d.activo : true };
      if (d.quitarPin) { delete nueva.pin; delete nueva.sal; delete nueva.recuperacion; }
      let codigo = "";
      if (d.pin) {
        if (!window.crypto?.subtle) { await avisar("Este navegador no permite usar PIN aqui. Abre la app desde su direccion https."); return false; }
        nueva.sal = nuevoId() + nuevoId();
        nueva.pin = await revolver(d.pin, nueva.sal);
      }
      if (nueva.rol === "dueño" && nueva.pin && !nueva.recuperacion) {
        codigo = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("");
        nueva.recuperacion = await revolver(codigo, nueva.sal);
      } else if (nueva.rol === "dueño" && d.pin) { // cambio de PIN: la sal cambia, hace falta un codigo nuevo
        codigo = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[b % 31]).join("");
        nueva.recuperacion = await revolver(codigo, nueva.sal);
      }
      // Que nadie quede encerrado: si hay PIN en uso, siempre debe quedar un dueño con PIN
      const quedaDueno = db.equipo.some((e) => e.id !== nueva.id && e.rol === "dueño" && e.pin && e.activo !== false) || (nueva.rol === "dueño" && nueva.pin && nueva.activo);
      if (hayAcceso() && !quedaDueno && !(await confirmar("No quedara ningun dueño con PIN. La app dejara de pedir PIN y cualquiera podra ver todo.", "Quitar proteccion", true))) return false;
      if (codigo) await avisar("Codigo de recuperacion de " + nueva.nombre + ": " + codigo + "\nAnotalo en un papel ahora. Es la unica forma de entrar si olvidas el PIN, y no se vuelve a mostrar.", "Guarda este codigo");
      await guardar({ equipo: [nueva] });
      if (!usuario && hayAcceso() && nueva.rol === "dueño" && nueva.pin) entrar(nueva);
      else if (usuario?.id === nueva.id) usuario = nueva;
      if (nueva.rol !== "dueño" && nueva.pin && !hayAcceso()) await avisar("Guardado. La app todavia no pide PIN, porque el dueño no tiene uno.");
      dibujarMenu(); navegar();
    },
  });
}

function entrar(persona) {
  usuario = persona;
  sessionStorage.setItem("vm_usuario", persona.id);
}
function salir() {
  if (sesion) return salirNube();
  usuario = null;
  sessionStorage.removeItem("vm_usuario");
  arrancarSesion();
}

let fallos = 0;
function pantallaEntrada() {
  const personas = db.equipo.filter((e) => e.activo !== false && e.pin).sort(porNombre);
  const quien = lista("quien", personas.map((p) => [p.id, p.nombre]), localStorage.getItem("vm_ultimo_usuario") || personas[0].id, { "aria-label": "Quien eres" });
  if (!quien.value) quien.selectedIndex = 0;
  const pin = h("input", { type: "password", inputmode: "numeric", maxlength: 8, autocomplete: "off", placeholder: "PIN", "aria-label": "PIN", required: true });
  const error = h("p", { clase: "malo", role: "alert" });
  const listo = h("button", { type: "submit", clase: "rojo grande" }, "Entrar");
  const form = h("form", null, h("img", { src: cfg.negocio.logo || LOGO, alt: cfg.negocio.nombre }), quien, pin, error, listo,
    boton("Olvide el PIN del dueño", "enlace", async () => {
      const codigo = await pedir("Recuperar acceso", "Codigo de recuperacion", "", { maxlength: 20 });
      if (!codigo) return;
      for (const d of personas.filter((p) => p.rol === "dueño" && p.recuperacion)) {
        if ((await revolver(codigo.toUpperCase().replace(/\s/g, ""), d.sal)) !== d.recuperacion) continue;
        const { pin: a, sal: b, recuperacion: c, ...sinPin } = d;
        await guardar({ equipo: [sinPin] });
        await avisar("Se quito el PIN de " + d.nombre + ". Pon uno nuevo en Ajustes, Equipo.");
        usuario = null;
        return arrancarSesion();
      }
      await new Promise((ok) => setTimeout(ok, 1500));
      avisar("El codigo no es correcto.");
    }));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (listo.disabled) return;
    listo.disabled = true;
    const p = buscar("equipo", quien.value);
    if (fallos >= 4) await new Promise((ok) => setTimeout(ok, Math.min(30000, 2000 * (fallos - 3)))); // frena a quien prueba numeros
    if (p && (await revolver(pin.value, p.sal)) === p.pin) {
      fallos = 0;
      localStorage.setItem("vm_ultimo_usuario", p.id);
      entrar(p);
      arrancarSesion();
    } else { fallos++; error.textContent = "PIN incorrecto"; pin.value = ""; listo.disabled = false; pin.focus(); }
  });
  const pantalla = document.getElementById("entrada");
  pantalla.replaceChildren(form);
  pantalla.hidden = false;
  document.getElementById("app").hidden = true;
  pin.focus();
}

// ----- Ajustes -----
const PERMISOS = [["caja", "Vender en la caja"], ["ventas", "Ver ventas y cobrar fiados"], ["reparaciones", "Reparaciones"], ["clientes", "Clientes"], ["turno", "Abrir y cerrar caja, gastos"], ["editar", "Crear y cambiar articulos"],
  ["costos", "Ver costos y ganancias"], ["anular", "Anular ventas"], ["clave", "Ver la clave de los telefonos"], ["compras", "Compras y proveedores"], ["reportes", "Reportes"], ["comisiones", "Comisiones"]];

function bloqueNube(bloque, cuentas, pintar) {
  if (!sesion) return bloque("Nube", "Conecta la app a la nube para usar los mismos datos en varios equipos. Tus datos de este equipo no se borran.", [boton("Conectar con mi cuenta", "", () => pantallaCuenta({ volver: true }), "nube")]);
  return bloque("Nube", null, [
    h("div", { clase: "datos" }, dato("Cuenta", sesion.correo), dato("Ultima sincronizacion", nube.ultima ? formatoFecha(new Date(nube.ultima).toISOString()) : "Todavia no"), dato("Cambios por subir", String(nube.pendientes), nube.pendientes ? "ambar" : "bueno"),
      dato("Letra de este equipo", serieEquipo() || "Sin letra (principal)")),
    h("p", { clase: "nota" }, "Cada equipo numera sus facturas con su letra, para que no se repitan aunque vendan sin internet."),
    h("div", { clase: "acciones" }, boton("Sincronizar ahora", "", async () => { await tocarNube(); pintar(); }, "nube"), !nube.importado && boton("Subir los datos de este equipo", "secundario", async () => {
      const d = await leerLocal();
      if (!d?.hay || d.subido) return avisar("Este equipo no tiene datos anteriores para subir.");
      ofrecerSubida();
    }))]);
}

// Pagina publica con lo que hay en la tienda. Solo existe con la nube, y viene apagada.
function bloqueCatalogo(bloque) {
  const nombre = "Catalogo para clientes";
  if (!sesion) return bloque(nombre, "Una pagina donde tus clientes ven que hay para su telefono y te mandan el pedido por WhatsApp. Necesita la nube: conecta tu cuenta primero.", []);
  const enlace = new URL("catalogo.html", location.href.split("#")[0]).href;
  const qr = codigoQR(enlace);
  if (qr) qr.classList.add("qr-grande");
  return bloque(nombre, "Una pagina donde tus clientes ven que hay para su telefono y te mandan el pedido por WhatsApp. No necesitan cuenta. Al activarla, cualquiera con el enlace ve el nombre, la foto, los modelos y el precio de lo que tengas en Tienda. Nunca se ven costos, cantidades, IMEI, piezas ni clientes.", [
    marca("activo", "Catalogo abierto al publico", cfg.catalogo.activo), marca("precios", "Mostrar los precios", cfg.catalogo.precios), campo("Mensaje arriba", entrada("mensaje", cfg.catalogo.mensaje, { maxlength: 160, placeholder: "Entregas en toda la ciudad" })),
    !cfg.negocio.telefono && h("p", { clase: "nota-aviso" }, icono("alerta"), "Falta el telefono de la tienda en Negocio y recibos: ahi llegan los pedidos."),
    cfg.catalogo.activo && h("div", { clase: "campo" }, h("span", null, "Enlace para compartir"), h("a", { href: enlace, target: "_blank", rel: "noopener" }, enlace), h("small", null, "Directo a los forros por marca y modelo (salen de Biblioteca de forros): ", h("a", { href: enlace + "?ver=forros", target: "_blank", rel: "noopener" }, enlace + "?ver=forros")), h("div", { clase: "acciones" },
      boton("Copiar enlace", "secundario", async () => { try { await navigator.clipboard.writeText(enlace); mostrarAviso("Copiado"); } catch { mostrarAviso("No se pudo copiar. Escribelo a mano."); } }),
      qr && boton("Imprimir QR", "secundario", () => imprimir(h("div", { clase: "hoja cartel-qr" }, h("h2", null, cfg.negocio.nombre), h("p", null, "Mira lo que tenemos para tu telefono"), qr.cloneNode(true), h("p", null, enlace)), "auto", "12mm"), "imprimir")), qr),
    h("p", { clase: "nota" }, "Los forros salen ordenados por marca y modelo. Las fotos se agregan en Biblioteca de forros, sin crear un articulo por cada diseño."), h("p", { clase: "nota" }, "Para esconder un articulo: Inventario, Editar, No mostrar en el catalogo.")],
  async (d) => {
    if (d.activo && !cfg.negocio.telefono) { await avisar("Primero escribe el telefono de la tienda en Negocio y recibos. Ahi llegan los pedidos."); return null; }
    setTimeout(navegar);
    return { catalogo: { activo: d.activo, precios: d.precios, mensaje: d.mensaje } };
  });
}

const ajustesAbiertos = new Set(); // recuerda que secciones estaban abiertas
VISTAS.ajustes = {
  titulo: "Ajustes", ico: "ajustes", permiso: "ajustes",
  dibujar(cont) {

    // Una seccion plegable con su propio boton Guardar
    const bloque = (titulo, nota, campos, leerDatos) => {
      const guardarBoton = leerDatos && h("button", { type: "submit" }, "Guardar");
      const form = h("form", null, nota && h("p", { clase: "nota" }, nota), campos, guardarBoton);
      form.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        if (!leerDatos) return;
        const cambios = await leerDatos(datosDe(form));
        if (cambios) { await guardarConfig(cambios); mostrarAviso("Ajustes guardados"); dibujarMenu(); }
      });
      const d = h("details", { clase: "ajuste", open: ajustesAbiertos.has(titulo) }, h("summary", null, titulo), form);
      d.addEventListener("toggle", () => { if (d.open) ajustesAbiertos.add(titulo); else ajustesAbiertos.delete(titulo); });
      return d;
    };
    const pintar = async () => {
      const n = cfg.negocio, rc = cfg.recibo;
      let logo = n.logo;
      const verLogo = h("img", { src: logo || LOGO, alt: "Logo", clase: "logo-ajuste" });
      const dias = diasSinRespaldo();
      const carpeta = hayCarpetas ? await leer("meta", "carpeta") : null;
      const persistente = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
      const espacio = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
      const archivo = h("input", { type: "file", accept: ".json,application/json", clase: "solo-lectores" });
      archivo.addEventListener("change", () => { const f = archivo.files[0]; archivo.value = ""; if (f) importarRespaldo(f); });
      const cuentas = sesion && navigator.onLine ? await funcionNube("cuentas", {}).catch(() => null) : null;
      const entero = (x, min = 0) => Math.max(min, Math.round(numero(x)));
      // Vista previa del recibo: cambia mientras escribes, antes de guardar
      const deRecibo = (d) => ({ negocio: { nombre: d.nombre, lema: d.lema, telefono: d.telefono, rnc: d.rnc, direccion: d.direccion, color: d.color, logo },
        recibo: { papel: d.papel, mensaje: d.mensaje, garantiaVenta: d.garantiaVenta, garantiaReparacion: d.garantiaReparacion, cubre: d.cubre, mostrarLogo: d.mostrarLogo, mostrarVendedor: d.mostrarVendedor } });
      const muestra = h("div", { clase: "muestra-recibo" });
      let caraMuestra = "venta";
      const verMuestra = () => {
        const a = deRecibo(datosDe(muestra.closest("form"))), venta = caraMuestra === "venta";
        const hasta = formatoDia(sumarDias(ahoraISO(), 30));
        rellenar(muestra, hojaRecibo(venta ? { titulo: "Factura No. 000123", fecha: ahoraISO(), datos: [["Cliente", "Maria Perez"], a.recibo.mostrarVendedor && ["Vendedor", "Ana"], ["Pago", nombreMetodo("efectivo")]],
          filas: [["1", "Cover iPhone 13, garantia hasta " + hasta, moneda(500), moneda(500)], ["2", "Protector de cristal", moneda(250), moneda(500)]], cuentas: [], total: "Total: " + moneda(1000), notas: [a.recibo.garantiaVenta] }
          : { titulo: "Entrega R-00045", fecha: ahoraISO(), datos: [["Cliente", "Maria Perez"], ["Equipo", "Samsung A54, negro"], ["Falla", "Pantalla rota"], ["Servicio", "Cambio de pantalla"], ["Garantia", "hasta " + hasta]], cuentas: ["Precio: " + moneda(4500), "Pagado: " + moneda(4500)], total: "Saldo: " + moneda(0), notas: [a.recibo.cubre, a.recibo.garantiaReparacion] }, a));
      };

      rellenar(cont,
        bloque("Respaldos y seguridad de los datos", null, [
          h("div", { clase: "datos" }, dato("Ultimo respaldo en archivo", dias === null ? "Nunca" : dias === 0 ? "Hoy" : "Hace " + plural(dias, "dia", "dias"), dias === null || dias >= 7 ? "malo" : "bueno"),
            persistente !== null && dato("Datos protegidos por el navegador", persistente ? "Si" : "No", persistente ? "bueno" : "ambar"), espacio && dato("Espacio usado", (espacio.usage / 1048576).toFixed(1) + " MB")),
          persistente === false && boton("Pedir proteccion de datos", "secundario", async () => { const ok = await navigator.storage.persist(); await avisar(ok ? "Listo: el navegador no borrara estos datos por falta de espacio." : "El navegador no lo permitio por ahora. Suele aceptarlo cuando instalas la app o la usas a menudo."); pintar(); }),
          h("div", { clase: "acciones" }, boton("Descargar respaldo", "", async () => { await exportarRespaldo(); pintar(); }, "nube"), h("label", { clase: "boton secundario" }, archivo, "Usar un respaldo"), boton("Copias internas", "secundario", verCopias)),
          h("p", { clase: "nota" }, "El respaldo tiene los datos y telefonos de tus clientes: guardalo en un lugar privado. No incluye las claves de los equipos ni los PIN." + (sesion ? " Trae las fotos que se han visto en este equipo. Aunque uses la nube, sigue haciendo respaldos." : "")),
          hayCarpetas ? h("div", { clase: "campo" }, h("span", null, "Carpeta para el respaldo automatico"), h("p", { clase: "nota" }, carpeta ? "Se guarda en la carpeta " + carpeta.carpeta.name + "." : "Elige una carpeta y la app guarda ahi un archivo por dia. Si eliges la carpeta de Google Drive de tu computadora, se sube sola a la nube."),
            h("div", { clase: "acciones" }, boton(carpeta ? "Cambiar carpeta" : "Elegir carpeta", "secundario", async () => {
              let c;
              try { c = await window.showDirectoryPicker({ mode: "readwrite" }); } catch { return; }
              await guardar({ meta: [{ id: "carpeta", carpeta: c }] });
              estadoCarpeta = await escribirEnCarpeta(true);
              ultimoRespaldado = Date.now();
              mostrarAviso(estadoCarpeta === "listo" ? "Respaldo guardado en la carpeta" : "No se pudo escribir en la carpeta");
              pintar();
            }), carpeta && boton("Dejar de usarla", "secundario", async () => { await guardar({}, { meta: ["carpeta"] }); estadoCarpeta = "sin"; pintar(); })))
            : h("p", { clase: "nota" }, "Este navegador no permite guardar solo en una carpeta. En la computadora usa Chrome o Edge; en el telefono, descarga el respaldo y subelo a Google Drive."),
          dos(campo("Respaldo automatico", lista("cada", [["diario", "Cada dia"], ["semanal", "Cada semana"], ["cierre", "Al cerrar la caja"], ["nunca", "Nunca"]], cfg.respaldo.cada)), campo("Copias internas que se conservan", entradaEntero("internas", cfg.respaldo.internas, { min: 1, max: 30 }))),
          marca("fotos", "Incluir las fotos de reparaciones en los archivos", cfg.respaldo.fotos)],
        (d) => ({ respaldo: { cada: d.cada, internas: Math.min(30, entero(d.internas, 1)), fotos: d.fotos } })),

        bloque("Negocio y recibos", "Aparece en facturas, recibos y ordenes.", [
          h("div", { clase: "con-boton" }, verLogo, h("div", null, botonesFoto(async (f) => { logo = await reducirImagen(f, 400, 0.85); verLogo.src = logo; verMuestra(); }), boton("Usar el logo original", "enlace", () => { logo = ""; verLogo.src = LOGO; verMuestra(); }))),
          dos(campo("Nombre", entrada("nombre", n.nombre, { required: true })), campo("Lema", entrada("lema", n.lema))), dos(campo("Telefono", entrada("telefono", n.telefono, { type: "tel" })), campo("RNC", entrada("rnc", n.rnc))),
          campo("Direccion", entrada("direccion", n.direccion, { maxlength: 200 })), dos(campo("Color de los recibos", h("input", { type: "color", name: "color", value: n.color })), campo("Papel", lista("papel", [["carta", "Carta o PDF"], ["80", "Ticket de 80 mm"], ["58", "Ticket de 58 mm"]], rc.papel))),
          campo("Mensaje final", entrada("mensaje", rc.mensaje, { maxlength: 200 })), campo("Condiciones de garantia en ventas", area("garantiaVenta", rc.garantiaVenta)), campo("Que cubre la garantia de una reparacion", area("cubre", rc.cubre)), campo("Otras condiciones en reparaciones", area("garantiaReparacion", rc.garantiaReparacion)),
          marca("mostrarLogo", "Mostrar el logo", rc.mostrarLogo), marca("mostrarVendedor", "Mostrar el vendedor", rc.mostrarVendedor),
          h("h3", null, "Asi se ve"), pestanas([["venta", "Factura"], ["reparacion", "Reparacion"]], caraMuestra, (v) => { caraMuestra = v; verMuestra(); }), muestra],
        deRecibo),

        bloqueNube(bloque, cuentas, pintar),

        bloque("Equipo y permisos", sesion ? "Cada persona entra con su correo y su contraseña. Agrega a la persona y dale un codigo de acceso." : hayAcceso() ? null : "La app esta abierta para todos. Agrega al dueño con un PIN para que cada quien entre con el suyo.", [
          h("div", { clase: "lista" }, [...db.equipo].sort(porNombre).map((p) => h("div", { clase: "renglon" }, h("span", null, p.nombre, h("small", null, p.rol + (sesion ? ", " + (cuentas ? cuentas[p.id] || "sin cuenta" : "sin conexion") : p.pin ? ", con PIN" : ", sin PIN") + (p.activo === false ? ", ya no trabaja aqui" : ""))), sesion && p.activo !== false && boton("Codigo", "secundario", () => darCodigo(p, !!cuentas?.[p.id])), boton("Editar", "secundario", () => (sesion ? editarPersonaNube(p) : editarPersona(p)))))),
          boton("+ Agregar persona", "secundario", () => (sesion ? editarPersonaNube() : editarPersona())),
          h("div", { clase: "tabla-permisos" }, h("table", null, h("tr", null, h("th", null, "Puede"), h("th", null, "Vendedor"), h("th", null, "Tecnico")), PERMISOS.map(([id, texto]) => h("tr", null, h("td", null, texto),
            ["vendedor", "tecnico"].map((rol) => h("td", null, h("input", { type: "checkbox", name: rol + "_" + id, checked: cfg.permisos[rol].includes(id), "aria-label": texto + ", " + rol }))))))),
          h("p", { clase: "nota" }, sesion ? "Estos permisos los revisa la nube: quien no puede ver los costos no los recibe en su equipo." : "El PIN ordena quien ve que en este aparato. No reemplaza el bloqueo de pantalla del telefono o la computadora.")],
        (d) => ({ permisos: Object.fromEntries(["vendedor", "tecnico"].map((rol) => [rol, PERMISOS.map((p) => p[0]).filter((p) => d[rol + "_" + p])])) })),

        bloque("Comisiones", "Porcentaje de la ganancia. Se aplica a lo nuevo: las ventas ya hechas conservan el suyo. En reparaciones se fija al asignar el tecnico. Una pieza vendida sin instalar no da comision.", [
          dos(campo("Vendedor, por accesorios (%)", entradaEntero("telefonos", cfg.comision.telefonos, { max: 100, step: "0.01" })), campo("Vendedor, por telefonos (%)", entradaEntero("celulares", cfg.comision.celulares, { max: 100, step: "0.01" }))),
          dos(campo("Tecnico, por instalar o reparar (%)", entradaEntero("instalacion", cfg.comision.instalacion, { max: 100, step: "0.01" })),
            campo("Pagar redondo", lista("multiplo", [...new Set([5, 10, 25, 50, 100, cfg.comision.multiplo])].filter((n) => n > 0).sort((a, b) => a - b).map((n) => [String(n), "De " + n + " en " + n + " pesos"]).concat([["0", "No, pagar exacto"]]), String(cfg.comision.multiplo)), "Lo que sobra queda guardado para el proximo pago."))],
        (d) => { const p = (x) => Math.min(100, Math.max(0, numero(x))); return { comision: { telefonos: p(d.telefonos), celulares: p(d.celulares), instalacion: p(d.instalacion), multiplo: entero(d.multiplo) } }; }),

        bloque("Garantias y taller", "La garantia por defecto se usa cuando el articulo no tiene la suya. Los protectores no llevan. En cada venta y en cada reparacion se puede cambiar, tambien despues.", [
          dos(campo("Accesorios (dias)", entradaEntero("diasAccesorio", cfg.garantias.diasAccesorio), "Los domingos no cuentan."), campo("Reparaciones (dias)", entradaEntero("reparacion", cfg.garantias.reparacion))),
          campo("Celulares y piezas sin instalar (dias)", entradaEntero("accesorios", cfg.garantias.accesorios)),
          campo("Deposito que se sugiere (% del precio)", entradaEntero("deposito", cfg.deposito, { max: 100 })), marca("calidadObligatoria", "No dejar entregar sin el control de calidad", cfg.calidadObligatoria),
          campo("Pruebas de calidad por servicio", area("calidad", cfg.calidad.map((c) => c.servicio + ": " + c.pruebas.join(", ")).join("\n"), { rows: 8, maxlength: 6000 }), "Una linea por servicio. Los que no esten usan la linea Otros.")],
        async (d) => {
          const calidad = d.calidad.split("\n").filter((x) => x.trim()).map((x) => { const n = x.indexOf(":"); return { servicio: x.slice(0, n).trim(), pruebas: separarComas(x.slice(n + 1)) }; });
          if (calidad.some((c) => !c.servicio || !c.pruebas.length)) { await avisar("Escribe cada linea asi: Cambio de bateria: Enciende, Carga"); return null; }
          return { garantias: { diasAccesorio: entero(d.diasAccesorio), accesorios: entero(d.accesorios), reparacion: entero(d.reparacion) }, deposito: Math.min(100, entero(d.deposito)), calidadObligatoria: d.calidadObligatoria, calidad };
        }),

        bloque("Puntos y clientes que recomiendan", "Es opcional. El cliente necesita su ficha en Clientes, y en la caja se escribe su nombre.", [
          marca("activo", "Dar puntos por cada compra o reparacion", cfg.puntos.activo), dos(campo("Un punto por cada (pesos)", entradaEntero("porCada", cfg.puntos.porCada, { min: 1 })), campo("Cada punto vale (pesos)", entradaDinero("valor", cfg.puntos.valor, { min: 0.01 }))),
          campo("Se pueden usar desde (puntos)", entradaEntero("minimo", cfg.puntos.minimo), "Antes de juntar esa cantidad, la caja los enseña pero no deja usarlos."),
          h("p", { clase: "nota" }, "Ejemplo: con 100 y 1, quien compra $1,000 gana 10 puntos, que luego valen $10 de rebaja."),
          marca("referidos", "Premiar a quien recomienda la tienda", cfg.referidos.activo), campo("Puntos por cada cliente recomendado que compre", entradaEntero("premio", cfg.referidos.puntos))],
        async (d) => {
          if (d.referidos && !d.activo) { await avisar("El premio por recomendar se da en puntos: activa tambien los puntos."); return null; }
          return { puntos: { activo: d.activo, porCada: entero(d.porCada, 1), valor: Math.max(0.01, r2(numero(d.valor))), minimo: entero(d.minimo) }, referidos: { activo: d.referidos, puntos: entero(d.premio) } };
        }),

        bloqueCatalogo(bloque),

        bloque("Listas: categorias, gastos, bancos y servicios", "Una por linea. Quitar una categoria no borra sus articulos.", [
          dos(campo("Categorias de Tienda", area("tel", cfg.categorias.telefonos.join("\n"), { rows: 8 })), campo("Categorias de Piezas", area("pie", cfg.categorias.piezas.join("\n"), { rows: 8 }))),
          campo("Categorias de Consumibles", area("con", cfg.categorias.consumibles.join("\n"), { rows: 6 })),
          dos(campo("Tipos de gasto", area("gas", cfg.categoriasGasto.join("\n"), { rows: 7 })), campo("Servicios de reparacion", area("ser", cfg.servicios.join("\n"), { rows: 7 }))),
          campo("Bancos para transferencias", area("ban", cfg.bancos.join("\n"), { rows: 4 }), "Cada uno sale como forma de pago. Puede quedar vacio.")],
        async (d) => {
          const l = [d.tel, d.pie, d.gas, d.ser, d.con].map(separarComas);
          if (l.some((x) => x.length === 0)) { await avisar("Cada lista necesita al menos una opcion."); return null; }
          return { categorias: { telefonos: l[0], piezas: l[1], consumibles: l[4] }, categoriasGasto: l[2], servicios: l[3], bancos: separarComas(d.ban) };
        }),

        bloque("Caja, plazos y clientes", null, [
          marca("exigirCaja", "No dejar vender si la caja no esta abierta", cfg.exigirCaja), marca("avisoAlEntrar", "Avisar de las reparaciones pendientes al entrar", cfg.avisoAlEntrar),
          dos(campo("Recordar equipos sin retirar a los (dias)", entradaEntero("recordar", cfg.retiro.recordar, { min: 1 })), campo("Plazo limite para retirar (dias)", entradaEntero("limite", cfg.retiro.limite, { min: 1 }))),
          dos(campo("Cliente frecuente desde (visitas)", entradaEntero("frecuente", cfg.clientes.frecuente, { min: 1 })), campo("Cliente VIP desde (visitas)", entradaEntero("vip", cfg.clientes.vip, { min: 1 }))), campo("Inactivo despues de (dias sin venir)", entradaEntero("inactivo", cfg.clientes.inactivo, { min: 1 }))],
        (d) => ({ exigirCaja: d.exigirCaja, avisoAlEntrar: d.avisoAlEntrar, retiro: { recordar: entero(d.recordar, 1), limite: entero(d.limite, 1) }, clientes: { frecuente: entero(d.frecuente, 1), vip: entero(d.vip, 1), inactivo: entero(d.inactivo, 1) } })),

        bloque("Mensajes de WhatsApp", "Las palabras entre llaves se cambian solas: {cliente} {equipo} {folio} {saldo} {dias} {estado} {negocio}", [
          campo("Codigo de pais", entrada("prefijo", cfg.prefijo, { maxlength: 4, inputmode: "numeric" })), campo("Equipo listo", area("listo", cfg.plantillas.listo)), campo("Recordatorio de retiro", area("recordatorio", cfg.plantillas.recordatorio)),
          campo("Estado de la reparacion", area("estado", cfg.plantillas.estado)), campo("Cobro de fiado", area("cobro", cfg.plantillas.cobro))],
        (d) => ({ prefijo: d.prefijo.replace(/\D/g, ""), plantillas: { listo: d.listo, recordatorio: d.recordatorio, estado: d.estado, cobro: d.cobro } })),

        bloque("Cotizacion de pantallas", "El mensaje que sale en Cotizaciones, Cotizar pantalla. Lo que va entre llaves se cambia solo: {modelo} {dias} {negocio}. En iPhone, {opciones} pone los precios de cada calidad; en Android, {sin} y {con}.", [
          dos(campo("Calidades de iPhone", entrada("calidades", cfg.pantallas.calidades.join(", "), { required: true }), "Separadas por coma."), campo("Dias de garantia", entradaEntero("dias", cfg.pantallas.dias, { min: 1 }))),
          campo("Mensaje para iPhone", area("iphone", cfg.pantallas.iphone, { rows: 12, maxlength: 3000 })), campo("Mensaje para Android", area("android", cfg.pantallas.android, { rows: 16, maxlength: 3000 }))],
        async (d) => {
          if (!d.iphone.includes("{opciones}") || !d.android.includes("{sin}") || !d.android.includes("{con}")) { await avisar("Al mensaje de iPhone le hace falta {opciones}, y al de Android {sin} y {con}: ahi van los precios."); return null; }
          return { pantallas: { calidades: separarComas(d.calidades), dias: entero(d.dias, 1), iphone: d.iphone, android: d.android } };
        }),

        bloque("Etiquetas", "Mide una etiqueta de tu rollo y escribe aqui su tamaño.", [
          dos(campo("Ancho (mm)", entradaEntero("ancho", cfg.etiqueta.ancho, { min: 20, max: 210 })), campo("Alto (mm)", entradaEntero("alto", cfg.etiqueta.alto, { min: 15, max: 150 }))), campo("Codigo", lista("codigo", [["barras", "Codigo de barras"], ["qr", "Codigo QR"]], cfg.etiqueta.codigo)), marca("nombre", "Mostrar el nombre", cfg.etiqueta.nombre), marca("precio", "Mostrar el precio", cfg.etiqueta.precio)],
        (d) => ({ etiqueta: { ancho: entero(d.ancho, 20), alto: entero(d.alto, 15), codigo: d.codigo, nombre: d.nombre, precio: d.precio } })),
      );
      muestra.closest("form").addEventListener("input", verMuestra);
      verMuestra();
    };
    pintar();
    return () => {}; // no se redibuja sola, para no borrar lo que se esta escribiendo
  },
};
