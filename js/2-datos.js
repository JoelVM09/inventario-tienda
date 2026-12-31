// ===== 2. DATOS: la unica parte que sabe donde y como se guarda la informacion =====

const BD_LOCAL = "vm_movil_bd"; // la de siempre, sin nube
// Si hay una cuenta abierta (ver 12-nube.js), cada cuenta tiene su propia base en este equipo
const sesion = (() => { try { return JSON.parse(localStorage.getItem("vm_sesion")); } catch { return null; } })();
const BD_NOMBRE = sesion ? "vm_nube_" + sesion.uid : BD_LOCAL;
const serieEquipo = () => (sesion && localStorage.getItem("vm_serie")) || ""; // letra de este equipo para numerar
const BD_VERSION = 3; // sube cuando hay tablas nuevas
// Estas tablas se cargan en memoria al abrir la app
const TABLAS = ["articulos", "ventas", "clientes", "ordenes", "dinero", "turnos", "movimientos",
  "proveedores", "compras", "combos", "compat", "notas", "equipo",
  "espera", "suspendidas", "cotizaciones", "donantes", "fijos", "precios", "plantillas", "forros"];
// Estas se leen solo cuando hacen falta, porque pesan mas
const TABLAS_APARTE = ["fotos", "copias", "meta"];

const db = Object.fromEntries(TABLAS.map((t) => [t, []])); // copia en memoria: db.articulos, db.ventas...

