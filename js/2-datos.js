// ===== 2. DATOS: la unica parte que sabe donde y como se guarda la informacion =====

const BD_LOCAL = "vm_movil_bd"; // la de siempre, sin nube
// Si hay una cuenta abierta (ver 12-nube.js), cada cuenta tiene su propia base en este equipo
const sesion = (() => { try { return JSON.parse(localStorage.getItem("vm_sesion")); } catch { return null; } })();
const BD_NOMBRE = sesion ? "vm_nube_" + sesion.uid : BD_LOCAL;
const serieEquipo = () => (sesion && localStorage.getItem("vm_serie")) || ""; // letra de este equipo para numerar
const BD_VERSION = 1;
// Estas tablas se cargan en memoria al abrir la app
const TABLAS = ["articulos", "ventas", "clientes", "ordenes", "dinero", "turnos", "movimientos",
  "proveedores", "compras", "combos", "compat", "notas", "equipo"];
// Estas se leen solo cuando hacen falta, porque pesan mas
const TABLAS_APARTE = ["fotos", "copias", "meta"];

const db = Object.fromEntries(TABLAS.map((t) => [t, []])); // copia en memoria: db.articulos, db.ventas...

let bdPromesa = null;
function abrirBD() {
  if (!bdPromesa) {
    bdPromesa = new Promise((resolver, rechazar) => {
      const p = indexedDB.open(BD_NOMBRE, BD_VERSION);
      p.onupgradeneeded = () => {
        for (const t of [...TABLAS, ...TABLAS_APARTE, ...(sesion ? ["salida"] : [])]) { // "salida": cambios que faltan por subir
          if (!p.result.objectStoreNames.contains(t)) p.result.createObjectStore(t, { keyPath: "id" });
        }
      };
      p.onsuccess = () => {
        p.result.onversionchange = () => p.result.close(); // deja que otra pestaña actualice la base
        resolver(p.result);
      };
      p.onerror = () => rechazar(p.error);
    });
  }
  return bdPromesa;
}

async function leer(tabla, id) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const almacen = bd.transaction(tabla).objectStore(tabla);
    const p = id === undefined ? almacen.getAll() : almacen.get(id);
    p.onsuccess = () => resolver(p.result);
    p.onerror = () => rechazar(p.error);
  });
}

// Ejecuta varios cambios en UNA sola transaccion: o se guarda todo o no se guarda nada
async function transaccion(tablas, accion) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const tx = bd.transaction(tablas, "readwrite");
    tx.oncomplete = () => resolver();
    tx.onerror = () => rechazar(tx.error);
    tx.onabort = () => rechazar(tx.error || new Error("Operacion cancelada"));
    try {
      accion((t) => tx.objectStore(t));
    } catch (error) {
      tx.abort();
      rechazar(error);
    }
  });
}

// Guarda registros y los actualiza en memoria. Ejemplo: guardar({ articulos: [a], ventas: [v] })
// Regla: pasar siempre una COPIA ({ ...a, precio: 5 }), nunca modificar el original antes de guardar.
async function guardar(cambios, borrar = {}) {
  const tablas = [...new Set([...Object.keys(cambios), ...Object.keys(borrar)])];
  if (tablas.length === 0) return;
  const actualizado = ahoraISO(); // marca la version de cada registro
  const nuevos = Object.fromEntries(Object.entries(cambios).map(([t, regs]) => [t, regs.map((r) => ({ ...r, actualizado }))]));
  const salida = sesion ? prepararLotes(cambios, nuevos, borrar) : [];
  await transaccion(salida.length ? [...tablas, "salida"] : tablas, (almacen) => {
    for (const x of salida) almacen("salida").put(x);
    for (const [t, regs] of Object.entries(nuevos)) for (const r of regs) almacen(t).put(r);
    for (const [t, ids] of Object.entries(borrar)) for (const id of ids) almacen(t).delete(id);
  });
  for (const t of tablas) {
    if (!db[t]) continue;
    const quitar = new Set(borrar[t] || []);
    const cambiados = new Map((nuevos[t] || []).map((r) => [r.id, r]));
    db[t] = db[t].filter((r) => !quitar.has(r.id)).map((r) => {
      const n = cambiados.get(r.id);
      if (n) cambiados.delete(r.id);
      return n || r;
    });
    db[t].push(...cambiados.values());
    indices.delete(t);
  }
  if (tablas.some((t) => db[t] || t === "fotos")) ultimoCambio = Date.now(); // hay algo nuevo que respaldar
  avisarOtrasPestanas();
  if (salida.length) pronto(); // sube enseguida si hay internet
}

let ultimoCambio = 0;

