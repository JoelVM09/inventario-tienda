// ===== 13. APP: panel de inicio, menu, cambio de pantallas y arranque =====

// ----- Lo que necesita atencion. Cada aviso se puede tocar y lleva a donde se resuelve -----
function avisosPendientes() {
  const lista = [];
  const poner = (n, texto, color, ir) => { if (n > 0) lista.push({ n, texto, color, ir }); };
  const aOrdenes = (ver) => () => { Object.assign(filtroOrdenes, { ver, texto: "" }); location.hash = "#/reparaciones"; };
  if (puede("reparaciones")) {
    const o = db.ordenes;
    const n = (fn) => o.filter(fn).length;
    const urgentes = n((x) => enTaller(x) && x.estado !== "listo" && x.urgente);
    poner(urgentes, plural(urgentes, "reparacion urgente", "reparaciones urgentes"), "rojo", aOrdenes("urgentes"));
    const vuelven = o.filter((x) => enTaller(x) && x.estado !== "listo" && reincidencia(x)?.misma);
    poner(vuelven.length, vuelven.length === 1 ? equipoTexto(vuelven[0]) + " de " + vuelven[0].cliente + " volvio por la misma falla" : vuelven.length + " equipos volvieron por la misma falla", "rojo", () => { if (vuelven.length === 1) location.hash = "#/reparaciones/" + vuelven[0].id; else aOrdenes("taller")(); });
    for (const d of PLAZOS_ABANDONO) { const x = n((y) => abandono(y) === d); poner(x, plural(x, "equipo abandonado", "equipos abandonados") + ": mas de " + d + " dias listo sin retirar", "rojo", aOrdenes("dias" + d)); }
    const olvidadas = n((x) => diasListo(x) >= cfg.retiro.recordar && !abandono(x));
    poner(olvidadas, plural(olvidadas, "equipo listo", "equipos listos") + " sin retirar hace " + cfg.retiro.recordar + " dias o mas", "ambar", aOrdenes("olvidadas"));
    const atrasadas = n(atrasada);
    poner(atrasadas, plural(atrasadas, "reparacion atrasada", "reparaciones atrasadas"), "rojo", aOrdenes("atrasadas"));
    const pieza = n((x) => x.estado === "pieza");
    poner(pieza, plural(pieza, "equipo esperando pieza", "equipos esperando pieza"), "ambar", aOrdenes("pieza"));
    const fuera = n(enOtroTaller);
    poner(fuera, plural(fuera, "equipo", "equipos") + " en otro taller", "morado", aOrdenes("externos"));
  }
  if (puede(VISTAS.porprobar.permiso)) {
    const suma = (fn) => pruebas().reduce((s, d) => s + fn(d).length, 0), ir = () => { Object.assign(filtroPruebas, { ver: "abiertas", texto: "" }); location.hash = "#/porprobar"; };
    const probar = suma(sinProbar), buenas = suma(buenasEsperando), esperan = suma(porResponder);
    poner(probar, plural(probar, "pieza por probar", "piezas por probar"), "azul", ir);
    if (puedePasar()) poner(buenas, plural(buenas, "pieza probada espera", "piezas probadas esperan") + " pasar al inventario", "verde", ir);
    poner(esperan, plural(esperan, "pieza devuelta", "piezas devueltas") + " al proveedor sin respuesta", "ambar", ir);
  }
  const negativos = db.articulos.filter((a) => a.cantidad < 0);
  if (!puede("caja") && !puede("editar")) negativos.length = 0;
  // pasa si dos equipos venden la ultima unidad sin internet
  poner(negativos.length, negativos.length === 1 ? 'Se vendio de mas: "' + nombreCompleto(negativos[0]) + '" quedo en ' + negativos[0].cantidad + ". Cuentalo y corrige." : negativos.length + " articulos quedaron con existencias negativas. Cuentalos y corrige.", "rojo", () => irAInventario({ estado: "agotado" }, negativos[0].inventario));
  if (puede("editar")) for (const inv of Object.keys(INVENTARIOS)) {
    const cero = db.articulos.filter((a) => a.inventario === inv && seVende(a) && (puede("costos") ? sinPrecio(a) : a.precio === 0));
    // Un solo articulo: se abre directo. Varios: se ve la lista de los que faltan.
    poner(cero.length, cero.length === 1 ? '"' + nombreCompleto(cero[0]) + '" tiene el precio en $0.00' : cero.length + " articulos de " + INVENTARIOS[inv] + " con el precio en $0.00", "morado",
      () => { irAInventario({ precioCero: true }, inv); if (cero.length === 1) editarArticulo(cero[0]); });
  }
  for (const inv of Object.keys(INVENTARIOS)) {
    const de = (estado) => db.articulos.filter((a) => a.inventario === inv && a.estado === estado).length;
    poner(de("agotado"), plural(de("agotado"), "articulo agotado", "articulos agotados") + " en " + INVENTARIOS[inv], "rojo", () => irAInventario({ estado: "agotado" }, inv));
    poner(de("bajo"), plural(de("bajo"), "articulo", "articulos") + " con stock bajo en " + INVENTARIOS[inv], "ambar", () => irAInventario({ estado: "bajo" }, inv));
  }
  if (puede(VISTAS.espera.permiso)) { const x = esperasListas(); poner(x.length, x.length === 1 ? "Ya hay lo que esperaba " + x[0].cliente + ": " + x[0].que : "Ya hay lo que esperaban " + x.length + " clientes", "verde", () => { caraEspera = "abiertas"; location.hash = "#/espera"; }); }
  if (puede("turno")) for (const f of porPagar()) poner(1, "Gasto fijo: " + textoFijo(f), f.proximo <= fechaLocal() ? "rojo" : "ambar", () => pagarFijo(f));
  if (puede("caja") && db.suspendidas.length) poner(db.suspendidas.length, plural(db.suspendidas.length, "venta suspendida", "ventas suspendidas"), "azul", () => { location.hash = "#/caja"; verSuspendidas(); });
  if (puede("clientes")) for (const c of seguimientosHoy()) poner(1, "Contactar a " + c.nombre + ": " + c.seguimiento.texto, "azul", () => { location.hash = "#/clientes/" + c.id; });
  const t = turnoAbierto();
  if (puede("turno") && t && fechaLocal(t.apertura) !== fechaLocal()) poner(1, "La caja sigue abierta desde el " + formatoDia(t.apertura), "ambar", () => { location.hash = "#/turno"; });
  if (puede("compras")) { const c = db.compras.filter((x) => x.estado === "pendiente").length; poner(c, plural(c, "orden de compra por recibir", "ordenes de compra por recibir"), "azul", () => { caraCompras = "ordenes"; location.hash = "#/compras"; }); }
  if (puede("ajustes") && (db.articulos.length || db.ventas.length)) {
    const dias = diasSinRespaldo();
    if (estadoCarpeta === "permiso") poner(1, "Toca aqui para permitir el respaldo en tu carpeta", "ambar", async () => { try { estadoCarpeta = await escribirEnCarpeta(true); ultimoRespaldado = Date.now(); if (estadoCarpeta === "listo") mostrarAviso("Respaldo guardado en la carpeta"); } catch { estadoCarpeta = "error"; } refrescar(); });
    else if (estadoCarpeta === "error") poner(1, "No se pudo guardar el respaldo en tu carpeta", "rojo", () => { location.hash = "#/ajustes"; });
    else if (dias === null || dias >= 7) poner(1, dias === null ? "Todavia no has descargado un respaldo" : "Tu ultimo respaldo fue hace " + dias + " dias", "ambar", () => { ajustesAbiertos.add("Respaldos y seguridad de los datos"); location.hash = "#/ajustes"; });
  }
  return lista;
}
const botonAviso = (a, alTocar) => h("button", { type: "button", clase: "aviso-fila " + a.color, onclick: () => { if (alTocar) alTocar(); a.ir(); } }, icono("alerta"), h("span", null, a.texto), icono("flecha"));

