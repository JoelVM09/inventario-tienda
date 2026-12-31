// ===== 22. FACTURAS: editar una venta hecha, buscar un cliente registrado, y mandar el recibo en foto o PDF =====

// ----- Buscar un cliente registrado -----
function elegirCliente() {
  return new Promise((resolver) => {
    let elegido = null;
    const texto = h("input", { type: "search", placeholder: "Nombre, telefono o cedula", "aria-label": "Buscar cliente" }), caja = h("div", { clase: "lista" });
    const tomar = (c) => { elegido = c; v.cerrar(); }, puntos = cfg.puntos.activo ? todosLosPuntos() : null;
    const pintar = () => {
      const digitos = texto.value.replace(/\D/g, ""); // 809-555 encuentra 8095551234
      listaPorPartes(caja, db.clientes.filter((c) => coincide(texto.value, c.nombre, c.telefono || "", c.cedula || "", c.etiquetas || "") || (digitos.length > 3 && String(c.telefono || "").replace(/\D/g, "").includes(digitos))).sort(porNombre),
        (c) => h("button", { type: "button", clase: "fila-elegir", onclick: () => tomar(c) }, h("span", null, h("strong", null, c.nombre), h("small", null, c.telefono || "Sin telefono")), puntos && pastillaPuntos(puntos.get(c.id)?.total || 0), icono("flecha")), "Ningun cliente coincide.", 25);
    };
    const v = ventana({ titulo: "Buscar cliente", alCerrar: () => resolver(elegido), cuerpo: h("div", { clase: "apilado" }, texto, caja,
      puede("clientes") && boton("+ Nuevo cliente", "secundario", async () => { const c = await editarCliente(null, /\d{4}/.test(texto.value) ? { telefono: texto.value } : { nombre: texto.value }); if (c) tomar(c); })) });
    texto.addEventListener("input", esperar(pintar));
    pintar();
    texto.focus();
  });
}

// ----- Editar una factura (solo el dueño) -----
// La factura conserva su numero y su fecha. Lo que cambia de dinero se anota HOY como "correccion", y lo que se quita vuelve al inventario.
// Un cierre de caja ya hecho nunca se toca.
const pesosVenta = (v, items = v.items) => pesosItems(v, items.map((i) => ({ i, cant: i.cantidad })));
const textoItems = (items) => items.map((i) => i.cantidad + " x " + i.nombre + " a " + moneda(i.precio)).join(", ");

// Rebaja repartida entre todo, en proporcion. Los centavos que sobren van a un articulo de una sola unidad.
function repartirDescuento(items, descuento) {
  const total = sumar(items, (i) => i.precio * i.cantidad);
  if (!(descuento > 0) || !(total > 0)) return items;
  const meta = r2(Math.max(0, total - descuento));
  const nuevos = items.map((i) => ({ ...i, precio: r2((i.precio * meta) / total) }));
  const resto = r2(meta - sumar(nuevos, (i) => i.precio * i.cantidad)), uno = nuevos.find((i) => i.cantidad === 1 && i.precio + resto >= 0);
  if (resto && uno) uno.precio = r2(uno.precio + resto);
  return nuevos;
}
const ponerPrecio = (i, precio) => { // el precio de lista no baja: asi el recibo enseña la rebaja
  if (precio === i.precio) return i;
  const precioLista = Math.max(i.precioLista ?? i.precio, precio);
  return { ...i, precio, precioLista, rebaja: r2(precioLista - precio) };
};