// Busca por id. Usa un indice para no recorrer toda la lista cada vez
const indices = new Map();
function buscar(tabla, id) {
  if (!indices.has(tabla)) indices.set(tabla, new Map(db[tabla].map((r) => [r.id, r])));
  return indices.get(tabla).get(id);
}

async function cargarTodo() {
  const listas = await Promise.all(TABLAS.map((t) => leer(t)));
  TABLAS.forEach((t, i) => {
    if (sesion) { const m = new Map(listas[i].map((r) => [r.id, r.actualizado])); for (const r of db[t]) if (m.get(r.id) !== r.actualizado) recordarVersion(t, r); }
    db[t] = listas[i];
  });
  indices.clear();
  aplicarConfig((await leer("meta", "config")) || {});
  db.articulos = db.articulos.map(normalizar);
}

// Si la app esta abierta en dos pestañas, las dos ven los mismos datos
const canal = "BroadcastChannel" in window ? new BroadcastChannel("vm_movil") : null;
const avisarOtrasPestanas = () => canal && canal.postMessage("cambio");
if (canal) canal.onmessage = esperar(async () => { await cargarTodo(); refrescar(); }, 200);

// ----- Configuracion -----
const DEFECTOS = {
  negocio: { nombre: "VM Movil", lema: "Venta, reparacion y desbloqueo", telefono: "", direccion: "", rnc: "", logo: "", color: "#0f5fae" },
  recibo: { papel: "carta", mensaje: "Gracias por su compra", garantiaVenta: "", garantiaReparacion: "", mostrarLogo: true, mostrarVendedor: true },
  etiqueta: { ancho: 50, alto: 30, precio: true, nombre: true },
  prefijo: "1", // codigo de pais para WhatsApp
  plantillas: {
    listo: "Hola {cliente}, le escribimos de {negocio}. Su {equipo} (orden {folio}) ya esta listo para retirar. Saldo pendiente: {saldo}.",
    recordatorio: "Hola {cliente}, le recordamos que su {equipo} (orden {folio}) esta listo desde hace {dias} dias en {negocio}. Saldo pendiente: {saldo}.",
    estado: "Hola {cliente}, le escribimos de {negocio}. Su {equipo} (orden {folio}) esta en estado: {estado}.",
    cobro: "Hola {cliente}, le escribimos de {negocio}. Tiene un saldo pendiente de {saldo}.",
  },
  categorias: {
    telefonos: ["Celulares", "Cover", "protectores", "Cargadores", "Cabezas", "Cables", "Audifonos", "Pantallas y repuestos", "Herramientas", "Otros"],
    piezas: ["Pantallas", "Botones", "Flex", "Baterias", "Otros"],
    consumibles: ["Estaño", "Flux", "Puntas de cautin", "Malla de soldar", "Pinzas", "Agujas", "Limpieza", "Otros"],
  },
  categoriasGasto: ["Alquiler", "Luz", "Internet", "Transporte", "Comida", "Sueldos", "Otros"],
  servicios: ["Cambio de pantalla", "Cambio de bateria", "Puerto de carga", "Desbloqueo", "Software", "Placa", "Otros"],
  // porcentaje de la ganancia; se aplica a lo NUEVO. instalacion: para el tecnico, por pieza instalada en la caja y por reparacion
  comision: { telefonos: 40, instalacion: 50 },
  exigirCaja: false,
  avisoAlEntrar: true,
  retiro: { recordar: 7, limite: 30 },     // dias para equipos listos que no han retirado
  clientes: { frecuente: 3, vip: 8, inactivo: 120 },
  respaldo: { cada: "diario", internas: 7, fotos: true },
  permisos: {
    vendedor: ["caja", "ventas", "reparaciones", "clientes", "turno"],
    tecnico: ["reparaciones", "clave"],
  },
};
let cfg = structuredClone(DEFECTOS);

// Une lo guardado con los valores por defecto (asi una opcion nueva no falta en instalaciones viejas)
function unir(base, guardado) {
  const r = structuredClone(base);
  for (const [k, v] of Object.entries(guardado || {})) {
    if (v === undefined || v === null || !(k in base)) continue;
    const esObjeto = (o) => o && typeof o === "object" && !Array.isArray(o);
    if (esObjeto(base[k])) { if (esObjeto(v)) r[k] = unir(base[k], v); }
    else if (typeof v === typeof base[k] && Array.isArray(v) === Array.isArray(base[k])) r[k] = v;
  }
  return r;
}
const aplicarConfig = (guardada) => { cfg = unir(DEFECTOS, guardada); };
async function guardarConfig(cambios) {
  const nueva = unir(cfg, cambios);
  await guardar({ meta: [{ ...nueva, id: "config" }] });
  cfg = nueva;
}

