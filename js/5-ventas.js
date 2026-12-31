// ===== 5. VENTAS: recibos, historial, devoluciones, garantias, pagos pendientes y comisiones =====

// ----- Periodos (los usan el historial y los reportes) -----
const PERIODOS = [["hoy", "Hoy"], ["ayer", "Ayer"], ["semana", "Ultimos 7 dias"], ["mes", "Este mes"], ["pasado", "Mes pasado"], ["ano", "Este año"], ["todas", "Todo"], ["rango", "Elegir fechas"]];
function rangoPeriodo(p) {
  const h0 = new Date(); h0.setHours(0, 0, 0, 0);
  const dia = (n) => new Date(h0.getFullYear(), h0.getMonth(), h0.getDate() + n).getTime();
  const mes = (n) => new Date(h0.getFullYear(), h0.getMonth() + n, 1).getTime();
  const lejos = 8.64e15;
  switch (p.tipo) {
    case "hoy": return [dia(0), dia(1)];
    case "ayer": return [dia(-1), dia(0)];
    case "semana": return [dia(-6), dia(1)];
    case "mes": return [mes(0), mes(1)];
    case "pasado": return [mes(-1), mes(0)];
    case "ano": return [new Date(h0.getFullYear(), 0, 1).getTime(), new Date(h0.getFullYear() + 1, 0, 1).getTime()];
    case "rango": return [p.desde ? new Date(p.desde + "T00:00:00").getTime() : 0, p.hasta ? new Date(p.hasta + "T23:59:59.999").getTime() + 1 : lejos];
    default: return [0, lejos];
  }
}
const enRango = (iso, [desde, hasta]) => { const t = Date.parse(iso); return t >= desde && t < hasta; };
function selectorPeriodo(p, alCambiar) {
  const desde = h("input", { type: "date", value: p.desde || fechaLocal(), "aria-label": "Desde" });
  const hasta = h("input", { type: "date", value: p.hasta || fechaLocal(), "aria-label": "Hasta" });
  const tipo = lista("periodo", PERIODOS, p.tipo, { "aria-label": "Periodo" });
  const caja = h("div", { clase: "filtros" }, tipo, desde, hasta);
  const cambiar = () => {
    Object.assign(p, { tipo: tipo.value, desde: desde.value, hasta: hasta.value });
    desde.hidden = hasta.hidden = p.tipo !== "rango";
    alCambiar();
  };
  desde.hidden = hasta.hidden = p.tipo !== "rango";
  [tipo, desde, hasta].forEach((x) => x.addEventListener("change", cambiar));
  return caja;
}

// ----- Recibos: solo lo que puede ver el cliente (sin costos, ganancias ni comisiones) -----
const LOGO = "logo.jpeg";
const PAPELES = { carta: "auto", "80": "80mm auto", "58": "58mm auto" };
// "ajustes" permite ver un recibo con cambios que todavia no se han guardado (vista previa en Ajustes)
function hojaRecibo({ titulo, fecha, datos, filas, cuentas, total, notas, firma, anulada }, ajustes = cfg) {
  const n = ajustes.negocio, rc = ajustes.recibo;
  const hoja = h("div", { clase: "hoja recibo papel-" + rc.papel, estilo: "--marca:" + n.color },
    h("header", null, h("div", null, rc.mostrarLogo && h("img", { src: n.logo || LOGO, alt: "" }),
      h("div", null, h("h3", null, n.nombre), n.lema && h("p", null, n.lema), n.direccion && h("p", null, n.direccion), n.telefono && h("p", null, "Tel. " + n.telefono), n.rnc && h("p", null, "RNC " + n.rnc))),
      h("div", null, h("strong", null, titulo), h("p", null, formatoFecha(fecha)))),
    anulada && h("p", { clase: "recibo-anulado" }, "ANULADA"),
    datos.filter(Boolean).map(([k, v]) => h("p", null, h("b", null, k + ": "), v)),
    filas && h("table", null, h("tr", null, ["Cant.", "Producto", "Precio", "Importe"].map((t) => h("th", null, t))), filas.map((f) => h("tr", null, f.map((c) => h("td", null, c))))),
    cuentas.filter(Boolean).map((c) => h("p", { clase: "recibo-suma" }, c)),
    h("p", { clase: "recibo-total" }, total),
    notas.filter(Boolean).map((t) => h("p", { clase: "recibo-nota" }, t)),
    firma && h("div", { clase: "recibo-firma" }, h("img", { src: firma, alt: "Firma del cliente" }), h("p", null, "Firma del cliente")),
    rc.mensaje && h("p", { clase: "recibo-gracias" }, rc.mensaje));
  hoja.recibo = { titulo, fecha, datos, filas, cuentas, total, notas, firma, anulada, ajustes }; // para la foto y el PDF (22-facturas.js)
  return hoja;
}
function verRecibo(titulo, hoja, telefono, textoWA, extra, arriba) {
  ventana({
    titulo, ancho: "media",
    cuerpo: [arriba, hoja, h("div", { clase: "acciones-form" },
      boton("Imprimir o guardar PDF", "", () => imprimir(hoja.cloneNode(true), PAPELES[cfg.recibo.papel], cfg.recibo.papel === "carta" ? "12mm" : "2mm"), "imprimir"),
      boton("Enviar por WhatsApp", "verde", async () => {
        const tel = telefono || (await pedir("Enviar por WhatsApp", "Telefono del cliente", "", { type: "tel" }));
        if (tel) abrirWhatsApp(tel, textoWA);
      }, "whatsapp"), hoja.recibo && botonesEnviar(hoja.recibo), extra)],
  });
}