// Todo lo que cambia al pasar una venta de sus articulos de antes a los nuevos, SIN guardarlo
function corregirVenta(v, items, { cliente = v.cliente || "", metodo, motivo = "" }) {
  const total = sumar(items, (i) => i.precio * i.cantidad), fecha = ahoraISO(), numero = "Factura " + numeroFactura(v);
  // Inventario: solo la diferencia de cada articulo
  const neto = new Map();
  const de = (i) => { if (!neto.has(i.id)) neto.set(i.id, { id: i.id, nombre: i.nombre, cantidad: 0, quitar: [], poner: [] }); return neto.get(i.id); };
  for (const i of v.items) { const x = de(i); x.cantidad += i.cantidad; for (const imei of i.imeis || []) x.poner.push(telefonoVendido(i, imei)); }
  for (const i of items) { const x = de(i); x.cantidad -= i.cantidad; for (const imei of i.imeis || []) { const n = x.poner.findIndex((t) => t.imei === imei); if (n >= 0) x.poner.splice(n, 1); else x.quitar.push(imei); } }
  const m = moverStock([...neto.values()].filter((x) => x.cantidad !== 0 || x.poner.length || x.quitar.length), "Factura editada, " + numeroFactura(v));
  // Las fotos de forros que ya no van vuelven a la biblioteca
  const forros = volverForros(v.items.filter((i) => i.forro).map((i) => ({ i, cant: i.cantidad - sumar(items.filter((x) => x.forro === i.forro), (x) => x.cantidad) })));

  const ficha = buscarCliente(cliente);
  const nueva = { ...v, items, total, cliente, clienteId: ficha?.id || (cliente === (v.cliente || "") ? v.clienteId || "" : ""),
    historial: [...(v.historial || []), { fecha, usuario: usuarioNombre(), texto: "Factura editada. Antes: " + textoItems(v.items) + ", total " + moneda(v.total) + (cliente !== (v.cliente || "") ? ", cliente " + (v.cliente || "Consumidor final") : "") + ". Ahora: total " + moneda(total) + (motivo ? ". " + motivo : "") }] };
  if (cfg.puntos.activo && ficha && !v.puntosCada) nueva.puntosCada = cfg.puntos.porCada;
  if (total !== v.total) { delete nueva.recibido; delete nueva.devuelta; }

  const antes = pesosVenta(v), ahora = pesosVenta(v, items), dinero = [];
  const anotar = (monto, extra) => { const d = anotarDinero("correccion", monto, metodo, numero + " editada" + (motivo ? ": " + motivo : ""), { ref: v.id, ...extra }); d.id += dinero.length; dinero.push(d); return { fecha: d.fecha, monto: d.monto, metodo: d.metodo }; };
  if (v.fiado) {
    // Fiada: cambia lo que debe. Solo sale dinero si ya habia pagado mas de lo que ahora vale
    const pagado = sumar(v.abonos || [], (a) => a.monto), sobra = r2(pagado - total);
    if (sobra > 0) nueva.abonos = [...(v.abonos || []), anotar(-sobra, { partes: antes })];
    if (saldoVenta(nueva) > 0) delete nueva.fechaPagado; else if (!nueva.fechaPagado) nueva.fechaPagado = fecha;
  } else {
    // Cada area recibe o devuelve lo suyo: cambiar un telefono por un cover saca de Telefonos y entra en Accesorios
    const cambios = Object.keys(AREAS).map((a) => [a, r2((ahora[a] || 0) - (antes[a] || 0))]).filter(([, n]) => n !== 0);
    if (cambios.length) nueva.ajustes = [...(v.ajustes || []), ...cambios.map(([a, n]) => anotar(n, { area: a }))];
  }
  // El dinero que ya estaba anotado se reparte segun la factura: se le deja escrito el reparto de antes para que lo viejo no se mueva
  const mezcla = (p) => Object.keys(p).filter((a) => p[a] > 0).join();
  const fijar = mezcla(antes) === mezcla(ahora) && !mezcla(antes).includes(",") ? [] : db.dinero.filter((d) => d.ref === v.id && !d.partes && !d.area).map((d) => ({ ...d, partes: antes }));
  return { nueva, entra: sumar(dinero, (d) => d.monto), faltantes: m.faltantes, cambios: { articulos: m.articulos, movimientos: m.movimientos, ventas: [nueva], dinero: [...fijar, ...dinero], forros } };
}