// Lo que se vendio hoy de accesorios, uno por uno (sin lo devuelto ni lo anulado)
const accesoriosDeHoy = () => db.ventas.filter((v) => !v.anulada && fechaLocal(v.fecha) === fechaLocal()).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))
  .flatMap((v) => v.items.filter((i) => areaItem(v, i) === "ventas").map((i) => ({ v, nombre: i.nombre, cantidad: i.cantidad - (i.devueltas || 0), precio: i.precio }))).filter((x) => x.cantidad > 0);
function fichaVendidoHoy() {
  const filas = accesoriosDeHoy(), caja = h("div", { clase: "lista" });
  listaPorPartes(caja, filas, (x) => h("div", { clase: "renglon" }, h("span", null, (x.cantidad > 1 ? x.cantidad + " x " : "") + x.nombre, h("small", null, formatoHora(x.v.fecha) + (x.v.vendedor ? ", " + x.v.vendedor : "") + (x.v.fiado ? ". Fiado" : ""))), h("strong", null, moneda(r2(x.precio * x.cantidad))),
    puede("ventas") && x.v.numero && boton("Factura", "secundario", () => verReciboVenta(x.v)), esDueno() && boton("Editar", "secundario", () => editarFactura(x.v))),
    "Todavia no se han vendido accesorios hoy.", 8);
  return h("section", { clase: "ficha" }, h("h2", null, "Accesorios vendidos hoy"), filas.length > 0 && h("p", { clase: "nota" }, plural(sumar(filas, (x) => x.cantidad), "unidad", "unidades") + ", " + moneda(sumar(filas, (x) => x.precio * x.cantidad))), caja, h("a", { href: "#/ventas" }, "Ver todas las ventas"));
}

