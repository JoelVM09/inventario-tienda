// ===== 18. CORREGIR LO YA REGISTRADO: movimientos de dinero, vendedor, garantias. Y con cual WhatsApp se escribe =====

// ----- Editar un movimiento de dinero -----
// Estos se anotan a mano y se pueden cambiar completos. Los demas nacen de una venta, una orden o una compra: su monto lo manda ese documento.
const MOVIMIENTOS_LIBRES = ["gasto", "entrada", "retiro"];
const yaCerro = (d) => !!d.turnoId && !!buscar("turnos", d.turnoId)?.cierre;

// La forma de pago tambien esta escrita en la venta o en la orden. Devuelve lo que hay que cambiar alli, o null si no se encuentra el pago.
function cambiarPagoDeOrigen(d, metodo) {
  const v = d.ref && buscar("ventas", d.ref), o = d.ref && buscar("ordenes", d.ref);
  const enLista = (tabla, r, cual, monto) => {
    const n = (r[cual] || []).findIndex((x) => Math.abs(Date.parse(x.fecha) - Date.parse(d.fecha)) < 5000 && (x.metodo || "efectivo") === d.metodo && r2(monto(x)) === d.monto);
    return n < 0 ? null : { [tabla]: [{ ...r, [cual]: r[cual].map((x, i) => (i === n ? { ...x, metodo } : x)) }] };
  };
  if (v && d.tipo === "venta" && !v.fiado) {
    const { recibido, devuelta, ...sinDevuelta } = v; // "recibido" y "devuelta" solo tienen sentido en efectivo
    return { ventas: [{ ...(metodo === "efectivo" ? v : sinDevuelta), metodo }] };
  }
  if (v && (d.tipo === "venta" || d.tipo === "abono")) return enLista("ventas", v, "abonos", (x) => x.monto);
  if (v && d.tipo === "correccion") return enLista("ventas", v, v.fiado ? "abonos" : "ajustes", (x) => x.monto);
  if (v && d.tipo === "devolucion") return enLista("ventas", v, "devoluciones", (x) => -x.reembolso);
  if (o && (d.tipo === "reparacion" || d.tipo === "devolucion")) return enLista("ordenes", o, "pagos", (x) => x.monto);
  return {};
}
// Lo que le falta a esta persona para cambiar la forma de pago, o "" si puede (la nube revisa lo mismo)
function faltaParaMetodo(d) {
  const v = d.ref && buscar("ventas", d.ref), o = d.ref && buscar("ordenes", d.ref);
  if (v && (d.tipo === "correccion" || (d.tipo === "venta" && !v.fiado)) && !esDueno()) return "La forma de pago de una venta solo la cambia el dueño.";
  if ((v && !puede("ventas")) || (o && !puede(["reparaciones", "ventas"]))) return "No tienes permiso para cambiar la forma de pago de este documento.";
  return "";
}
function editarMovimiento(d) {
  d = buscar("dinero", d.id);
  if (!d || d.anulado) return;
  const libre = MOVIMIENTOS_LIBRES.includes(d.tipo), cerrado = yaCerro(d), falta = cerrado ? "La caja de este movimiento ya se cerro: solo se cambia el detalle, para que ese cierre siga cuadrando." : faltaParaMetodo(d);
  const conArea = !cerrado && (libre || d.tipo === "comision"), area0 = d.partes ? "" : d.area || "general";
  const opciones = metodos();
  if (!opciones.some((m) => m[0] === d.metodo)) opciones.push([d.metodo, nombreMetodo(d.metodo)]); // un banco que ya no esta en la lista
  formulario({
    titulo: "Editar " + TIPOS_DINERO[d.tipo].toLowerCase(), ancho: "chica",
    campos: [
      libre && !cerrado ? campo("Monto", entradaDinero("monto", Math.abs(d.monto), { required: true, min: 0.01 })) : h("p", { clase: "texto" }, "Monto: ", h("b", null, moneda(d.monto)), !libre && ". Sale de su documento: para cambiarlo, corrige la venta, la reparacion o la compra."),
      falta && h("p", { clase: "nota-aviso" }, icono("alerta"), falta),
      !falta && campo("Forma de pago", lista("metodo", opciones, d.metodo)),
      conArea && campo("De que dinero es", lista("area", [...(d.partes ? [["", "Como esta: cada parte paga lo suyo"]] : []), ...Object.entries(AREAS)], area0), TEXTO_AREAS),
      d.tipo === "gasto" && campo("Categoria", lista("categoria", [...new Set([...cfg.categoriasGasto, d.categoria].filter(Boolean))], d.categoria)),
      campo("Detalle", entrada("detalle", d.detalle, { maxlength: 200 })),
    ],
    async alGuardar(x) {
      const actual = buscar("dinero", d.id);
      if (!actual || actual.anulado) { await avisar("Este movimiento ya se anulo en otro equipo."); return; }
      if (!cerrado && yaCerro(actual)) { await avisar("La caja de este movimiento se acaba de cerrar. Abre la ventana otra vez."); return; }
      const nuevo = { ...actual, detalle: x.detalle }, que = [];
      if (x.monto !== undefined) {
        nuevo.monto = r2(numero(x.monto)) * (d.monto < 0 ? -1 : 1);
        if (nuevo.monto !== actual.monto) que.push("monto de " + moneda(actual.monto) + " a " + moneda(nuevo.monto));
      }
      if (x.metodo && x.metodo !== actual.metodo) { nuevo.metodo = x.metodo; que.push("de " + nombreMetodo(actual.metodo) + " a " + nombreMetodo(x.metodo)); }
      if (x.area && (actual.partes || x.area !== (actual.area || "general"))) { nuevo.area = x.area; delete nuevo.partes; que.push("ahora es de " + AREAS[x.area]); }
      if (x.categoria && x.categoria !== actual.categoria) { nuevo.categoria = x.categoria; que.push("categoria " + x.categoria); }
      if (x.detalle !== (actual.detalle || "")) que.push("detalle, antes: " + (actual.detalle || "vacio"));
      if (que.length === 0) return;
      const origen = nuevo.metodo !== actual.metodo ? cambiarPagoDeOrigen(actual, nuevo.metodo) : {};
      if (!origen) { await avisar("No se encontro este pago dentro de su venta u orden, asi que no se puede cambiar la forma de pago. No se hizo ningun cambio."); return false; }
      nuevo.ediciones = [...(actual.ediciones || []), { fecha: ahoraISO(), usuario: usuarioNombre(), texto: que.join(", ") }];
      await guardar({ dinero: [nuevo], ...origen });
      refrescar();
      mostrarAviso("Movimiento corregido");
    },
  });
}