function editarFactura(v) {
  v = buscar("ventas", v.id);
  if (!v || v.anulada || !esDueno()) return;
  if (v.devoluciones?.length || v.items.some((i) => i.devueltas || i.cambios)) return avisar("Esta factura ya tiene una devolucion o un cambio, por eso no se puede editar. Usa Devolucion o cambio, o anulala y hazla otra vez.");
  const filas = v.items.map((i) => ({ viejo: i, id: i.id, nombre: i.nombre, cantidad: i.cantidad, precio: i.precio, imeis: i.imeis }));
  const caja = h("div", { clase: "lista" }), cuenta = h("p", { clase: "devuelta", role: "status" });
  const descuento = entradaDinero("descuento", "", { placeholder: "0", oninput: () => calcular() });
  const cliente = entrada("cliente", v.cliente, { maxlength: 60, list: "clientes-factura", placeholder: "Consumidor final", disabled: v.puntosUsados > 0 });
  const metodo = lista("metodo", metodos(), v.metodo || "efectivo");
  const armar = () => repartirDescuento(filas.map((f) => ({ f, cantidad: f.cantidad, precio: f.precio })), r2(numero(descuento.value)));
  const calcular = () => {
    const total = sumar(armar(), (i) => i.precio * i.cantidad), dif = r2(total - v.total), pagado = sumar(v.abonos || [], (a) => a.monto);
    cuenta.textContent = "Antes " + moneda(v.total) + ", ahora " + moneda(total) + ". " + (v.fiado ? (pagado > total ? "Se le devuelven " + moneda(r2(pagado - total)) : "Queda debiendo " + moneda(r2(total - pagado)))
      : dif > 0 ? "El cliente paga " + moneda(dif) : dif < 0 ? "Se le devuelven " + moneda(-dif) : "Sin diferencia de dinero");
  };
  const elegirOtro = (titulo) => elegirParaVender({ titulo, filtro: (a) => !filas.some((f) => f.id === a.id) });
  const avisarCambio = () => caja.dispatchEvent(new Event("input", { bubbles: true }));
  const pintar = () => {
    rellenar(caja, filas.map((f, n) => {
      const pieza = !f.viejo && buscar("articulos", f.id)?.inventario === "piezas";
      return h("div", { clase: "renglon factura-fila" }, h("span", null, f.nombre, h("small", null, [f.viejo?.detalle, f.imeis && "IMEI " + (f.viejo ? imeisVendidos(f.viejo) : textoTelefono(f.telefono)), !f.viejo && "Nuevo en la factura"].filter(Boolean).join(". "))),
        h("label", null, "Cantidad", h("input", { type: "number", min: 1, step: 1, inputmode: "numeric", value: f.cantidad, disabled: !!f.imeis, "aria-label": "Cantidad de " + f.nombre, onchange: (ev) => { f.cantidad = Math.min(f.viejo?.forro ? f.viejo.cantidad : Infinity, Math.max(1, Math.round(numero(ev.target.value)))); ev.target.value = f.cantidad; calcular(); } })),
        h("label", null, "Precio c/u", h("input", { type: "number", min: 0, step: "0.01", inputmode: "decimal", value: f.precio, "aria-label": "Precio de " + f.nombre, onchange: (ev) => { f.precio = r2(Math.max(0, numero(ev.target.value))); calcular(); } })),
        pieza && tecnicos().length > 0 && lista("tecnico" + n, [["", "Quien la instala?"], ...tecnicos().map((x) => [x, "Instala " + x]), [SIN_INSTALAR, "Sin instalacion"]], f.tecnico || "", { required: true, "aria-label": "Quien instala " + f.nombre, onchange: (ev) => { f.tecnico = ev.target.value; } }),
        boton("Cambiar", "secundario", async () => { const l = await elegirOtro("Cambiar " + f.nombre + " por"); if (l) { filas[filas.indexOf(f)] = { ...l, cantidad: l.imeis || f.imeis ? 1 : f.cantidad }; pintar(); avisarCambio(); } }),
        filas.length > 1 && boton("Quitar", "secundario", () => { filas.splice(filas.indexOf(f), 1); pintar(); avisarCambio(); }));
    }));
    calcular();
  };
  formulario({
    titulo: "Editar factura " + (v.numero ? numeroFactura(v) : ""), guardar: "Guardar cambios", ancho: "media",
    campos: [h("p", { clase: "nota" }, "Lo que quites o cambies vuelve al inventario. Si volvio dañado, usa Devolucion o cambio."), caja,
      boton("+ Agregar producto", "secundario", async () => { const l = await elegirOtro("Agregar a la factura"); if (l) { filas.push(l); pintar(); avisarCambio(); } }),
      dos(campo("Descuento a toda la factura ($)", descuento), campo("Dinero que entra o sale en", metodo)),
      dos(h("div", { clase: "campo" }, h("span", null, "Cliente"), h("div", { clase: "con-boton" }, cliente, !cliente.disabled && db.clientes.length > 0 && boton("Buscar", "secundario", async () => { const c = await elegirCliente(); if (c) { cliente.value = c.nombre; avisarCambio(); } })), h("datalist", { id: "clientes-factura" }, db.clientes.map((c) => h("option", { value: c.nombre }))), cliente.disabled && h("small", null, "Uso puntos en esta compra: el cliente no se cambia.")),
        campo("Motivo (opcional)", entrada("motivo", "", { maxlength: 120, placeholder: "Se cobro el producto equivocado" }))),
      cuenta],
    async alGuardar(d) {
      const actual = buscar("ventas", v.id);
      if (!actual || actual.anulada || canon(actual.items) !== canon(v.items) || actual.total !== v.total || canon(actual.abonos) !== canon(v.abonos) || actual.devoluciones?.length) { await avisar("Esta factura cambio en otro equipo mientras la editabas. Abrela otra vez."); return; }
      const quien = cliente.disabled ? v.cliente : cliente.value.trim();
      if (v.fiado && !quien) { await avisar("Una venta fiada necesita el nombre del cliente."); return false; }
      const items = armar().map(({ f, cantidad, precio }) => (f.viejo ? ponerPrecio(cantidad === f.viejo.cantidad ? f.viejo : { ...f.viejo, cantidad }, precio) : itemVendido({ ...f, cantidad, precio })));
      if (canon(items) === canon(v.items) && quien === (v.cliente || "")) return; // no cambio nada
      const r = corregirVenta(actual, items, { cliente: quien, metodo: d.metodo, motivo: d.motivo });
      const mueve = r.cambios.dinero.some((x) => x.tipo === "correccion");
      if (mueve && cfg.exigirCaja && !turnoAbierto()) { await avisar("Abre la caja antes de editar: la diferencia se anota en la caja de hoy."); return false; }
      const perdida = items.filter((i) => typeof i.costo === "number" && i.precio < i.costo).map((i) => i.nombre);
      if (!(await confirmar((r.nueva.total === v.total ? "El total sigue igual: " + moneda(v.total) + "." : "El total pasa de " + moneda(v.total) + " a " + moneda(r.nueva.total) + ".") +
        (r.entra > 0 ? "\nCobra al cliente " + moneda(r.entra) + " (" + nombreMetodo(d.metodo) + ")." : r.entra < 0 ? "\nDevuelve al cliente " + moneda(-r.entra) + " (" + nombreMetodo(d.metodo) + ")." : "") +
        (perdida.length ? "\nOJO: queda por debajo del costo: " + perdida.join(", ") + "." : "") + (algunaComisionPagada(v) ? "\nOJO: la comision de esta venta ya se pago. Revisa si debes ajustarla." : ""), "Guardar cambios"))) return false;
      await guardar(r.cambios);
      refrescar();
      mostrarAviso("Factura editada");
      if (r.faltantes.length) await avisar("Estos articulos ya no existen en el inventario y no se pudo devolver su cantidad: " + r.faltantes.join(", ") + ".");
      verReciboVenta(r.nueva);
    },
  });
  pintar();
}