VISTAS.panel = {
  titulo: "Panel", ico: "panel",
  dibujar(cont) {
    const pintar = () => {
      const avisos = avisosPendientes();
      const costos = puede("costos");
      const hoy = calcularReporte({ tipo: "hoy" });
      const mes = calcularReporte({ tipo: "mes" });
      const activas = db.ordenes.filter(enTaller).sort((a, b) => pesoOrden(b) - pesoOrden(a) || (atrasada(b) ? 1 : 0) - (atrasada(a) ? 1 : 0) || Date.parse(a.fecha) - Date.parse(b.fecha));
      rellenar(cont,
        h("div", { clase: "accesos" },
          puede("caja") && h("a", { clase: "acceso principal", href: "#/caja" }, icono("caja"), "Vender"),
          puede("reparaciones") && h("button", { type: "button", clase: "acceso", onclick: () => editarOrden() }, icono("reparar"), "Recibir equipo"),
          h("a", { clase: "acceso", href: "#/compat" }, icono("compat"), "Compatibles"),
          puede("turno") && h("button", { type: "button", clase: "acceso", onclick: nuevoGasto }, icono("dinero"), "Gasto")),
        puede("ventas") && h("section", { clase: "hoy" },
          h("div", { clase: "hoy-principal" }, h("span", null, "Ingresos de hoy"), h("strong", null, moneda(hoy.ingresos)),
            h("small", null, plural(hoy.ventas.length, "venta", "ventas") + " y " + plural(hoy.ordenes.filter((o) => o.estado === "entregado").length, "reparacion entregada", "reparaciones entregadas"))),
          h("div", { clase: "datos" }, costos && dato("Ganancia de hoy", moneda(hoy.bruta), hoy.bruta < 0 ? "malo" : ""), costos && dato("Ingresos del mes", moneda(mes.ingresos)), costos && h("button", { type: "button", clase: "dato" + (mes.real < 0 ? " malo" : ""), onclick: () => verDesglose({ tipo: "mes" }) }, h("span", null, "Ganancia real del mes"), h("strong", null, moneda(mes.real)), h("span", null, "Toca para ver el detalle")),
            costos && dato("Neta de ventas, mes", moneda(mes.areas.ventas.neta), mes.areas.ventas.neta < 0 ? "malo" : ""), costos && dato("Neta de telefonos, mes", moneda(mes.areas.celulares.neta), mes.areas.celulares.neta < 0 ? "malo" : ""), costos && dato("Neta de reparaciones, mes", moneda(mes.areas.reparaciones.neta), mes.areas.reparaciones.neta < 0 ? "malo" : ""),
            h("a", { clase: "dato ambar", href: "#/pendientes" }, h("span", null, "Te deben"), h("strong", null, moneda(sumar(deudas(), (d) => d.saldo)))))),
        h("div", { clase: "columnas" },
          h("section", { clase: "ficha" }, h("h2", null, "Necesita tu atencion"), avisos.length ? h("div", { clase: "lista" }, avisos.map((a) => botonAviso(a))) : h("p", { clase: "vacio" }, "Todo al dia.")),
          puede("ventas") && fichaVendidoHoy(),
          puede("reparaciones") && h("section", { clase: "ficha" }, h("h2", null, "En el taller (" + activas.length + ")"), activas.length === 0 && h("p", { clase: "vacio" }, "No hay equipos en reparacion."),
            h("div", { clase: "lista" }, activas.slice(0, 6).map(tarjetaOrden)), activas.length > 6 && h("a", { href: "#/reparaciones" }, "Ver las " + activas.length))),
        costos && graficaDias(calcularReporte({ tipo: "semana", }).serie, "Ingresos de los ultimos 7 dias"),
        costos && h("div", { clase: "columnas" }, barras("Lo mas vendido del mes", mes.productos, (f) => f.unidades, (f) => plural(f.unidades, "unidad", "unidades"), "Sin ventas este mes.", 5), barras("Reparaciones del mes", mes.servicios, (f) => f.cantidad, (f) => f.cantidad + ", " + moneda(f.monto), "Sin reparaciones entregadas este mes.", 5)));
    };
    pintar();
    return pintar;
  },
};