// ----- Reglas de los articulos -----
const ETIQUETAS = { disponible: "Disponible", bajo: "Stock bajo", agotado: "Agotado" };
const INVENTARIOS = { telefonos: "Tienda", piezas: "Piezas", consumibles: "Consumibles" };
const seVende = (a) => a.inventario !== "consumibles"; // estaño, pinzas, flux... se gastan en el taller, no pasan por la caja
const nombrePrecio = (inventario) => (inventario === "piezas" ? "Precio con instalacion" : "Precio de venta");
function calcularEstado(cantidad, minimo) {
  if (cantidad <= 0) return "agotado";
  return cantidad <= minimo ? "bajo" : "disponible";
}
// Completa los campos que no existian en versiones anteriores y recalcula el estado
function normalizar(a) {
  const c = {
    inventario: "telefonos", categoria: "", sku: "", minimo: 0, imagen: "", costo: 0, ubicacion: "", comentario: "",
    modelos: "", familia: "", variante: "", condicion: "nuevo", origen: "", porImei: false, imeis: [], garantiaDias: 0, ...a,
  };
  if (!c.categoria) c.categoria = "Otros";
  if (c.porImei) c.cantidad = c.imeis.length; // en los telefonos por IMEI, la cantidad son los IMEI registrados
  c.estado = calcularEstado(c.cantidad, c.minimo);
  return c;
}
const nombreCompleto = (a) => a.nombre + (a.variante ? " (" + a.variante + ")" : "");

// Suma o resta existencias y deja constancia en el historial de movimientos.
// cambios: [{ id, cantidad: -2, quitar: [imei], poner: [imei], costo }]
// No guarda nada: devuelve las copias listas para guardar junto con la venta, compra u orden.
function moverStock(cambios, motivo) {
  const nuevos = new Map();
  const movimientos = [];
  const faltantes = [];
  for (const c of cambios) {
    const base = nuevos.get(c.id) || buscar("articulos", c.id);
    if (!base) { faltantes.push(c.nombre || "Articulo eliminado"); continue; }
    const quitar = new Set(c.quitar || []);
    const n = normalizar({
      ...base,
      cantidad: base.cantidad + c.cantidad,
      costo: c.costo ?? base.costo,
      imeis: [...base.imeis.filter((i) => !quitar.has(i.imei)), ...(c.poner || []).map((imei) => ({ imei }))],
    });
    if (n.cantidad < 0 && c.cantidad < 0) throw new Error("No hay stock suficiente de " + nombreCompleto(base) + ".");
    nuevos.set(c.id, n);
    movimientos.push({
      id: nuevoId() + movimientos.length, fecha: ahoraISO(), articuloId: c.id, nombre: nombreCompleto(base),
      cambio: n.cantidad - base.cantidad, queda: n.cantidad, motivo, usuario: usuarioNombre(),
    });
  }
  return { articulos: [...nuevos.values()], movimientos, faltantes };
}

// ----- Dinero: cada entrada o salida queda anotada (con esto se cuadra la caja) -----
const METODOS = [["efectivo", "Efectivo"], ["tarjeta", "Tarjeta"], ["transferencia", "Transferencia"]];
const nombreMetodo = (m) => (METODOS.find((x) => x[0] === m) || ["", m || "Efectivo"])[1];
const turnoAbierto = () => db.turnos.find((t) => !t.cierre);
// monto positivo = entra dinero, negativo = sale
function anotarDinero(tipo, monto, metodo, detalle, extra) {
  return {
    id: nuevoId(), fecha: ahoraISO(), tipo, monto: r2(monto), metodo: metodo || "efectivo", detalle,
    turnoId: turnoAbierto()?.id || null, usuario: usuarioNombre(), ...extra,
  };
}