// Los domingos no se cuentan en los accesorios (la tienda no abre). El ultimo dia vale completo.
function sumarDiasLaborales(iso, dias) {
  const f = new Date(iso);
  for (let n = 0; n < dias;) { f.setDate(f.getDate() + 1); if (f.getDay() !== 0) n++; }
  f.setHours(23, 59, 59, 0);
  return f.toISOString();
}
const garantiaHasta = (v, i) => (i.garantiaDias ? (i.sinDomingos ? sumarDiasLaborales : sumarDias)(v.fecha, i.garantiaDias) : null);
const garantiaVigente = (v, i) => { const g = garantiaHasta(v, i); return !!g && Date.parse(g) >= Date.now(); };

function verReciboVenta(v) {
  const subtotal = sumar(v.items, (i) => (i.precioLista ?? i.precio) * i.cantidad);
  const rebajas = r2(subtotal - v.total);
  const hoja = hojaRecibo({
    titulo: "Factura No. " + numeroFactura(v), fecha: v.fecha, anulada: v.anulada,
    datos: [["Cliente", v.cliente || "Consumidor final"], cfg.recibo.mostrarVendedor && v.vendedor && ["Vendedor", v.vendedor], v.metodo && ["Pago", nombreMetodo(v.metodo)],
      v.cambioDe && ["Cambio de la factura", buscar("ventas", v.cambioDe)?.numero ? numeroFactura(buscar("ventas", v.cambioDe)) : "anterior"], v.ordenId && buscar("ordenes", v.ordenId) && ["Con la reparacion", folio(buscar("ordenes", v.ordenId))]],
    filas: v.items.map((i) => [String(i.cantidad),
      [i.nombre, i.tecnico && h("small", null, "Incluye instalacion"), i.detalle && h("small", null, "Para " + i.detalle), i.rebaja > 0 && h("small", null, "Rebaja " + moneda(i.rebaja) + " c/u"), i.imeis && h("small", null, "IMEI " + imeisVendidos(i)),
        i.garantiaDias && h("small", null, "Garantia hasta " + formatoDia(garantiaHasta(v, i)))].filter(Boolean).map((x) => (typeof x === "string" ? h("span", null, x) : x)),
      moneda(i.precioLista ?? i.precio), moneda(r2(i.precio * i.cantidad))].map((c) => c)),
    cuentas: [rebajas > 0 && "Subtotal: " + moneda(subtotal), rebajas > 0 && "Rebaja: -" + moneda(rebajas), devuelto(v) > 0 && "Devuelto: -" + moneda(devuelto(v)),
      v.fiado && "Pagado: " + moneda(r2(netoVenta(v) - saldoVenta(v))) + ". Debe: " + moneda(saldoVenta(v)),
      v.credito > 0 && "Credito por lo devuelto: " + moneda(v.credito) + (v.total > v.credito ? ". Diferencia pagada: " + moneda(r2(v.total - v.credito)) : v.total < v.credito ? ". Se le devolvio: " + moneda(r2(v.credito - v.total)) : ""),
      v.recibido > 0 && "Recibido: " + moneda(v.recibido) + ". Devuelta: " + moneda(v.devuelta), v.puntosUsados > 0 && "Puntos usados: " + v.puntosUsados, ...puntosRecibo(v)],
    total: "Total: " + moneda(netoVenta(v)),
    notas: [cfg.recibo.garantiaVenta],
  });
  const texto = [cfg.negocio.nombre + ". Factura " + numeroFactura(v) + ", " + formatoDia(v.fecha), "",
    ...v.items.map((i) => i.cantidad + " x " + i.nombre + ": " + moneda(r2(i.precio * i.cantidad)) + (i.garantiaDias ? " (garantia hasta " + formatoDia(garantiaHasta(v, i)) + ")" : "")),
    "", "Total: " + moneda(netoVenta(v)), v.fiado && saldoVenta(v) > 0 ? "Saldo pendiente: " + moneda(saldoVenta(v)) : "", ...puntosRecibo(v), cfg.recibo.mensaje].filter((t, i, l) => t || l[i - 1]).join("\n");
  verRecibo("Factura", hoja, buscar("clientes", v.clienteId)?.telefono, texto, null, v.devuelta > 0 && diasDesde(v.fecha) < 1 && h("div", { clase: "resultado-grande" }, h("span", null, "Devuelta"), h("strong", null, moneda(v.devuelta))));
}