// ----- El recibo en foto o en PDF -----
// Se dibuja en un lienzo con los mismos datos de hojaRecibo: no hace falta ninguna libreria.
const cargarImagen = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
async function dibujarRecibo(r) {
  const { negocio: n, recibo: rc } = r.ajustes, ANCHO = 760, M = 36, util = ANCHO - M * 2, ESCALA = 2;
  const [logo, firma] = await Promise.all([rc.mostrarLogo && cargarImagen(n.logo || LOGO), cargarImagen(r.firma)]);
  const lienzo = h("canvas"), ctx = lienzo.getContext("2d");
  const letra = (tam, negrita) => { ctx.font = (negrita ? "700 " : "400 ") + tam + "px system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"; };
  // Parte un texto en renglones que quepan; una palabra muy larga (un IMEI, un correo) se corta
  const renglones = (texto, ancho) => String(texto).split("\n").flatMap((parrafo) => {
    const l = [];
    let va = "";
    for (let palabra of parrafo.split(/\s+/).filter(Boolean)) {
      if (va && ctx.measureText(va + " " + palabra).width <= ancho) { va += " " + palabra; continue; }
      if (va) l.push(va);
      while (ctx.measureText(palabra).width > ancho && palabra.length > 1) { let k = palabra.length - 1; while (k > 1 && ctx.measureText(palabra.slice(0, k)).width > ancho) k--; l.push(palabra.slice(0, k)); palabra = palabra.slice(k); }
      va = palabra;
    }
    if (va) l.push(va);
    return l;
  });
  // Se recorre dos veces: la primera solo mide el alto y la segunda dibuja
  const recorrer = (pinta) => {
    let y = M;
    const escribir = (texto, x, ancho, { tam = 17, negrita, lado = "left", color = "#0b1533", desde = y } = {}) => {
      letra(tam, negrita);
      const l = renglones(texto, ancho), alto = Math.round(tam * 1.38);
      if (pinta) { ctx.fillStyle = color; ctx.textAlign = lado; ctx.textBaseline = "top"; l.forEach((t, k) => ctx.fillText(t, lado === "right" ? x + ancho : lado === "center" ? x + ancho / 2 : x, desde + k * alto)); }
      return desde + l.length * alto;
    };
    const raya = () => { if (pinta) { ctx.fillStyle = "#dbe2ee"; ctx.fillRect(M, y, util, 1.5); } y += 12; };
    // Encabezado: el negocio a la izquierda y el numero a la derecha
    const conLogo = logo ? 92 : 0, izq = util - conLogo - 240;
    if (logo && pinta) { const e = Math.min(78 / logo.width, 78 / logo.height); ctx.drawImage(logo, M, y, logo.width * e, logo.height * e); }
    let a = escribir(n.nombre, M + conLogo, izq, { tam: 25, negrita: true });
    for (const t of [n.lema, n.direccion, n.telefono && "Tel. " + n.telefono, n.rnc && "RNC " + n.rnc].filter(Boolean)) a = escribir(t, M + conLogo, izq, { tam: 15, color: "#56617a", desde: a });
    let b = escribir(r.titulo, M + util - 230, 230, { tam: 19, negrita: true, lado: "right" });
    b = escribir(formatoFecha(r.fecha), M + util - 230, 230, { tam: 15, color: "#56617a", lado: "right", desde: b });
    y = Math.max(a, b, y + (logo ? 80 : 0)) + 12;
    raya();
    if (r.anulada) y = escribir("ANULADA", M, util, { tam: 28, negrita: true, lado: "center", color: "#b3261e" }) + 6;
    for (const [k, v] of r.datos.filter(Boolean)) y = escribir(k + ": " + v, M, util) + 3;
    if (r.filas) {
      y += 10;
      const col = [[M, 56, "left"], [M + 62, util - 62 - 260, "left"], [M + util - 250, 118, "right"], [M + util - 124, 124, "right"]];
      const encabezado = ["Cant.", "Producto", "Precio", "Importe"].map((t, k) => escribir(t, col[k][0], col[k][1], { tam: 15, negrita: true, lado: col[k][2], color: "#56617a" }));
      y = Math.max(...encabezado) + 5; raya();
      for (const fila of r.filas) {
        const bajos = fila.map((celda, k) => (Array.isArray(celda) ? celda : [celda]).reduce((abajo, x) => {
          const chico = x?.tagName === "SMALL";
          return escribir(x?.textContent ?? x, col[k][0], col[k][1], { tam: chico ? 14 : 17, color: chico ? "#56617a" : "#0b1533", lado: col[k][2], desde: abajo });
        }, y));
        y = Math.max(...bajos) + 7; raya();
      }
    }
    for (const t of r.cuentas.filter(Boolean)) y = escribir(t, M, util, { lado: "right" }) + 3;
    y += 8;
    letra(24, true);
    const alto = renglones(r.total, util - 36).length * 33 + 22;
    if (pinta) { ctx.fillStyle = n.color; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(M, y, util, alto, 10); else ctx.rect(M, y, util, alto); ctx.fill(); }
    escribir(r.total, M + 18, util - 36, { tam: 24, negrita: true, lado: "right", color: "#ffffff", desde: y + 12 });
    y += alto + 14;
    for (const t of r.notas.filter(Boolean)) y = escribir(t, M, util, { tam: 15, color: "#56617a" }) + 6;
    if (firma) { const e = Math.min(260 / firma.width, 110 / firma.height); if (pinta) ctx.drawImage(firma, M, y, firma.width * e, firma.height * e); y += firma.height * e + 4; y = escribir("Firma del cliente", M, util, { tam: 14, color: "#56617a" }) + 6; }
    if (rc.mensaje) y = escribir(rc.mensaje, M, util, { negrita: true, lado: "center", desde: y + 6 });
    return Math.ceil(y + M);
  };
  const alto = recorrer(false);
  lienzo.width = ANCHO * ESCALA; lienzo.height = alto * ESCALA;
  ctx.scale(ESCALA, ESCALA);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, ANCHO, alto);
  recorrer(true);
  return lienzo;
}
const lienzoAJpg = (lienzo) => new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo crear la imagen."))), "image/jpeg", 0.9));