// ----- Menu -----
const ORDEN_MENU = ["panel", "caja", "inventario", "forros", "reparaciones", "garantias", "donantes", "porprobar", "clientes", "espera", "ventas", "cotizaciones", "pendientes", "turno", "compat", "compras", "notas", "reportes", "comisiones", "ajustes"];
const ABAJO = ["panel", "inventario", "caja", "reparaciones"]; // los de la barra del telefono; el resto va en Mas
const visibles = () => ORDEN_MENU.filter((id) => !VISTAS[id].permiso || puede(VISTAS[id].permiso));
let vistaActual = { id: "", refrescar: () => {} };

function enlaceMenu(id) {
  return h("a", { href: "#/" + id, data: { vista: id }, "aria-current": vistaActual.id === id && "page" }, icono(VISTAS[id].ico), h("span", null, VISTAS[id].titulo),
    id === "caja" && h("b", { clase: "contador-caja", hidden: unidadesCarrito() === 0 }, String(unidadesCarrito())));
}
function dibujarMenu() {
  const n = cfg.negocio;
  document.title = n.nombre;
  for (const img of document.querySelectorAll(".logo-app")) img.src = n.logo || LOGO;
  document.getElementById("nombre-app").textContent = n.nombre;
  const lado = document.getElementById("menu-lado");
  lado.replaceChildren(...visibles().map(enlaceMenu));
  if (usuario) lado.append(boton("Salir (" + usuario.nombre + ")", "enlace-menu", salir, "salir"));
  if (sesion) lado.append(h("button", { type: "button", clase: "estado-nube", onclick: tocarNube, hidden: true }));
  pintarNube();
  const abajo = ABAJO.filter((id) => visibles().includes(id));
  document.getElementById("menu-abajo").replaceChildren(...abajo.map(enlaceMenu),
    h("button", { type: "button", "aria-current": vistaActual.id && !abajo.includes(vistaActual.id) && "page", onclick: menuMas }, icono("mas"), h("span", null, "Mas")));
}
function menuMas() {
  const v = ventana({
    titulo: "Menu", cuerpo: h("nav", { clase: "menu-mas" }, visibles().filter((id) => !ABAJO.includes(id)).map(enlaceMenu),
      boton("WhatsApp", "enlace-menu", elegirWhatsApp, "whatsapp"), eventoInstalar && boton("Instalar app", "enlace-menu", instalar, "nube"), usuario && boton("Salir (" + usuario.nombre + ")", "enlace-menu", salir, "salir"),
      esIos && !yaInstalada && h("p", { clase: "nota" }, "Para instalarla en iPhone: toca Compartir y luego Agregar a pantalla de inicio.")),
  });
  v.dlg.addEventListener("click", (ev) => { if (ev.target.closest("a, .enlace-menu")) v.cerrar(); });
}

// La direccion decide la pantalla: #/reparaciones/abc123 -> vista "reparaciones", parametro "abc123"
function navegar() {
  if (hayAcceso() && !usuario) return;
  const [id, param] = location.hash.replace(/^#\/?/, "").split("/");
  const destino = visibles().includes(id) ? id : "panel";
  if (vistaActual.refrescar.alSalir) vistaActual.refrescar.alSalir();
  const cont = h("div", { clase: "vista-" + destino });
  document.getElementById("titulo").textContent = VISTAS[destino].titulo;
  document.getElementById("vista").replaceChildren(cont);
  vistaActual = { id: destino, refrescar: () => {} };
  vistaActual.refrescar = VISTAS[destino].dibujar(cont, param ? decodeURIComponent(param) : "") || (() => {});
  dibujarMenu();
  window.scrollTo(0, 0);
}
// Vuelve a dibujar la pantalla actual con los datos nuevos (sin perder la busqueda ni el lugar)
function refrescar() {
  vistaActual.refrescar();
  if (typeof cambioCarrito === "function") { const n = unidadesCarrito(); for (const c of document.querySelectorAll(".contador-caja")) { c.textContent = n; c.hidden = n === 0; } }
}

// ----- App instalable (PWA) -----
let eventoInstalar = null;
const yaInstalada = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const esIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); eventoInstalar = ev; document.getElementById("instalar").hidden = false; });
window.addEventListener("appinstalled", () => { eventoInstalar = null; document.getElementById("instalar").hidden = true; });
async function instalar() {
  if (!eventoInstalar) return;
  eventoInstalar.prompt();
  await eventoInstalar.userChoice;
  eventoInstalar = null;
  document.getElementById("instalar").hidden = true;
}
document.getElementById("instalar").addEventListener("click", instalar);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