// ----- Historial -----
const filtroVentas = { periodo: { tipo: "hoy" }, texto: "", ver: "todas" };
VISTAS.ventas = {
  titulo: "Ventas", ico: "ventas", permiso: "ventas",
  dibujar(cont) {
    const f = filtroVentas;
    const resumen = h("div", { clase: "datos" });
    const caja = h("div", { clase: "lista" });
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por cliente, factura, articulo o IMEI", "aria-label": "Buscar venta" });
    const ver = lista("ver", [["todas", "Todas las ventas"], ["garantia", "Con garantia vigente"], ["fiadas", "Fiadas sin pagar"], ["devoluciones", "Con devoluciones"], ["anuladas", "Anuladas"]], f.ver, { "aria-label": "Tipo de ventas" });
    const pintar = () => {
      const rango = rangoPeriodo(f.periodo);
      const seleccion = db.ventas.filter((v) => enRango(v.fecha, rango) &&
        coincide(f.texto, v.cliente || "", v.vendedor || "", v.numero ? numeroFactura(v) : "", v.items.map((i) => i.nombre + " " + (i.imeis ? imeisVendidos(i) : "")).join(" ")) &&
        (f.ver === "todas" || (f.ver === "garantia" && !v.anulada && v.items.some((i) => garantiaVigente(v, i))) || (f.ver === "fiadas" && saldoVenta(v) > 0) ||
          (f.ver === "devoluciones" && v.devoluciones?.length) || (f.ver === "anuladas" && v.anulada))
      ).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
      const vigentes = seleccion.filter((v) => !v.anulada);
      const sinCosto = vigentes.filter((v) => gananciaDeVenta(v) === null).length;
      resumen.replaceChildren(dato(vigentes.length === 1 ? "Venta" : "Ventas", String(vigentes.length)), dato("Vendido", moneda(sumar(vigentes, netoVenta))),
        ...(puede("costos") ? [dato("Ganancia", moneda(sumar(vigentes, gananciaDeVenta)), "bueno")] : []),
        ...(sinCosto && puede("costos") ? [h("p", { clase: "nota" }, plural(sinCosto, "venta es", "ventas son") + " de antes de registrar precios de compra: cuentan en lo vendido, pero no en la ganancia.")] : []));
      listaPorPartes(caja, seleccion, fichaVenta, "No hay ventas con esos filtros.");
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; if (f.texto && f.periodo.tipo === "hoy") { f.periodo.tipo = "todas"; periodo.querySelector("select").value = "todas"; } pintar(); }));
    ver.addEventListener("change", () => { f.ver = ver.value; if (f.periodo.tipo === "hoy" && f.ver !== "todas") { f.periodo.tipo = "todas"; periodo.querySelector("select").value = "todas"; } pintar(); });
    const periodo = selectorPeriodo(f.periodo, pintar);
    periodo.append(ver);
    agregar(cont, h("div", { clase: "buscar" }, texto), periodo, resumen, caja);
    pintar();
    return pintar;
  },
};

function fichaVenta(v) {
  const g = gananciaDeVenta(v);
  return h("article", { clase: "ficha" + (v.anulada ? " anulada" : "") },
    h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, v.cliente || "Consumidor final"),
      h("small", null, [v.numero && "Factura " + numeroFactura(v), formatoFecha(v.fecha), v.vendedor, v.metodo && nombreMetodo(v.metodo)].filter(Boolean).join(". "))),
    h("div", { clase: "derecha" }, h("strong", { clase: "monto" }, moneda(netoVenta(v))), g !== null && puede("costos") && h("small", null, "Ganancia " + moneda(g)))),
    h("ul", null, v.items.map((i) => h("li", null, i.cantidad + " x " + i.nombre + " (" + moneda(i.precio) + ")" + (i.rebaja > 0 ? ", rebaja " + moneda(i.rebaja) : "") + (i.detalle ? ", " + i.detalle : "") + (i.imeis ? ", IMEI " + imeisVendidos(i) : ""),
      i.tecnico && pastilla("Instalo " + i.tecnico, "azul"), i.devueltas > 0 && pastilla("Devueltas " + i.devueltas, "ambar"), i.cambios > 0 && pastilla("Cambio por garantia " + i.cambios, "ambar"),
      i.garantiaDias && pastilla((garantiaVigente(v, i) ? "Garantia hasta " : "Garantia vencio ") + formatoDia(garantiaHasta(v, i)), garantiaVigente(v, i) ? "verde" : "gris")))),
    (v.historial || []).map((x) => h("small", null, formatoDia(x.fecha) + ": " + x.texto + (x.usuario ? " (" + x.usuario + ")" : ""))),
    (v.anulada || saldoVenta(v) > 0) && h("p", null, v.anulada && pastilla("Anulada" + (v.fechaAnulacion ? " el " + formatoDia(v.fechaAnulacion) : ""), "rojo"), saldoVenta(v) > 0 && pastilla("Debe " + moneda(saldoVenta(v)), "ambar")),
    h("div", { clase: "acciones" },
      v.numero && boton("Factura", "secundario", () => verReciboVenta(v)),
      saldoVenta(v) > 0 && boton("Abonar", "secundario", () => abonar({ tipo: "venta", ref: v, cliente: v.cliente, saldo: saldoVenta(v) })),
      !v.anulada && v.items.some((i) => i.cantidad > (i.devueltas || 0)) && boton("Devolucion o cambio", "secundario", () => devolver(v)),
      !v.anulada && esDueno() && boton("Editar factura", "secundario", () => editarFactura(v)),
      !v.anulada && esDueno() && boton("Cambiar vendedor", "secundario", () => cambiarVendedor(v)),
      !v.anulada && boton("Garantia", "secundario", () => editarGarantiaVenta(v)),
      !v.anulada && puede("anular") && boton("Anular", "secundario peligro", () => anularVenta(v))));
}

// Cuanto pago el cliente con cada metodo (para devolver el dinero por donde entro)
function pagadoPorMetodo(v) {
  const r = {};
  const poner = (m, n) => { r[m || "efectivo"] = r2((r[m || "efectivo"] || 0) + n); };
  if (v.fiado) for (const a of v.abonos || []) poner(a.metodo, a.monto);
  else { poner(v.metodo, r2(v.total - sumar(v.ajustes || [], (a) => a.monto))); for (const a of v.ajustes || []) poner(a.metodo, a.monto); } // ajustes: lo que entro o salio al editar la factura
  for (const d of v.devoluciones || []) poner(d.metodo, -d.reembolso);
  // si pago con uno y se le devolvio con otro, uno queda en negativo: se descuenta de los demas para no devolver de mas
  for (const m of Object.keys(r)) for (const otro of Object.keys(r)) if (r[m] < 0 && r[otro] > 0) { const n = Math.min(-r[m], r[otro]); r[m] = r2(r[m] + n); r[otro] = r2(r[otro] - n); }
  return r;
}