// ----- Cambiar el vendedor de una venta hecha (solo el dueño: mueve la comision de una persona a otra) -----
async function cambiarVendedor(v) {
  v = buscar("ventas", v.id);
  const otros = vendedores().filter((n) => n !== v.vendedor);
  if (otros.length === 0) return avisar("No hay otro vendedor. Agregalo en Ajustes, Equipo y permisos.");
  formulario({
    titulo: "Cambiar vendedor", ancho: "chica",
    campos: [h("p", { clase: "texto" }, (v.numero ? "Factura " + numeroFactura(v) : "Venta del " + formatoDia(v.fecha)) + ". Ahora esta a nombre de ", h("b", null, v.vendedor || "nadie"), "."),
      campo("La hizo", lista("vendedor", otros)),
      v.comisionPagada && campo("La comision de esta venta ya se pago" + (v.vendedor ? " a " + v.vendedor : ""), lista("comision", [["deber", "Quedarsela debiendo al nuevo vendedor"], ["dejar", "Dejarla como pagada"]]), "El dinero que ya se entrego no se mueve solo: arreglenlo entre ustedes.")],
    async alGuardar(d) {
      const actual = buscar("ventas", v.id);
      await guardar({ ventas: [conHistorial(actual, "Vendedor: de " + (actual.vendedor || "nadie") + " a " + d.vendedor, { vendedor: d.vendedor, ...(d.comision === "deber" && { comisionPagada: "" }) })] });
      refrescar();
      mostrarAviso("Venta a nombre de " + d.vendedor);
    },
  });
}