let bdPromesa = null;
function abrirBD() {
  if (!bdPromesa) {
    bdPromesa = new Promise((resolver, rechazar) => {
      const p = indexedDB.open(BD_NOMBRE, BD_VERSION);
      p.onupgradeneeded = (ev) => {
        for (const t of [...TABLAS, ...TABLAS_APARTE, ...(sesion ? ["salida"] : [])]) { // "salida": cambios que faltan por subir
          if (!p.result.objectStoreNames.contains(t)) p.result.createObjectStore(t, { keyPath: "id" });
        }
        // Con la version anterior este equipo pudo saltarse registros de las tablas nuevas: se baja todo otra vez
        if (sesion && ev.oldVersion > 0) p.transaction.objectStore("meta").put({ id: "nube", rev: 0, firma: null });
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
  recibo: { papel: "carta", mensaje: "Gracias por su compra", garantiaVenta: "", garantiaReparacion: "", mostrarLogo: true, mostrarVendedor: true,
    cubre: "La garantia cubre solo la pieza cambiada y la mano de obra. No cubre golpes, humedad ni otras fallas." },
  etiqueta: { ancho: 50, alto: 30, precio: true, nombre: true, codigo: "barras" },
  bancos: ["Banreservas", "Popular", "BHD"], // cada uno sale como una forma de pago por transferencia
  garantias: { diasAccesorio: 3, accesorios: 0, reparacion: 30 }, // dias, cuando el articulo no tiene los suyos. "accesorios" quedo para celulares y piezas sin instalar
  deposito: 50, // % que se sugiere pedir antes de comprar o cambiar una pieza
  puntos: { activo: false, porCada: 100, valor: 1, minimo: 100 }, // un punto por cada $100; cada punto vale $1; se usan al juntar 100
  referidos: { activo: false, puntos: 50 },
  catalogo: { activo: false, precios: true, mensaje: "" },
  calidadObligatoria: true,
  calidad: [
    { servicio: "Cambio de pantalla", pruebas: ["Tactil en toda la pantalla", "Brillo y colores", "Camara frontal", "Sensor de proximidad", "Auricular", "Marco bien pegado"] },
    { servicio: "Cambio de bateria", pruebas: ["Enciende y carga", "El porcentaje sube", "No se calienta", "Tapa bien pegada"] },
    { servicio: "Puerto de carga", pruebas: ["Carga con cable", "Conecta a la computadora", "Microfono", "Señal"] },
    { servicio: "Placa", pruebas: ["Enciende", "Carga", "Señal y llamada", "WiFi y Bluetooth", "Camaras", "No se calienta"] },
    { servicio: "Otros", pruebas: ["Enciende", "Pantalla y tactil", "Carga", "Llamada", "Camaras"] },
  ],
  prefijo: "1", // codigo de pais para WhatsApp
  plantillas: {
    listo: "Hola {cliente}, le escribimos de {negocio}. Su {equipo} (orden {folio}) ya esta listo para retirar. Saldo pendiente: {saldo}.",
    recordatorio: "Hola {cliente}, le recordamos que su {equipo} (orden {folio}) esta listo desde hace {dias} dias en {negocio}. Saldo pendiente: {saldo}.",
    estado: "Hola {cliente}, le escribimos de {negocio}. Su {equipo} (orden {folio}) esta en estado: {estado}.",
    cobro: "Hola {cliente}, le escribimos de {negocio}. Tiene un saldo pendiente de {saldo}.",
  },
  // Mensajes para cotizar un cambio de pantalla (ver 20-cotizar-pantalla.js). Van para clientes: por eso llevan acentos y dibujos.
  pantallas: {
    calidades: ["INCELL", "JK", "OLED"], // las de iPhone
    dias: 3,
    iphone: `📱 CAMBIO DE PANTALLA {modelo}
Manejamos diferentes calidades de pantalla, cada una con opción:

• Sin garantía
• Con garantía de {dias} días

{opciones}

🛡️ La garantía cubre únicamente fallas de funcionamiento. No cubre roturas, golpes, humedad ni daños por mal uso.

🔄 Si la pantalla se rompe durante el período de garantía, el próximo cambio tendrá un 50% de descuento.`,
    android: `📱 CAMBIO DE PANTALLA {modelo}

Manejamos dos opciones de precio:

💰 Sin garantía: {sin}
🛡️ Con garantía de {dias} días: {con}

📌 La garantía es válida por {dias} días a partir de la entrega del equipo.

La garantía no cubre:
❌ Roturas o golpes
❌ Pantalla quebrada
❌ Humedad o contacto con líquidos
❌ Daños ocasionados por mal uso

🔄 Si la pantalla se rompe durante el período de garantía, el próximo cambio de pantalla tendrá un precio especial de 50% de descuento.

⚠️ La garantía cubre únicamente fallas relacionadas con la instalación o funcionamiento de la pantalla.`,
  },
  categorias: {
    telefonos: ["Celulares", "Cover", "protectores", "Cargadores", "Cabezas", "Cables", "Audifonos", "Pantallas y repuestos", "Herramientas", "Otros"],
    piezas: ["Pantallas", "Botones", "Flex", "Baterias", "Otros"],
    consumibles: ["Estaño", "Flux", "Puntas de cautin", "Malla de soldar", "Pinzas", "Agujas", "Limpieza", "Otros"],
  },
  categoriasGasto: ["Alquiler", "Luz", "Internet", "Transporte", "Comida", "Sueldos", "Otros"],
  servicios: ["Cambio de pantalla", "Cambio de bateria", "Puerto de carga", "Desbloqueo", "Software", "Placa", "Otros"],
  // porcentaje de la ganancia; se aplica a lo NUEVO. telefonos: lo que vende la Tienda (accesorios); celulares: los telefonos.
  // instalacion: para el tecnico, por pieza instalada en la caja y por reparacion
  // multiplo: los pagos salen redondos (de 10 en 10) y lo que sobra queda guardado para el proximo. 0 = pagar exacto
  comision: { telefonos: 40, celulares: 20, instalacion: 50, multiplo: 10 },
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
const aplicarConfig = (guardada) => {
  cfg = unir(DEFECTOS, guardada);
  const g = guardada?.garantias; // quien ya tenia puesta una garantia de accesorios conserva la suya
  if (g && g.diasAccesorio === undefined && g.accesorios > 0) cfg.garantias.diasAccesorio = g.accesorios;
};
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
// Cada telefono por IMEI puede llevar su color y sus GB: { imei, color, gb }
const detalleTelefono = (x) => [x.color, x.gb].filter(Boolean).join(", ");
const textoTelefono = (x) => x.imei + (detalleTelefono(x) ? " (" + detalleTelefono(x) + ")" : "");
// En lo vendido, "imeis" son los numeros y "telefonos" guarda ademas el color y los GB de los que lo tienen
const telefonoVendido = (i, imei) => i.telefonos?.find((x) => x.imei === imei) || { imei };
const imeisVendidos = (i) => i.imeis.map((x) => textoTelefono(telefonoVendido(i, x))).join(", ");
// "Negro, 128 GB (2); Azul, 64 GB"
function resumenTelefonos(a) {
  const m = new Map();
  for (const x of a.porImei ? a.imeis : []) { const d = detalleTelefono(x); if (d) m.set(d, (m.get(d) || 0) + 1); }
  return [...m].map(([d, n]) => d + (n > 1 ? " (" + n + ")" : "")).join("; ");
}
const nombreCompleto = (a) => a.nombre + (a.variante ? " (" + a.variante + ")" : "");

// Suma o resta existencias y deja constancia en el historial de movimientos.
// cambios: [{ id, cantidad: -2, quitar: [imei], poner: [imei o { imei, color, gb }], costo }]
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
      costo: c.costo ?? base.costo, ...(c.lote && { lote: c.lote }),
      imeis: [...base.imeis.filter((i) => !quitar.has(i.imei)), ...(c.poner || []).map((x) => (typeof x === "string" ? { imei: x } : x))],
    });
    if (n.cantidad < 0 && c.cantidad < 0) throw new Error("No hay stock suficiente de " + nombreCompleto(base) + ".");
    nuevos.set(c.id, n);
    movimientos.push({
      id: nuevoId() + movimientos.length, fecha: ahoraISO(), articuloId: c.id, nombre: nombreCompleto(base),
      cambio: n.cantidad - base.cantidad, queda: n.cantidad, motivo: c.motivo || motivo, usuario: usuarioNombre(),
    });
  }
  return { articulos: [...nuevos.values()], movimientos, faltantes };
}

// ----- Dinero: cada entrada o salida queda anotada (con esto se cuadra la caja) -----
// Una transferencia guarda el banco en el mismo metodo: "transf:Popular"
const METODOS_FIJOS = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia", interno: "Sin mover dinero" };
const metodos = () => [["efectivo", "Efectivo"], ["tarjeta", "Tarjeta"], ...cfg.bancos.map((b) => ["transf:" + b, "Transferencia " + b]), ["transferencia", cfg.bancos.length ? "Transferencia, otro banco" : "Transferencia"]];
const nombreMetodo = (m) => METODOS_FIJOS[m] || (m?.startsWith("transf:") ? "Transferencia " + m.slice(7) : m || "Efectivo");
// Los que no van a la gaveta y tuvieron movimiento, aunque ese banco ya no este en la lista
const otrosMetodos = (movs, valor = (d) => d.monto) => [...new Set(["tarjeta", "transferencia", ...movs.map((d) => d.metodo)])].filter((m) => m !== "efectivo" && m !== "interno" && movs.some((d) => d.metodo === m && valor(d) !== 0));
const turnoAbierto = () => db.turnos.find((t) => !t.cierre);
// monto positivo = entra dinero, negativo = sale
function anotarDinero(tipo, monto, metodo, detalle, extra) {
  return {
    id: nuevoId(), fecha: ahoraISO(), tipo, monto: r2(monto), metodo: metodo || "efectivo", detalle,
    turnoId: turnoAbierto()?.id || null, usuario: usuarioNombre(), ...extra,
  };
}

// ----- Bolsillos: el dinero de los accesorios, el de los telefonos y el de las reparaciones -----
const AREAS = { ventas: "Accesorios y ventas", celulares: "Telefonos", reparaciones: "Reparaciones y piezas", general: "General" };
const TEXTO_AREAS = "Accesorios y General cuentan en la caja. Telefonos y Reparaciones van aparte.";
const porAreas = (valor) => Object.fromEntries(Object.keys(AREAS).map((a) => [a, valor(a)]));
const areaInventario = (inventario) => (inventario === "piezas" || inventario === "consumibles" ? "reparaciones" : "ventas");
const areaArticulo = (a) => (areaInventario(a?.inventario) === "ventas" && a && esCelular(a) ? "celulares" : areaInventario(a?.inventario));
// Cada telefono vendido lleva escrita su area. Los que se vendieron antes de separarla no la llevan y siguen en ventas: asi lo viejo no cambia.
const areaItem = (v, i) => (Object.hasOwn(AREAS, i.area || "") ? i.area : areaInventario(i.inventario || v.inventario));
const areaCompra = (c) => c.area || areaArticulo(buscar("articulos", c.items[0]?.id));
// Lo que pesa cada area en unas unidades de una venta: { i, cant }
function pesosItems(v, cuales) { const p = {}; for (const { i, cant } of cuales) { const a = areaItem(v, i); p[a] = r2((p[a] || 0) + i.precio * cant); } return p; }
// Reparte un monto entre areas segun el peso de cada una; la ultima se queda con los centavos que sobren
function repartir(monto, pesos) {
  const r = porAreas(() => 0);
  const con = Object.entries(pesos).filter(([, n]) => n > 0);
  const total = con.reduce((s, [, n]) => s + n, 0);
  if (total === 0) return { ...r, general: monto };
  let resto = monto;
  con.forEach(([area, n], i) => { r[area] = i === con.length - 1 ? r2(resto) : r2((monto * n) / total); resto -= r[area]; });
  return r;
}
// De que bolsillo es un movimiento de dinero. Una factura con cover y telefono se reparte entre los dos.
function areasDinero(d) {
  if (d.partes) return repartir(d.monto, d.partes);
  if (d.area in AREAS) return repartir(d.monto, { [d.area]: 1 });
  const v = d.ref && buscar("ventas", d.ref);
  if (v) return repartir(d.monto, pesosItems(v, v.items.map((i) => ({ i, cant: i.cantidad }))));
  if (d.tipo === "reparacion" || d.tipo === "externo" || (d.ref && buscar("ordenes", d.ref))) return repartir(d.monto, { reparaciones: 1 });
  const c = d.ref && buscar("compras", d.ref);
  if (c) { if (c.area) return repartir(d.monto, { [c.area]: 1 }); const p = {}; for (const i of c.items) { const a = areaInventario(buscar("articulos", i.id)?.inventario); p[a] = (p[a] || 0) + i.costo * i.cantidad; } return repartir(d.monto, p); }
  return repartir(d.monto, {});
}
// Lo que hay en cada bolsillo: el ultimo saldo escrito a mano (tipo "fondo") mas todo lo que se movio despues
const puedeVerFondos = () => puede("turno") || puede("reportes");
function saldoFondos() {
  const inicio = {};
  for (const d of db.dinero) if (d.tipo === "fondo" && (!inicio[d.area] || d.fecha > inicio[d.area].fecha)) inicio[d.area] = d;
  const r = porAreas((a) => inicio[a]?.monto || 0);
  for (const d of db.dinero) {
    if (d.tipo === "fondo") continue;
    const p = areasDinero(d);
    for (const a of Object.keys(r)) if (p[a] && (!inicio[a] || d.fecha > inicio[a].fecha)) r[a] = r2(r[a] + p[a]);
  }
  return r;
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
// Varios equipos de un cliente en una sola orden comparten numero: R-00012, R-00012-2, R-00012-3
const folio = (o) => "R-" + (o.serie || "") + String(o.folio).padStart(5, "0") + (o.sub ? "-" + o.sub : "");
const grupoOrden = (o) => (o.grupo ? db.ordenes.filter((x) => x.grupo === o.grupo).sort((a, b) => (a.sub || 1) - (b.sub || 1)) : [o]);
// Una orden puede llevar varias fallas, cada una con su precio. Las de antes tienen una sola.
const trabajosOrden = (o) => (o.trabajos?.length && sumar(o.trabajos, (t) => t.precio) === r2(o.precio) ? o.trabajos : [{ servicio: o.servicio, falla: o.falla, precio: o.precio, garantiaDias: o.garantiaDias }]);
const equipoTexto = (o) => [o.marca, o.modelo].filter(Boolean).join(" ") || "equipo";
const pagadoOrden = (o) => sumar(o.pagos || [], (p) => p.monto);
const saldoOrden = (o) => (o.estado === "cancelado" ? 0 : Math.max(0, r2(o.precio - pagadoOrden(o))));
const costoExternos = (o) => sumar((o.externos || []).filter((x) => x.estado !== "cancelado"), (x) => x.costo);
const costoPiezas = (o) => r2(sumar(o.piezas || [], (p) => p.costo * p.cantidad) + costoExternos(o)); // incluye lo que cobro otro taller
const faltaDeposito = (o) => (enTaller(o) && !["listo"].includes(o.estado) && o.deposito > 0 ? Math.max(0, r2(Math.min(o.deposito, o.precio) - pagadoOrden(o))) : 0);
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
const esDueno = () => !hayAcceso() || usuario?.rol === "dueño";
// Permisos especiales que no son una pantalla: costos, editar, anular, clave
function puede(permiso) {
  if (Array.isArray(permiso)) return permiso.some(puede);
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