// Anular no borra la venta: la marca, devuelve las unidades y anota la salida del dinero
async function anularVenta(v) {
  v = buscar("ventas", v.id);
  if (v.anulada) return;
  const pagos = Object.entries(pagadoPorMetodo(v)).filter(([, n]) => n > 0);
  if (!(await confirmar("Anular la venta de " + moneda(netoVenta(v)) + "?\nLas unidades vuelven al inventario." +
    (pagos.length ? "\nHay que devolver al cliente " + pagos.map(([m, n]) => moneda(n) + " (" + nombreMetodo(m) + ")").join(" y ") + "." : "") +
    (algunaComisionPagada(v) ? "\nOJO: la comision de esta venta ya se marco como pagada." : ""), "Anular venta", true))) return;
  const nombre = v.numero ? "Factura " + numeroFactura(v) : "Venta del " + formatoDia(v.fecha);
  const m = moverStock(v.items.map((i) => ({
    id: i.id, nombre: i.nombre, cantidad: i.cantidad - (i.devueltas || 0), poner: (i.imeis || []).filter((x) => !(i.imeisDevueltos || []).includes(x)).map((x) => telefonoVendido(i, x)),
  })).filter((c) => c.cantidad > 0), "Anulada: " + nombre);
  await guardar({
    articulos: m.articulos, movimientos: m.movimientos, ventas: [{ ...v, anulada: true, fechaAnulacion: ahoraISO() }],
    forros: volverForros(v.items.map((i) => ({ i, cant: i.cantidad - (i.devueltas || 0) }))),
    // lo ya devuelto salio de su area; ahora sale lo que quedaba de cada una
    dinero: pagos.map(([metodo, n]) => anotarDinero("anulacion", -n, metodo, nombre, { ref: v.id, partes: pesosItems(v, v.items.map((i) => ({ i, cant: i.cantidad - (i.devueltas || 0) }))) })),
  });
  refrescar();
  if (m.faltantes.length) await avisar("Venta anulada. Estos articulos ya no existen y no se pudo devolver su stock: " + m.faltantes.join(", ") + ".");
  else mostrarAviso("Venta anulada");
}