// ----- Arranque -----
function arrancarSesion() {
  usuario = sesion ? buscar("equipo", sesion.persona) || null : hayAcceso() ? db.equipo.find((e) => e.id === sessionStorage.getItem("vm_usuario") && e.pin && e.activo !== false) || null : null;
  if (hayAcceso() && !usuario) return sesion ? pantallaCuenta() : pantallaEntrada();
  document.getElementById("entrada").hidden = true;
  document.getElementById("app").hidden = false;
  navegar();
  avisoInicial();
}

// Al entrar, avisa una vez de las reparaciones pendientes
function avisoInicial() {
  if (!cfg.avisoAlEntrar || !puede("reparaciones") || sessionStorage.getItem("vm_avisado")) return;
  const activas = db.ordenes.filter(enTaller);
  if (activas.length === 0) return;
  sessionStorage.setItem("vm_avisado", "1");
  const filas = ESTADOS_ORDEN.slice(0, 5).map(([id, nombre, color]) => {
    const n = activas.filter((o) => o.estado === id).length;
    return n > 0 && botonAviso({ texto: nombre + ": " + n, color, ir: () => { Object.assign(filtroOrdenes, { ver: id, texto: "" }); if (location.hash === "#/reparaciones") navegar(); else location.hash = "#/reparaciones"; } }, () => v.cerrar());
  });
  const tarde = activas.filter(atrasada).length;
  const v = ventana({ titulo: "Reparaciones pendientes", ancho: "chica", cuerpo: [h("p", { clase: "texto" }, "Hay " + plural(activas.length, "equipo", "equipos") + " en el taller" + (tarde ? ", " + tarde + " con la fecha prometida vencida" : "") + "."), h("div", { clase: "lista" }, filas), boton("Entendido", "", () => v.cerrar())] });
}

async function iniciar() {
  let migrados = null;
  try {
    migrados = await migrar();
    await cargarTodo();
    if (sesion) { if (!(await prepararNube())) return; }
    else if ((await leer("meta", "subido")) || !(db.articulos.length || db.ventas.length || db.ordenes.length)) return pantallaCuenta(); // equipo nuevo, o sus datos ya estan en la nube
  } catch (error) {
    console.error(error);
    document.getElementById("app").hidden = false;
    rellenar(document.getElementById("vista"), h("section", { clase: "ficha" }, h("h2", null, "No se pudieron abrir tus datos"),
      h("p", null, "No se borro nada. Cierra las otras pestañas de la app y vuelve a cargar. Si sigue igual, no borres los datos del navegador."), h("p", { clase: "nota" }, String(error?.message || error)), boton("Volver a intentar", "", () => location.reload())));
    return;
  }
  window.addEventListener("hashchange", navegar);
  // si algo falla al tocar un boton, que se vea en vez de quedarse callado
  window.addEventListener("unhandledrejection", (ev) => { console.error(ev.reason); mostrarAviso("Algo fallo: " + (ev.reason?.message || "intenta otra vez")); });
  // al cerrar o cambiar de app se guarda la nota abierta
  document.addEventListener("visibilitychange", () => { if (document.hidden && vistaActual.refrescar.alSalir) vistaActual.refrescar.alSalir(); });
  window.addEventListener("storage", (ev) => { if (ev.key === "vm_sesion" && JSON.parse(ev.newValue || "null")?.uid !== sesion?.uid) location.reload(); }); // entraron o salieron en otra pestaña
  arrancarSesion();
  // los gastos fijos automaticos, despues de bajar lo ultimo de la nube; y otra vez cada hora por si la app queda abierta
  const fijos = () => (hayAcceso() && !usuario ? null : registrarFijos().catch((e) => console.error(e)));
  if (sesion) { vigilarNube(); sincronizar().then(async (bien) => { if (bien) await fijos(); ofrecerSubida(); }); } else fijos();
  setInterval(async () => { if (!sesion || (await sincronizar())) fijos(); }, 3600000);
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {}); // pide que no borre los datos por falta de espacio
  await respaldoAutomatico();
  setInterval(() => respaldoAutomatico(), 10 * 60000);
  if (migrados && (migrados.articulos || migrados.ventas)) await avisar("Tus datos pasaron completos: " + plural(migrados.articulos, "articulo", "articulos") + " y " + plural(migrados.ventas, "venta", "ventas") + ".\nLa base anterior queda guardada como copia, no se borro.", "Bienvenido a la version nueva");
}
iniciar();