// ----- Reglas de las ventas -----
// v.total y los items guardan lo que se vendio; las devoluciones se anotan aparte y se descuentan aqui
const devuelto = (v) => sumar(v.devoluciones || [], (d) => d.monto);
const netoVenta = (v) => r2(v.total - devuelto(v));
const costoItem = (i) => i.costo * (i.cantidad - (i.alStock || 0) + (i.cambios || 0)); // lo dañado y los cambios por garantia si cuestan
// Ganancia de una venta, o null si es de antes de guardar el precio de compra (mejor no inventar un numero)
function gananciaDeVenta(v) {
  if (!v.items.every((i) => typeof i.costo === "number")) return null;
  return sumar(v.items, (i) => i.precio * (i.cantidad - (i.devueltas || 0)) - costoItem(i));
}
function saldoVenta(v) {
  if (!v.fiado || v.anulada) return 0;
  const pagado = sumar(v.abonos || [], (a) => a.monto) - sumar(v.devoluciones || [], (d) => d.reembolso);
  return Math.max(0, r2(netoVenta(v) - pagado));
}
function comisionItem(v, i) {
  const pct = i.comisionPct ?? v.comisionPct;
  if (typeof pct !== "number" || typeof i.costo !== "number") return null;
  const ganancia = r2(i.precio * (i.cantidad - (i.devueltas || 0)) - costoItem(i));
  return { pct, ganancia, comision: Math.round(Math.max(0, ganancia) * pct) / 100 }; // sin ganancia: 0
}
const comisionVenta = (v) => sumar(v.items, (i) => comisionItem(v, i)?.comision);
// La comision de una pieza instalada es del tecnico y se paga aparte de la del vendedor
const itemPagado = (v, i) => (i.tecnico ? i.comisionPagada : v.comisionPagada);
const algunaComisionPagada = (v) => !!v.comisionPagada || v.items.some((i) => i.comisionPagada);
const numeroFactura = (v) => (v.inventario === "piezas" ? "P-" : v.serie ? v.serie + "-" : "") + String(v.numero).padStart(6, "0"); // 7 -> "000007"
// Cada equipo lleva su propia cuenta, con su letra: asi dos equipos sin internet no repiten un numero
const siguiente = (tabla, campoNumero, filtro = () => true) =>
  db[tabla].filter((r) => (r.serie || "") === serieEquipo() && filtro(r)).reduce((mayor, r) => Math.max(mayor, r[campoNumero] || 0), 0) + 1;

// ----- Reglas de las reparaciones -----
const ESTADOS_ORDEN = [
  ["recibido", "Recibido", "azul"], ["diagnostico", "En diagnostico", "morado"], ["pieza", "Esperando pieza", "ambar"],
  ["reparando", "En reparacion", "cian"], ["listo", "Listo", "verde"], ["entregado", "Entregado", "gris"], ["cancelado", "Cancelado", "rojo"],
];
const estadoOrden = (id) => ESTADOS_ORDEN.find((e) => e[0] === id) || ESTADOS_ORDEN[0];
const enTaller = (o) => o.estado !== "entregado" && o.estado !== "cancelado";
const conSerie = () => (serieEquipo() ? { serie: serieEquipo() } : {});
const folio = (o) => "R-" + (o.serie || "") + String(o.folio).padStart(5, "0");
const equipoTexto = (o) => [o.marca, o.modelo].filter(Boolean).join(" ") || "equipo";
const pagadoOrden = (o) => sumar(o.pagos || [], (p) => p.monto);
const saldoOrden = (o) => (o.estado === "cancelado" ? 0 : Math.max(0, r2(o.precio - pagadoOrden(o))));
const costoPiezas = (o) => sumar(o.piezas || [], (p) => p.costo * p.cantidad);
const gananciaOrden = (o) => r2(o.precio - costoPiezas(o));
const comisionOrden = (o) => (o.tecnico ? Math.round(Math.max(0, gananciaOrden(o)) * (o.tecnicoPct || 0)) / 100 : 0);

// Todo lo que deben: ventas fiadas y reparaciones entregadas sin terminar de pagar
function deudas() {
  return [
    ...db.ventas.filter((v) => saldoVenta(v) > 0).map((v) => ({
      tipo: "venta", ref: v, clienteId: v.clienteId, cliente: v.cliente || "Sin nombre", fecha: v.fecha, total: netoVenta(v), saldo: saldoVenta(v),
      texto: v.items.map((i) => i.cantidad + " x " + i.nombre).join(", "),
    })),
    ...db.ordenes.filter((o) => o.estado === "entregado" && saldoOrden(o) > 0).map((o) => ({
      tipo: "orden", ref: o, clienteId: o.clienteId, cliente: o.cliente, fecha: o.fechaEntrega, total: o.precio, saldo: saldoOrden(o),
      texto: "Reparacion " + folio(o) + ": " + equipoTexto(o),
    })),
  ].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
}

// ----- Usuarios y permisos -----
// Sin un dueño con PIN, la app funciona abierta como siempre. Con PIN, cada quien entra con su nombre.
let usuario = null;
const usuarioNombre = () => (usuario ? usuario.nombre : "");
const hayAcceso = () => !!sesion || db.equipo.some((e) => e.rol === "dueño" && e.pin && e.activo !== false);
// Permisos especiales que no son una pantalla: costos, editar, anular, clave
function puede(permiso) {
  if (!hayAcceso()) return true;
  if (!usuario) return false;
  if (usuario.rol === "dueño") return true;
  if (["panel", "inventario", "compat", "notas"].includes(permiso)) return true;
  return (cfg.permisos[usuario.rol] || []).includes(permiso);
}
const vendedores = () => db.equipo.filter((e) => e.activo !== false && e.rol !== "tecnico").map((e) => e.nombre);
const tecnicos = () => db.equipo.filter((e) => e.activo !== false && e.rol !== "vendedor").map((e) => e.nombre);