// Devolver dinero, o cambiar una unidad dañada por otra igual
function devolver(v) {
  v = buscar("ventas", v.id);
  const filas = v.items.map((i, n) => {
    const quedan = i.cantidad - (i.devueltas || 0);
    if (quedan <= 0) return null;
    const libres = (i.imeis || []).filter((x) => !(i.imeisDevueltos || []).includes(x));
    return h("div", { clase: "renglon" }, h("span", null, i.nombre, h("small", null, "Compro " + quedan + " a " + moneda(i.precio) +
      (i.garantiaDias ? (garantiaVigente(v, i) ? ". En garantia hasta " : ". Garantia vencida el ") + formatoDia(garantiaHasta(v, i)) : ". Sin garantia registrada"))),
      i.imeis ? lista("imei" + n, [["", "No devuelve"], ...libres.map((x) => [x, textoTelefono(telefonoVendido(i, x))])], "", { "aria-label": "IMEI que devuelve" })
        : entradaEntero("n" + n, 0, { max: quedan, "aria-label": "Cantidad que devuelve de " + i.nombre }));
  });
  const accion = lista("accion", [["dinero", "Devolver el dinero"], ["cambio", "Cambiar por otro igual (garantia)"], ...(puede("caja") ? [["otro", "Cambiar por un producto diferente"]] : [])]);
  const cuenta = h("p", { clase: "devuelta", role: "status" });
  const otro = zonaArticulos({ titulo: "Por cual lo cambia", texto: "+ Producto que se lleva", alCambiar: () => calcular() });
  const calcular = () => {
    otro.nodo.hidden = cuenta.hidden = accion.value !== "otro";
    const d = f ? datosDe(f.form) : {};
    const credito = v.items.reduce((s, i, n) => s + i.precio * (i.imeis ? (d["imei" + n] ? 1 : 0) : Math.round(numero(d["n" + n]))), 0);
    const dif = r2(otro.total() - credito);
    cuenta.textContent = otro.lineas.length === 0 ? "" : "Lo que devuelve vale " + moneda(credito) + ". " + (dif > 0 ? "El cliente paga " + moneda(dif) : dif < 0 ? "Se le devuelven " + moneda(-dif) : "Sin diferencia");
  };
  const f = formulario({
    titulo: "Devolucion o cambio", guardar: "Registrar", ancho: "media",
    campos: [
      campo("Que se hace", accion),
      h("p", { clase: "nota" }, "Cantidad que devuelve el cliente:"), h("div", { clase: "lista" }, filas), otro.nodo, cuenta,
      marca("alStock", "Lo devuelto esta bueno: vuelve al inventario", false),
      dos(campo("Dinero que entra o sale en", lista("metodo", metodos(), v.metodo || "efectivo")), campo("Motivo", entrada("motivo", "", { required: true, placeholder: "No enciende" }))),
    ],
    async alGuardar(d) {
      const cuales = v.items.map((i, n) => ({ i, n, cant: i.imeis ? (d["imei" + n] ? 1 : 0) : Math.round(numero(d["n" + n])), imei: d["imei" + n] })).filter((x) => x.cant > 0);
      if (cuales.length === 0) { await avisar("Escribe cuantas unidades devuelve."); return false; }
      const cambio = d.accion === "cambio", porOtro = d.accion === "otro";
      if (porOtro && otro.lineas.length === 0) { await avisar("Elige el producto que se lleva."); return false; }
      if (porOtro && saldoVenta(v) > 0) { await avisar("Esta venta todavia se debe. Registra la devolucion primero y vende el otro producto aparte."); return false; }
      if (cambio && cuales.some((x) => x.i.imeis)) { await avisar("Los telefonos por IMEI no se cambian directo: devuelve el dinero y vende el otro, asi queda el IMEI correcto."); return false; }
      const items = v.items.map((i) => ({ ...i }));
      const stock = [];
      for (const { n, cant, imei } of cuales) {
        const i = items[n];
        if (cambio) {
          // sale una unidad nueva; si la devuelta esta buena, entra otra vez
          if (!d.alStock) i.cambios = (i.cambios || 0) + cant;
          stock.push({ id: i.id, nombre: i.nombre, cantidad: -cant });
          if (d.alStock) stock.push({ id: i.id, nombre: i.nombre, cantidad: cant });
        } else {
          i.devueltas = (i.devueltas || 0) + cant;
          if (imei) i.imeisDevueltos = [...(i.imeisDevueltos || []), imei];
          if (d.alStock) { i.alStock = (i.alStock || 0) + cant; stock.push({ id: i.id, nombre: i.nombre, cantidad: cant, poner: imei ? [telefonoVendido(i, imei)] : [] }); }
        }
      }
      const nombre = v.numero ? "Factura " + numeroFactura(v) : "Venta del " + formatoDia(v.fecha);
      if (porOtro) return cambiarPorOtro({ v, items, stock, cuales, d, nombre, lineas: otro.lineas });
      const m = moverStock(stock, (cambio ? "Cambio por garantia, " : "Devolucion, ") + nombre);
      if (cambio && m.faltantes.length) { await avisar("Ese articulo ya no existe en el inventario, no se puede cambiar."); return false; }
      const nueva = { ...v, items };
      const detalle = cuales.map((x) => x.cant + " x " + x.i.nombre).join(", ");
      const dinero = [];
      if (cambio) nueva.historial = [...(v.historial || []), { fecha: ahoraISO(), texto: "Cambio por garantia: " + detalle + ". " + d.motivo }];
      else {
        const monto = sumar(cuales, (x) => x.i.precio * x.cant);
        // en una venta fiada primero baja la deuda; solo se devuelve lo que ya habia pagado de mas
        const pagado = Object.values(pagadoPorMetodo(v)).reduce((s, n) => s + n, 0);
        const reembolso = Math.max(0, r2(pagado - (netoVenta(v) - monto)));
        nueva.devoluciones = [...(v.devoluciones || []), { fecha: ahoraISO(), monto, reembolso, metodo: d.metodo, motivo: d.motivo, detalle }];
        if (v.fiado && !v.fechaPagado && saldoVenta(nueva) === 0) nueva.fechaPagado = ahoraISO();
        if (reembolso > 0) dinero.push(anotarDinero("devolucion", -reembolso, d.metodo, nombre + ": " + d.motivo, { ref: v.id, partes: pesosItems(v, cuales) })); // sale del area de lo que devolvio
        if (!(await confirmar(reembolso > 0 ? "Devuelve al cliente " + moneda(reembolso) + " (" + nombreMetodo(d.metodo) + ")." : "No hay que devolver dinero: baja lo que el cliente debe.", "Registrar"))) return false;
      }
      await guardar({ articulos: m.articulos, movimientos: m.movimientos, ventas: [nueva], dinero, forros: d.alStock && !cambio ? volverForros(cuales) : [] });
      refrescar();
      mostrarAviso(cambio ? "Cambio registrado" : "Devolucion registrada");
      if (algunaComisionPagada(v)) await avisar("La comision de esta venta ya estaba pagada. Revisa si debes descontarla.");
    },
  });
  f.form.addEventListener("input", calcular);
  accion.addEventListener("change", calcular);
  calcular();
}
// Lo devuelto queda como credito y lo que se lleva sale en una factura nueva. Todo se guarda junto.
async function cambiarPorOtro({ v, items, stock, cuales, d, nombre, lineas }) {
  const credito = sumar(cuales, (x) => x.i.precio * x.cant);
  const detalle = cuales.map((x) => x.cant + " x " + x.i.nombre).join(", ");
  const quien = vendedores().includes(usuarioNombre()) ? usuarioNombre() : v.vendedor;
  const { venta, cambios } = armarVenta({ lineas, cliente: v.cliente || "", vendedor: quien, metodo: d.metodo, extra: { cambioDe: v.id, credito }, stockExtra: stock.map((s) => ({ ...s, motivo: "Cambio de producto, " + nombre })) });
  const dif = r2(venta.total - credito);
  if (!(await confirmar(dif > 0 ? "El cliente paga la diferencia: " + moneda(dif) + " (" + nombreMetodo(d.metodo) + ")." : dif < 0 ? "Se le devuelven al cliente " + moneda(-dif) + " (" + nombreMetodo(d.metodo) + ")." : "Los dos valen lo mismo: no hay que cobrar ni devolver.", "Registrar cambio"))) return false;
  const texto = "Cambio por " + venta.items.map((i) => i.cantidad + " x " + i.nombre).join(", ") + " (factura " + numeroFactura(venta) + ")";
  const vieja = { ...v, items, devoluciones: [...(v.devoluciones || []), { fecha: ahoraISO(), monto: credito, reembolso: credito, metodo: d.metodo, motivo: d.motivo, detalle }], historial: [...(v.historial || []), { fecha: ahoraISO(), texto: texto + ". " + d.motivo }] };
  await guardar({ ...cambios, ventas: [vieja, venta], dinero: [anotarDinero("devolucion", -credito, d.metodo, nombre + ": cambio de producto", { ref: v.id, partes: pesosItems(v, cuales) }), ...cambios.dinero], forros: d.alStock ? volverForros(cuales) : [] });
  refrescar();
  mostrarAviso("Cambio registrado");
  if (algunaComisionPagada(v)) await avisar("La comision de la venta anterior ya estaba pagada. Revisa si debes descontarla.");
  verReciboVenta(venta);
}