// ----- Cambiar los dias de garantia de lo ya vendido o entregado -----
const leerDias = (x) => Math.max(0, Math.round(numero(x)));
function campoDias(name, valor, hasta) {
  const caja = entradaEntero(name, valor, { max: 3650 }), nota = h("small");
  const ver = () => { const n = leerDias(caja.value); nota.textContent = n ? "Hasta el " + formatoDia(hasta(n)) : "Sin garantia"; };
  caja.addEventListener("input", ver);
  ver();
  return h("span", { clase: "campo-dias" }, caja, nota);
}
function editarGarantiaVenta(v) {
  v = buscar("ventas", v.id);
  // un accesorio que se corrige pasa a contar sin domingos; los celulares y las piezas cuentan todos los dias
  const conDias = (i, dias) => { const { garantiaDias, sinDomingos, ...r } = i; return dias ? { ...r, garantiaDias: dias, ...(i.inventario !== "piezas" && v.inventario !== "piezas" && !esCelular(i) && { sinDomingos: true }) } : r; };
  formulario({
    titulo: "Garantia de la venta", ancho: "chica",
    campos: [h("p", { clase: "nota" }, "Dias desde el " + formatoDia(v.fecha) + ". En los accesorios los domingos no cuentan. En 0, sin garantia."),
      v.items.map((i, n) => h("div", { clase: "renglon" }, h("span", null, i.cantidad + " x " + i.nombre), campoDias("g" + n, i.garantiaDias || 0, (x) => garantiaHasta(v, conDias(i, x)))))],
    async alGuardar(d) {
      const actual = buscar("ventas", v.id), que = [];
      const items = actual.items.map((i, n) => {
        const dias = leerDias(d["g" + n]);
        if (dias === (i.garantiaDias || 0)) return i;
        que.push(i.nombre + " de " + (i.garantiaDias || 0) + " a " + plural(dias, "dia", "dias"));
        return conDias(i, dias);
      });
      if (que.length === 0) return;
      await guardar({ ventas: [conHistorial(actual, "Garantia: " + que.join(", "), { items })] });
      refrescar();
      mostrarAviso("Garantia cambiada");
    },
  });
}
function editarGarantiaOrden(o) {
  o = buscar("ordenes", o.id);
  const trabajos = trabajosOrden(o);
  formulario({
    titulo: "Garantia de " + folio(o), ancho: "chica",
    campos: [h("p", { clase: "nota" }, "Dias desde la entrega, el " + formatoDia(o.fechaEntrega) + ". En 0, sin garantia."),
      trabajos.map((t, n) => h("div", { clase: "renglon" }, h("span", null, t.servicio || "Reparacion", h("small", null, t.falla)), campoDias("g" + n, t.garantiaDias || 0, (x) => sumarDias(o.fechaEntrega, x))))],
    async alGuardar(d) {
      const actual = buscar("ordenes", o.id), que = [];
      const nuevos = trabajosOrden(actual).map((t, n) => {
        const dias = leerDias(d["g" + n]);
        if (dias !== (t.garantiaDias || 0)) que.push((t.servicio || "Reparacion") + " de " + (t.garantiaDias || 0) + " a " + plural(dias, "dia", "dias"));
        return { ...t, garantiaDias: dias };
      });
      if (que.length === 0) return;
      await guardar({ ordenes: [conHistorial(actual, "Garantia: " + que.join(", "), { trabajos: nuevos, garantiaDias: Math.max(...nuevos.map((t) => t.garantiaDias)) })] });
      refrescar();
      mostrarAviso("Garantia cambiada");
    },
  });
}

// ----- WhatsApp o WhatsApp Business -----
// Solo Android deja escoger la app desde una pagina. En iPhone y computadora se abre la que el aparato tenga puesta.
const APPS_WHATSAPP = [["com.whatsapp", "WhatsApp"], ["com.whatsapp.w4b", "WhatsApp Business"], ["telefono", "La que decida el telefono"]];
const esAndroid = () => /android/i.test(navigator.userAgent);
// Devuelve la app a usar, "" para el enlace normal, o null si se cancela. Se recuerda en cada aparato, no en la nube.
async function cualWhatsApp() {
  if (!esAndroid()) return "";
  let app = localStorage.getItem("vm_whatsapp");
  if (!APPS_WHATSAPP.some((x) => x[0] === app)) {
    const siempre = marca("siempre", "Usar siempre esta en este equipo", false);
    app = await preguntar("Con cual WhatsApp?", h("div", { clase: "campo" }, siempre, h("small", null, "Lo puedes cambiar en el menu Mas, WhatsApp.")), [...APPS_WHATSAPP.map(([id, n]) => [n, "secundario", id]), ["Cancelar", "enlace", null]]);
    if (!app) return null;
    if (siempre.querySelector("input").checked) localStorage.setItem("vm_whatsapp", app);
  }
  return app === "telefono" ? "" : app;
}
function elegirWhatsApp() {
  formulario({
    titulo: "Con cual WhatsApp se escribe", ancho: "chica",
    campos: esAndroid() ? [campo("En este equipo", lista("app", [["", "Preguntar cada vez"], ...APPS_WHATSAPP], localStorage.getItem("vm_whatsapp") || ""), "Cada telefono guarda la suya.")]
      : [h("p", { clase: "texto" }, "En iPhone y en computadora la pagina no puede escoger: se abre el WhatsApp que el aparato tenga puesto. En un telefono Android si puedes elegir entre WhatsApp y WhatsApp Business.")],
    async alGuardar(d) {
      if (d.app) localStorage.setItem("vm_whatsapp", d.app); else if (d.app === "") localStorage.removeItem("vm_whatsapp");
    },
  });
}