// Un PDF de una hoja carta con la imagen adentro. Si el recibo es muy largo, la hoja crece en vez de cortarlo.
async function crearPDF(jpg, ancho, alto) {
  const foto = new Uint8Array(await jpg.arrayBuffer()), W = 612, margen = 24, w = W - margen * 2, hh = r2((w * alto) / ancho), H = Math.max(792, Math.ceil(hh + margen * 2));
  const dibujo = "q " + w + " 0 0 " + hh + " " + margen + " " + r2(H - margen - hh) + " cm /F Do Q";
  const partes = [], lugares = [], letras = new TextEncoder();
  let largo = 0;
  const poner = (x) => { const b = typeof x === "string" ? letras.encode(x) : x; partes.push(b); largo += b.length; };
  const objeto = (n, texto, datos) => { lugares[n] = largo; poner(n + " 0 obj\n" + texto + "\n"); if (datos) { poner("stream\n"); poner(datos); poner("\nendstream\n"); } poner("endobj\n"); };
  poner("%PDF-1.4\n");
  objeto(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objeto(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  objeto(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /XObject << /F 4 0 R >> >> /Contents 5 0 R >>");
  objeto(4, "<< /Type /XObject /Subtype /Image /Width " + ancho + " /Height " + alto + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + foto.length + " >>", foto);
  objeto(5, "<< /Length " + dibujo.length + " >>", dibujo);
  const tabla = largo;
  poner("xref\n0 6\n0000000000 65535 f \n" + [1, 2, 3, 4, 5].map((n) => String(lugares[n]).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + tabla + "\n%%EOF");
  return new Blob(partes, { type: "application/pdf" });
}
async function archivosRecibo(r) {
  const lienzo = await dibujarRecibo(r), jpg = await lienzoAJpg(lienzo), nombre = simple(r.titulo).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "recibo";
  return { foto: new File([jpg], nombre + ".jpg", { type: "image/jpeg" }), pdf: new File([await crearPDF(jpg, lienzo.width, lienzo.height)], nombre + ".pdf", { type: "application/pdf" }) };
}
// En el telefono se abre el menu de compartir (ahi se escoge WhatsApp y el contacto). En la computadora se descarga.
async function mandarArchivo(archivo) {
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo] }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  descargarArchivo(archivo, archivo.name);
  mostrarAviso("Se descargo " + archivo.name + ". Adjuntalo en el chat.");
}
function botonesEnviar(r) {
  const listos = archivosRecibo(r); // se prepara al abrir: el telefono solo deja compartir justo despues del toque
  listos.catch(() => {});
  const crear = (texto, cual, ico) => boton(texto, "secundario", async () => { let a; try { a = await listos; } catch (e) { return avisar("No se pudo crear el archivo. Usa Imprimir o guardar PDF.\n" + e.message); } await mandarArchivo(a[cual]); }, ico);
  return [crear("Enviar foto", "foto", "camara"), crear("Enviar PDF", "pdf", "notas")];
}