// ----- Pagos pendientes (ventas fiadas y reparaciones entregadas sin pagar) -----
VISTAS.pendientes = {
  titulo: "Pagos pendientes", ico: "alerta", permiso: "ventas",
  dibujar(cont) {
    const texto = h("input", { type: "search", placeholder: "Buscar cliente", "aria-label": "Buscar cliente" });
    const total = h("div", { clase: "datos" });
    const caja = h("div", { clase: "lista" });
    const pintar = () => {
      const todas = deudas();
      total.replaceChildren(dato("Te deben", moneda(sumar(todas, (d) => d.saldo)), "ambar"), dato("Cuentas", String(todas.length)));
      listaPorPartes(caja, todas.filter((d) => coincide(texto.value, d.cliente, d.texto)), (d) => {
        const tel = d.ref.telefono || buscar("clientes", d.clienteId)?.telefono;
        return h("article", { clase: "ficha" },
          h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, d.cliente), h("small", null, formatoDia(d.fecha) + ", hace " + plural(diasDesde(d.fecha), "dia", "dias"))), h("strong", { clase: "monto malo" }, moneda(d.saldo))),
          h("small", null, d.texto),
          h("progress", { max: d.total, value: r2(d.total - d.saldo), "aria-label": "Pagado" }), h("small", null, "Pagado " + moneda(r2(d.total - d.saldo)) + " de " + moneda(d.total)),
          h("div", { clase: "acciones" }, boton("Abonar", "", () => abonar(d)),
            tel && boton("Recordar por WhatsApp", "secundario", () => abrirWhatsApp(tel, llenarPlantilla(cfg.plantillas.cobro, { cliente: d.cliente, negocio: cfg.negocio.nombre, saldo: moneda(d.saldo) }))),
            boton("Ver", "secundario", () => (d.tipo === "venta" ? verReciboVenta(d.ref) : (location.hash = "#/reparaciones/" + d.ref.id)))));
      }, "Nadie te debe nada por ahora.");
    };
    texto.addEventListener("input", esperar(pintar));
    agregar(cont, total, h("div", { clase: "buscar" }, texto), caja);
    pintar();
    return pintar;
  },
};

function abonar(d) {
  formulario({
    titulo: "Pago de " + d.cliente, guardar: "Registrar pago", ancho: "chica",
    campos: [campo("Cuanto paga", entradaDinero("monto", d.monto || d.saldo, { required: true, min: 0.01, max: d.saldo }), "Debe " + moneda(d.saldo)), campo("Forma de pago", lista("metodo", metodos()))],
    async alGuardar(x) {
      const monto = r2(numero(x.monto));
      const tabla = d.tipo === "venta" ? "ventas" : "ordenes";
      const actual = buscar(tabla, d.ref.id);
      const saldo = d.tipo === "venta" ? saldoVenta(actual) : saldoOrden(actual);
      if (!(monto > 0) || monto > saldo) { await avisar("Escribe un monto entre 0.01 y " + moneda(saldo) + "."); return false; }
      const pago = { fecha: ahoraISO(), monto, metodo: x.metodo };
      const lugar = d.tipo === "venta" ? "abonos" : "pagos";
      const nueva = { ...actual, [lugar]: [...(actual[lugar] || []), pago] };
      if (monto === saldo) nueva.fechaPagado = pago.fecha; // la comision cuenta al terminar de pagar
      await guardar({ [tabla]: [nueva], dinero: [anotarDinero(d.tipo === "venta" ? "abono" : "reparacion", monto, x.metodo, (d.tipo === "venta" ? "Abono factura " + (actual.numero ? numeroFactura(actual) : "") : "Pago " + folio(actual)) + " de " + (d.cliente || "cliente"), { ref: actual.id })] });
      refrescar();
      mostrarAviso("Pago registrado");
    },
  });
}

// ----- Comisiones: un porcentaje de la ganancia, por persona y por mes -----
let mesComision = "";
function lineasComision(mes) { // sin mes: todas
  const lineas = [];
  for (const v of db.ventas) {
    const cuando = v.fechaPagado || v.fecha;
    if (v.anulada || (v.fiado && !v.fechaPagado) || (mes && fechaLocal(cuando).slice(0, 7) !== mes)) continue;
    v.items.forEach((i, n) => {
      const c = comisionItem(v, i);
      if (!c || c.pct === 0) return; // una pieza vendida sin instalar no da comision
      lineas.push({ tabla: "ventas", ref: v, area: areaItem(v, i), mes: fechaLocal(cuando).slice(0, 7), fecha: v.fecha, pagada: itemPagado(v, i), texto: i.cantidad + " x " + i.nombre, ...c,
        ...(i.tecnico ? { persona: i.tecnico, item: n, texto: "Instalacion: " + i.cantidad + " x " + i.nombre } : { persona: v.vendedor || "Sin vendedor" }) });
    });
  }
  for (const o of db.ordenes) {
    if (o.estado !== "entregado" || !o.tecnico || !o.tecnicoPct || saldoOrden(o) > 0 || (mes && fechaLocal(o.fechaPagado || o.fechaEntrega).slice(0, 7) !== mes)) continue;
    lineas.push({ tabla: "ordenes", ref: o, mes: fechaLocal(o.fechaPagado || o.fechaEntrega).slice(0, 7), pagada: o.comisionPagada, fecha: o.fechaEntrega, persona: o.tecnico, texto: folio(o) + " " + equipoTexto(o), pct: o.tecnicoPct, ganancia: gananciaOrden(o), comision: comisionOrden(o) });
  }
  return lineas.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}