// ===== Migracion: pasa los datos de la version anterior a la base nueva =====
// Las bases viejas (inventario_bd y piezas_bd) NO se borran: quedan como copia de seguridad.
function leerBaseVieja(nombre) {
  return new Promise((resolver, rechazar) => {
    let noExiste = false;
    const p = indexedDB.open(nombre);
    p.onupgradeneeded = () => { noExiste = true; p.transaction.abort(); }; // no crear una base vacia
    p.onerror = (ev) => {
      ev.preventDefault();
      if (noExiste) resolver({ articulos: [], ventas: [] });
      else rechazar(p.error);
    };
    p.onsuccess = () => {
      const bd = p.result;
      const tablas = ["articulos", "ventas"].filter((t) => bd.objectStoreNames.contains(t));
      const datos = { articulos: [], ventas: [] };
      if (tablas.length === 0) { bd.close(); return resolver(datos); }
      const tx = bd.transaction(tablas);
      for (const t of tablas) tx.objectStore(t).getAll().onsuccess = (ev) => { datos[t] = ev.target.result; };
      tx.oncomplete = () => { bd.close(); resolver(datos); };
      tx.onerror = () => { bd.close(); rechazar(tx.error); };
    };
  });
}

// Marca de que inventario viene cada cosa y cambia los id que choquen entre los dos inventarios
function adaptarViejos(datos, inventario, ocupados) {
  const nuevoDe = (id, usados) => (inventario === "piezas" && usados.has(id) ? "p-" + id : id);
  return {
    articulos: datos.articulos.map((a) => ({ ...a, id: nuevoDe(a.id, ocupados.articulos), inventario })),
    ventas: datos.ventas.map((v) => ({
      ...v, id: nuevoDe(v.id, ocupados.ventas), inventario,
      items: v.items.map((i) => ({ ...i, id: nuevoDe(i.id, ocupados.articulos) })),
    })),
  };
}

function leerLista(clave) {
  try {
    const l = JSON.parse(localStorage.getItem(clave));
    return Array.isArray(l) ? l : [];
  } catch { return []; }
}

async function migrar() {
  if (sesion) return null; // la base de la nube no hereda datos viejos sola
  if (await leer("meta", "migracion")) return null;
  const tel = await leerBaseVieja("inventario_bd");
  const pie = await leerBaseVieja("piezas_bd");
  // La primera version de todas guardaba en localStorage
  const yaEstan = new Set(tel.articulos.map((a) => a.id));
  for (const a of leerLista("inventario_articulos")) if (a && a.id && !yaEstan.has(a.id)) tel.articulos.push({ ...a, imagen: "" });

  const a = adaptarViejos(tel, "telefonos", {});
  const b = adaptarViejos(pie, "piezas", {
    articulos: new Set(tel.articulos.map((x) => x.id)), ventas: new Set(tel.ventas.map((x) => x.id)),
  });
  const articulos = [...a.articulos, ...b.articulos];
  const ventas = [...a.ventas, ...b.ventas];

  // Categorias que usan tus articulos aunque ya no estuvieran en la lista: se recuperan
  const cats = structuredClone(DEFECTOS.categorias);
  const sumarCat = (inv, c) => { if (typeof c === "string" && c && !cats[inv].includes(c)) cats[inv].push(c); };
  leerLista("piezas_categorias").forEach((c) => sumarCat("piezas", c));
  articulos.forEach((x) => sumarCat(x.inventario, x.categoria));

  const nombres = [...new Set(leerLista("inventario_vendedores").filter((n) => typeof n === "string").map((n) => n.trim()).filter(Boolean))];
  const equipo = nombres.map((nombre) => ({ id: nuevoId(), nombre, rol: "vendedor", activo: true }));

  // Se guarda todo junto con la marca "migracion": si algo falla, no queda a medias y se reintenta al abrir
  await guardar({
    articulos, ventas, equipo,
    meta: [
      { ...DEFECTOS, categorias: cats, id: "config" },
      { id: "migracion", fecha: ahoraISO(), articulos: articulos.length, ventas: ventas.length },
    ],
  });
  return { articulos: articulos.length, ventas: ventas.length };
}