// ----- Pagos redondos: se paga de 10 en 10 (Ajustes, Comisiones) y lo que sobra queda guardado para el proximo pago -----
// Cada pago guarda en "dinero" cuanto se habia ganado y cuanto se entrego. La diferencia es lo guardado: se suma, asi dos equipos no se pisan.
const guardadoComision = (persona, desde = () => true) => sumar(db.dinero.filter((d) => d.tipo === "comision" && typeof d.ganado === "number" && (!persona || d.persona === persona) && desde(d)), (d) => d.ganado - d.pagado);
const redondearPago = (n) => { const m = cfg.comision.multiplo; return m > 0 ? r2(Math.max(0, Math.floor(r2(n) / m) * m)) : r2(Math.max(0, n)); };

VISTAS.comisiones = {
  titulo: "Comisiones", ico: "comisiones", permiso: "comisiones",
  dibujar(cont) {
    mesComision = mesComision || fechaLocal().slice(0, 7);
    const mes = h("input", { type: "month", value: mesComision, "aria-label": "Mes" });
    const caja = h("div", { clase: "lista" }), totales = h("div", { clase: "apilado" });
    const pintar = () => {
      const todas = lineasComision(mesComision);
      rellenar(totales, totalesComision(todas, mesComision));
      const personas = [...new Set([...db.equipo.filter((e) => e.activo !== false).map((e) => e.nombre), ...todas.map((l) => l.persona)])];
      caja.replaceChildren(...personas.map((p) => {
        const suyas = todas.filter((l) => l.persona === p);
        const pendientes = suyas.filter((l) => !l.pagada);
        const nuevo = sumar(pendientes, (l) => l.comision), guardado = guardadoComision(p), porPagar = r2(nuevo + guardado), redondo = redondearPago(porPagar), queda = r2(porPagar - redondo);
        return h("article", { clase: "ficha" },
          h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, p), h("small", null, "Pagada " + moneda(sumar(suyas, (l) => (l.pagada ? l.comision : 0))))),
            h("div", { clase: "derecha" }, h("strong", { clase: "monto" }, moneda(porPagar)), h("small", null, "por pagar"))),
          guardado !== 0 && h("small", null, "Incluye " + moneda(guardado) + " que quedaron del pago anterior."),
          suyas.length > 0 && h("details", null, h("summary", null, "Ver detalle (" + suyas.length + ")"), h("ul", null, suyas.map((l) => h("li", null,
            formatoDia(l.fecha) + ": " + l.texto + ". Ganancia " + moneda(l.ganancia) + ", " + l.pct + "% = " + moneda(l.comision) + (l.pagada ? " (pagada)" : ""))))),
          porPagar > 0 && queda > 0 && h("small", null, redondo > 0 ? "Se pagan " + moneda(redondo) + " y quedan " + moneda(queda) + " para el proximo pago." : "Se paga al llegar a " + moneda(cfg.comision.multiplo) + "."),
          redondo > 0 && boton("Pagar " + moneda(redondo), "secundario", () => pagarComision(p, pendientes, nuevo, redondo)));
      }));
      if (personas.length === 0) caja.append(h("p", { clase: "vacio" }, "Agrega vendedores y tecnicos en Ajustes, Equipo."));
    };
    mes.addEventListener("change", () => { mesComision = mes.value || fechaLocal().slice(0, 7); pintar(); });
    agregar(cont, h("div", { clase: "filtros" }, mes), totales,
      h("p", { clase: "nota" }, "Porcentajes para lo nuevo: accesorios " + cfg.comision.telefonos + "% y telefonos " + cfg.comision.celulares + "% para el vendedor; instalaciones y reparaciones " + cfg.comision.instalacion + "% para el tecnico. Se cambian en Ajustes."), caja);
    pintar();
    return pintar;
  },
};

// Las instalaciones y reparaciones son del taller; los telefonos llevan su cuenta, y lo demas es de la venta de accesorios
const delTaller = (l) => l.item !== undefined || l.tabla === "ordenes";
const deTelefonos = (l) => !delTaller(l) && l.area === "celulares";
const deAccesorios = (l) => !delTaller(l) && !deTelefonos(l);
const nombreMes = (m) => new Date(m + "-15T12:00:00").toLocaleDateString("es-DO", { month: "long", year: "numeric" });
function totalesComision(lineas, mes) {
  const suma = (l) => sumar(l, (x) => x.comision);
  const pagadas = lineas.filter((l) => l.pagada), todas = lineasComision();
  const enElMes = todas.filter((l) => typeof l.pagada === "string" && l.pagada && fechaLocal(l.pagada).slice(0, 7) === mes);
  const meses = [...new Set(todas.map((l) => l.mes))].sort().reverse().slice(0, 12);
  return [
    h("h2", null, "Comisiones de " + nombreMes(mes)),
    h("div", { clase: "datos" }, dato("Total del mes", moneda(suma(lineas))), dato("Ya pagado", moneda(suma(pagadas)), "bueno"), dato("Falta por pagar", moneda(r2(suma(lineas) - suma(pagadas))), lineas.length > pagadas.length ? "ambar" : ""),
      dato("Por ventas", moneda(suma(lineas.filter(deAccesorios)))), dato("Por telefonos", moneda(suma(lineas.filter(deTelefonos)))), dato("Por reparaciones", moneda(suma(lineas.filter(delTaller))))),
    h("p", { clase: "nota" }, "Dinero entregado en comisiones durante " + nombreMes(mes) + ": " + moneda(r2(suma(enElMes) - guardadoComision("", (d) => fechaLocal(d.fecha).slice(0, 7) === mes))) + " (cuenta tambien lo que era de meses anteriores)."),
    meses.length > 1 && h("details", { clase: "mas-datos" }, h("summary", null, "Total por mes"), h("div", { clase: "cuentas" }, meses.map((m) => { const l = todas.filter((x) => x.mes === m), falta = suma(l.filter((x) => !x.pagada)); return h("p", null, nombreMes(m) + (falta ? " (faltan " + moneda(falta) + ")" : ""), h("b", null, moneda(suma(l)))); }))),
  ];
}

// Pregunta con que se paga. Devuelve el metodo, o null si se cancela
function elegirMetodo(titulo, texto, otras = []) {
  const cual = lista("metodo", metodos(), "efectivo");
  return preguntar(titulo, [h("p", { clase: "texto" }, texto), campo("Se paga con", cual)], [["Pagar", "", () => cual.value], ...otras, ["Cancelar", "secundario", null]]);
}
// Cada bolsillo paga lo suyo: la comision de accesorios sale de la caja, la de telefonos de su dinero, y la de instalar o reparar del de reparaciones
// ganado: lo de ahora. monto: lo que se entrega, ya redondo (puede incluir lo guardado del pago anterior)
async function pagarComision(persona, pendientes, ganado, monto) {
  const suma = (cuales) => sumar(pendientes.filter(cuales), (l) => l.comision), taller = suma(delTaller), telefonos = suma(deTelefonos), venta = r2(ganado - taller - telefonos), t = turnoAbierto();
  const queda = r2(ganado + guardadoComision(persona) - monto);
  const partes = repartir(monto, ganado > 0 ? { ventas: venta, celulares: telefonos, reparaciones: taller } : { ventas: 1 });  const con = Object.keys(partes).filter((a) => partes[a] > 0);
  const donde = { ventas: "de la caja", celulares: "de telefonos", reparaciones: "de reparaciones" };
  const opciones = [...(con.length > 1 ? [["partes", "Efectivo: " + con.map((a) => moneda(partes[a]) + " " + donde[a]).join(con.length > 2 ? ", " : " y ")]] : []),
    ["ventas", "Efectivo de la caja (accesorios)"], ["celulares", "Efectivo de telefonos (aparte)"], ["reparaciones", "Efectivo de reparaciones (aparte)"], ...metodos().filter(([m]) => m !== "efectivo")];
  const cual = lista("origen", opciones, con.length > 1 ? "partes" : con[0] || "ventas");
  const como = await preguntar("Pagar " + moneda(monto) + " a " + persona, [campo("De donde sale el dinero", cual, t ? "En la caja hay " + moneda(efectivoEsperado(t)) + " en efectivo. Lo que salga de ahi se descuenta solo del cierre." : "La caja no esta abierta."),
    h("p", { clase: "nota" }, "Por ventas " + moneda(venta) + ", por telefonos " + moneda(telefonos) + ", por instalar o reparar " + moneda(taller) + "."),
    queda > 0 && h("p", { clase: "nota" }, "Pago redondo: los " + moneda(queda) + " que sobran quedan guardados para el proximo pago de " + persona + ".")],
  [["Pagar", "", () => cual.value], ["Ya se pago aparte, solo marcar", "secundario", "marcar"], ["Cancelar", "secundario", null]]);
  if (!como) return;
  const deUno = como in partes, enEfectivo = deUno || como === "partes";
  const cuenta = { persona, ganado, pagado: monto };
  // Pagada aparte: no mueve dinero, pero deja anotado lo que sobro
  const pago = como === "marcar" ? anotarDinero("comision", 0, "interno", "Comision de " + persona + ", pagada aparte: " + moneda(monto), { ...cuenta, turnoId: null, area: "general" })
    : anotarDinero("comision", -monto, enEfectivo ? "efectivo" : como, "Comision de " + persona, { ...cuenta, ...(deUno ? { area: como } : { partes }) });
  if (como !== "marcar" && enEfectivo) {
    const sale = r2(-parteCaja(t)(pago));
    if (!t && sale > 0 && !(await confirmar("La caja no esta abierta: este pago no se descontara de ningun cierre. Lo mejor es abrir la caja primero.", "Pagar igual"))) return;
    if (t && sale > efectivoEsperado(t) && !(await confirmar("En la caja solo hay " + moneda(efectivoEsperado(t)) + " y se van a sacar " + moneda(sale) + ".", "Pagar igual"))) return;
  }
  const fecha = ahoraISO();
  const cambios = {};
  // Se marca solo lo de esta persona: en una misma venta puede ganar el vendedor y tambien el tecnico
  const copias = new Map();
  for (const l of pendientes) {
    let r = copias.get(l.ref.id);
    if (!r) {
      copias.set(l.ref.id, r = { ...(buscar(l.tabla, l.ref.id) || l.ref) });
      (cambios[l.tabla] ||= []).push(r);
    }
    if (l.item === undefined) r.comisionPagada = fecha;
    else r.items = r.items.map((i, n) => (n === l.item ? { ...i, comisionPagada: fecha } : i));
  }
  cambios.dinero = [pago];
  await guardar(cambios);
  refrescar();
  mostrarAviso("Comision pagada: " + moneda(monto) + (queda > 0 ? ". Quedan " + moneda(queda) + " para el proximo" : ""));
}
