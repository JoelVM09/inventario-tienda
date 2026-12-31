// ===== 16. VENTAS Y CLIENTES: puntos, ventas suspendidas, cotizaciones, lista de espera y alternativas =====

// ----- Puntos y referidos -----
// No se guarda un saldo: se calcula de las ventas y reparaciones. Asi dos equipos nunca se pisan, y al anular una venta sus puntos se van solos.
function puntosGanados(x) { // x: una venta o una reparacion
  if (!x.puntosCada || !x.clienteId || x.anulada) return 0;
  if (x.items) return saldoVenta(x) > 0 ? 0 : Math.max(0, Math.floor(netoVenta(x) / x.puntosCada));
  return x.estado === "entregado" && saldoOrden(x) === 0 ? Math.floor(x.precio / x.puntosCada) : 0;
}
// La cuenta de todos los clientes en un solo recorrido: id -> { ganados, usados, referidos, ajustes, recomendados, total }
function todosLosPuntos() {
  const r = new Map(db.clientes.map((c) => [c.id, { ganados: 0, usados: 0, referidos: 0, ajustes: (c.puntosAjustes || []).reduce((s, a) => s + a.puntos, 0), recomendados: [], total: 0 }]));
  const compraron = new Set();
  for (const v of db.ventas) { if (v.anulada || !v.clienteId) continue; if (netoVenta(v) > 0) compraron.add(v.clienteId); const x = r.get(v.clienteId); if (x) { x.ganados += puntosGanados(v); x.usados += v.puntosUsados || 0; } }
  for (const o of db.ordenes) { if (o.estado !== "entregado" || !o.clienteId) continue; if (o.precio > 0) compraron.add(o.clienteId); const x = r.get(o.clienteId); if (x) x.ganados += puntosGanados(o); }
  for (const c of db.clientes) { const x = c.referidoPor && r.get(c.referidoPor); if (x) { x.recomendados.push(c); if (compraron.has(c.id)) x.referidos += c.referidoPremio || 0; } }
  for (const x of r.values()) x.total = Math.max(0, x.ganados + x.referidos + x.ajustes - x.usados);
  return r;
}
const detallePuntos = (id) => todosLosPuntos().get(id) || { ganados: 0, usados: 0, referidos: 0, ajustes: 0, recomendados: [], total: 0 };
const puntosDe = (id) => (id ? detallePuntos(id).total : 0);
// No se pueden usar hasta juntar el minimo (Ajustes, Puntos)
const alcanzanPuntos = (n) => n > 0 && n >= cfg.puntos.minimo;
const textoFaltan = (n) => (alcanzanPuntos(n) ? "Ya los puede usar: valen " + moneda(r2(n * cfg.puntos.valor)) + "." : "Le faltan " + (cfg.puntos.minimo - n) + " para poder usarlos (desde " + cfg.puntos.minimo + ").");
const pastillaPuntos = (n) => pastilla(plural(n, "punto", "puntos"), alcanzanPuntos(n) ? "verde" : "azul");
// Lo que dice el recibo del cliente. x: la venta o la reparacion
function puntosRecibo(x) {
  if (!cfg.puntos.activo || x.anulada || !buscar("clientes", x.clienteId)) return [];
  const gano = puntosGanados(x), tiene = puntosDe(x.clienteId);
  return [gano > 0 && "Puntos ganados: " + gano, "Puntos que tiene: " + tiene + (alcanzanPuntos(tiene) ? " (valen " + moneda(r2(tiene * cfg.puntos.valor)) + ")" : cfg.puntos.minimo > 1 ? " (se usan desde " + cfg.puntos.minimo + ")" : "")].filter(Boolean);
}
function zonaPuntos(c) {
  if (!cfg.puntos.activo && !cfg.referidos.activo) return null;
  const p = detallePuntos(c.id), quien = c.referidoPor && buscar("clientes", c.referidoPor);
  return h("section", { clase: "ficha" }, h("h3", null, "Puntos"), h("div", { clase: "datos" }, dato("Tiene", String(p.total)), dato("Valen", moneda(r2(p.total * cfg.puntos.valor)))), p.total > 0 && h("p", { clase: alcanzanPuntos(p.total) ? "bueno" : "nota" }, textoFaltan(p.total)),
    h("small", null, "Por compras " + p.ganados + ", por recomendar " + p.referidos + ", ajustes " + p.ajustes + ", usados " + p.usados + "."),
    quien && h("p", null, "Lo recomendo ", h("a", { href: "#/clientes/" + quien.id }, quien.nombre)), p.recomendados.length > 0 && h("p", null, "Ha recomendado a: " + p.recomendados.map((x) => x.nombre).join(", ")),
    boton("Ajustar puntos", "secundario", () => formulario({
      titulo: "Ajustar puntos", ancho: "chica", campos: [campo("Puntos", entrada("puntos", "", { type: "number", step: 1, required: true }), "Con signo menos para quitar: -20."), campo("Motivo", entrada("motivo", "", { required: true }))],
      async alGuardar(d) {
        const puntos = Math.round(numero(d.puntos)), act = buscar("clientes", c.id);
        if (!puntos) return false;
        await guardar({ clientes: [{ ...act, puntosAjustes: [...(act.puntosAjustes || []), { fecha: ahoraISO(), puntos, motivo: d.motivo, usuario: usuarioNombre() }] }] });
        refrescar();
      },
    })));
}

// ----- Suspender una venta y recuperarla despues (en cualquier equipo de la tienda) -----
async function suspenderVenta(sinPreguntar) {
  if (carrito.lineas.length === 0) return false;
  let nota = "";
  if (!sinPreguntar) { nota = await pedir("Suspender venta", "Un nombre para reconocerla", carrito.cliente, { maxlength: 60 }); if (nota === null) return false; }
  await guardar({ suspendidas: [{ id: nuevoId(), fecha: ahoraISO(), nota: nota || carrito.cliente || "Sin nombre", usuario: usuarioNombre(), carrito: structuredClone(carrito), total: totalCarrito() }] });
  carrito = { ...carritoVacio(), vendedor: carrito.vendedor };
  mostrarAviso("Venta suspendida. No se desconto nada del inventario.");
  return true;
}
function verSuspendidas() {
  const caja = h("div", { clase: "lista" });
  const v = ventana({ titulo: "Ventas suspendidas", cuerpo: [h("p", { clase: "nota" }, "Suspender no aparta la mercancia: si otro se la lleva, al recuperar se ajusta a lo que quede."), caja] });
  const pintar = () => listaPorPartes(caja, [...db.suspendidas].sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), (s) => h("div", { clase: "renglon" },
    h("span", null, s.nota, h("small", null, formatoFecha(s.fecha) + (s.usuario ? ", " + s.usuario : "") + ". " + s.carrito.lineas.map((l) => l.cantidad + " x " + (buscar("articulos", l.id) ? nombreCompleto(buscar("articulos", l.id)) : "articulo borrado")).join(", "))), h("strong", null, moneda(s.total)),
    boton("Recuperar", "", async () => {
      if (carrito.lineas.length > 0) { if (!(await confirmar("La caja tiene otra venta a medias. Se suspende para abrir esta.", "Cambiar"))) return; await suspenderVenta(true); }
      const actual = buscar("suspendidas", s.id);
      if (!actual) { pintar(); return avisar("Esa venta ya la recuperaron en otro equipo."); }
      await guardar({}, { suspendidas: [s.id] });
      carrito = { ...carritoVacio(), ...structuredClone(actual.carrito) };
      const antes = unidadesCarrito();
      cambioCarrito();
      caraCaja = "carrito";
      v.cerrar();
      navegar();
      if (unidadesCarrito() < antes) avisar("Algunos articulos ya no estan disponibles y se quitaron de la venta.");
    }), boton("Borrar", "secundario", async () => { if (await confirmar("Borrar esta venta suspendida?", "Borrar", true)) { await guardar({}, { suspendidas: [s.id] }); pintar(); refrescar(); } })), "No hay ventas suspendidas.");
  pintar();
}

// ----- Cotizaciones: no tocan el inventario ni el dinero hasta que se confirman -----
const numeroCotizacion = (c) => "COT-" + (c.serie || "") + String(c.numero).padStart(4, "0");
const ESTADOS_COTIZACION = { pendiente: ["Pendiente", "azul"], vencida: ["Vencida", "ambar"], aceptada: ["Confirmada", "verde"], rechazada: ["No quiso", "gris"] };
const estadoCotizacion = (c) => (c.estado === "pendiente" && c.vence && c.vence < fechaLocal() ? "vencida" : c.estado);
const lineasCotizacion = (c) => (c.tipo === "pantalla" ? [] : c.tipo === "reparacion" ? c.trabajos.map((t) => ({ nombre: [t.servicio, t.falla].filter(Boolean).join(": "), cantidad: 1, precio: t.precio })) : c.lineas);
const totalCotizacion = (c) => sumar(lineasCotizacion(c), (l) => l.precio * l.cantidad);
const nuevaCotizacion = (datos) => ({ id: nuevoId(), numero: siguiente("cotizaciones", "numero"), ...conSerie(), fecha: ahoraISO(), estado: "pendiente", usuario: usuarioNombre(), ...datos });
const camposVence = (dias = 15) => [dos(campo("Vale por (dias)", entradaEntero("dias", dias, { min: 1, required: true })), campo("Nota", entrada("nota", "", { placeholder: "Precio sujeto a disponibilidad" })))];
const venceEn = (d) => fechaLocal(sumarDias(ahoraISO(), Math.max(1, Math.round(numero(d.dias)))));

function cotizarCarrito() {
  const telefono = entrada("telefono", buscarCliente(carrito.cliente)?.telefono, { type: "tel", maxlength: 30 });
  formulario({
    titulo: "Guardar cotizacion", guardar: "Guardar y ver", campos: [h("p", { clase: "nota" }, "Guarda estos precios sin vender: no descuenta inventario ni suma dinero."), dos(campo("Cliente", entrada("cliente", carrito.cliente, { required: true, list: "clientes-cot", maxlength: 80 })), campo("Telefono", telefono)), h("datalist", { id: "clientes-cot" }, db.clientes.map((x) => h("option", { value: x.nombre }))), camposVence(), marca("vaciar", "Vaciar la caja al guardar", true)],
    async alGuardar(d) {
      const c = nuevaCotizacion({ tipo: "venta", cliente: d.cliente, clienteId: buscarCliente(d.cliente)?.id || "", telefono: d.telefono, nota: d.nota, vence: venceEn(d),
        lineas: carrito.lineas.map((l) => { const a = buscar("articulos", l.id); return { id: l.id, nombre: nombreCompleto(a) + (a.inventario === "piezas" && l.tecnico !== SIN_INSTALAR ? ", con instalacion" : ""), cantidad: l.cantidad, precio: precioLinea(l), garantiaDias: garantiaLinea(l), ...(l.imeis && { imeis: l.imeis }), ...(l.tecnico && { tecnico: l.tecnico }) }; }) });
      await guardar({ cotizaciones: [c] });
      if (d.vaciar) { carrito = { ...carritoVacio(), vendedor: carrito.vendedor }; cambioCarrito(); navegar(); }
      verCotizacion(c);
    },
  });
}
function cotizarReparacion(c) {
  const suma = h("p", { clase: "suma-trabajos" });
  const trabajos = zonaTrabajos(c?.trabajos || [], (t) => { suma.textContent = "Total: " + moneda(t); });
  const cliente = entrada("cliente", c?.cliente, { required: true, maxlength: 80, list: "clientes-cot" }), telefono = entrada("telefono", c?.telefono, { type: "tel", maxlength: 30 });
  cliente.addEventListener("change", () => { const x = buscarCliente(cliente.value); if (x?.telefono) telefono.value = x.telefono; });
  formulario({
    titulo: "Cotizacion de reparacion", guardar: "Guardar y ver", ancho: "media",
    campos: [dos(campo("Cliente", cliente), campo("Telefono", telefono)), h("datalist", { id: "clientes-cot" }, db.clientes.map((x) => h("option", { value: x.nombre }))),
      dos(campo("Marca", entrada("marca", c?.marca, { maxlength: 40 })), campo("Modelo", entrada("modelo", c?.modelo, { required: true, maxlength: 60 }))), trabajos.nodo, suma, camposVence()],
    async alGuardar(d) {
      const lista = trabajos.leer();
      if (sumar(lista, (t) => t.precio) === 0) { await avisar("Ponle precio a la cotizacion."); return false; }
      const nueva = { ...(c ? { ...buscar("cotizaciones", c.id), estado: "pendiente" } : nuevaCotizacion({ tipo: "reparacion" })), cliente: d.cliente, clienteId: buscarCliente(d.cliente)?.id || "", telefono: d.telefono, marca: d.marca, modelo: d.modelo, trabajos: lista, nota: d.nota || c?.nota || "", vence: venceEn(d) };
      await guardar({ cotizaciones: [nueva] });
      refrescar();
      verCotizacion(nueva);
    },
  });
}
function verCotizacion(c) {
  if (c.tipo === "pantalla") return verPantalla(c);
  const lineas = lineasCotizacion(c), dias = (x) => (x.garantiaDias ? x.garantiaDias + " dias" : "");
  const garantias = [...new Set((c.trabajos || c.lineas).map(dias).filter(Boolean))];
  const hoja = hojaRecibo({
    titulo: "Cotizacion " + numeroCotizacion(c), fecha: c.fecha, datos: [["Cliente", c.cliente + (c.telefono ? ", " + c.telefono : "")], c.modelo && ["Equipo", equipoTexto(c)], ["Valida hasta", formatoDia(c.vence)], garantias.length > 0 && ["Garantia", garantias.join(" / ")]],
    filas: lineas.map((l) => [String(l.cantidad), l.nombre, moneda(l.precio), moneda(r2(l.precio * l.cantidad))]), cuentas: [], total: "Total: " + moneda(totalCotizacion(c)), notas: [c.nota, "Esto es una cotizacion, no una factura."],
  });
  verRecibo("Cotizacion", hoja, c.telefono, [cfg.negocio.nombre + ". Cotizacion " + numeroCotizacion(c), c.modelo && "Equipo: " + equipoTexto(c), ...lineas.map((l) => l.cantidad + " x " + l.nombre + ": " + moneda(r2(l.precio * l.cantidad))), "Total: " + moneda(totalCotizacion(c)), "Valida hasta " + formatoDia(c.vence)].filter(Boolean).join("\n"));
}
// Lo que cambio desde que se cotizo: por eso avisa antes de confirmar
function cambiosCotizacion(c) {
  if (c.tipo !== "venta") return [];
  return c.lineas.flatMap((l) => { const a = buscar("articulos", l.id); return !a ? [l.nombre + " ya no existe"] : [a.cantidad < l.cantidad && "de " + l.nombre + (a.cantidad > 0 ? " solo quedan " + a.cantidad : " no queda"), typeof a.costo === "number" && a.costo > 0 && l.precio < a.costo && l.nombre + " ahora cuesta mas que lo cotizado"].filter(Boolean); });
}
async function confirmarCotizacion(c) {
  if (c.tipo === "pantalla") return confirmarPantalla(c);
  if (c.tipo === "reparacion") return editarOrden(null, { cliente: c.cliente, telefono: c.telefono, marca: c.marca, modelo: c.modelo, trabajos: c.trabajos, aprobado: true, cotizacionId: c.id });
  const avisos = [estadoCotizacion(c) === "vencida" && "la cotizacion ya vencio", ...cambiosCotizacion(c)].filter(Boolean);
  if (avisos.length && !(await confirmar("Ojo: " + avisos.join("; ") + ".", "Seguir"))) return;
  if (carrito.lineas.length > 0) { if (!(await confirmar("La caja tiene una venta a medias. Se suspende para abrir esta.", "Cambiar"))) return; await suspenderVenta(true); }
  carrito = { ...carritoVacio(), vendedor: carrito.vendedor, cliente: c.cliente, cotizacion: c.id, lineas: c.lineas.filter((l) => buscar("articulos", l.id)).map((l) => {
    const a = buscar("articulos", l.id), libres = a.imeis.map((i) => i.imei), suyos = (l.imeis || []).filter((i) => libres.includes(i));
    return { id: l.id, cantidad: l.cantidad, tipo: "monto", valor: 0, precioFijo: l.precio, garantiaDias: l.garantiaDias, ...(l.tecnico && { tecnico: l.tecnico }), ...(a.porImei && { imeis: [...suyos, ...libres.filter((i) => !suyos.includes(i))].slice(0, l.cantidad) }) };
  }) };
  cambioCarrito();
  caraCaja = "carrito";
  location.hash = "#/caja";
  mostrarAviso("Revisa y cobra: al cobrar queda confirmada");
}
const filtroCotizaciones = { ver: "abiertas", texto: "" };
VISTAS.cotizaciones = {
  titulo: "Cotizaciones", ico: "cotizar", permiso: ["caja", "ventas", "reparaciones"],
  dibujar(cont) {
    const f = filtroCotizaciones, texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por cliente, numero o producto", "aria-label": "Buscar cotizacion" }), caja = h("div", { clase: "rejilla" });
    const cambiar = async (c, estado) => { await guardar({ cotizaciones: [{ ...buscar("cotizaciones", c.id), estado }] }); pintar(); };
    const pintar = () => listaPorPartes(caja, db.cotizaciones.filter((c) => (f.ver === "todas" || (f.ver === "abiertas") === (c.estado === "pendiente")) && coincide(f.texto, numeroCotizacion(c), c.cliente, c.modelo || "", c.tipo === "pantalla" ? "pantalla" : "", ...lineasCotizacion(c).map((l) => l.nombre))).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), (c) => {
      const abierta = c.estado === "pendiente", avisos = abierta ? cambiosCotizacion(c) : [], pantalla = c.tipo === "pantalla", deTaller = pantalla || c.tipo === "reparacion", puedeEsta = puede(deTaller ? "reparaciones" : "caja");
      return h("article", { clase: "ficha" }, h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, c.cliente || "Sin nombre"), h("small", null, numeroCotizacion(c) + ", " + formatoDia(c.fecha) + ". Vale hasta " + formatoDia(c.vence))), pastilla(...ESTADOS_COTIZACION[estadoCotizacion(c)])),
        c.modelo && h("p", null, (pantalla ? "Pantalla de " : "") + equipoTexto(c)), pantalla ? h("ul", null, preciosPantalla(c).map((o) => h("li", null, o.texto + ": " + moneda(o.precio)))) : [h("ul", null, lineasCotizacion(c).map((l) => h("li", null, l.cantidad + " x " + l.nombre + " a " + moneda(l.precio)))), h("strong", null, "Total " + moneda(totalCotizacion(c)))],
        avisos.map((a) => h("small", { clase: "malo" }, "Cambio: " + a)),
        h("div", { clase: "acciones" }, abierta && puedeEsta && boton(deTaller ? "Confirmar y recibir equipo" : "Confirmar venta", "", () => confirmarCotizacion(c)), boton("Ver o enviar", "secundario", () => verCotizacion(c)),
          abierta && deTaller && boton("Editar", "secundario", () => (pantalla ? cotizarPantalla(c) : cotizarReparacion(c))), abierta && boton("No quiso", "secundario", () => cambiar(c, "rechazada")), c.estado === "rechazada" && boton("Volver a abrir", "secundario", () => cambiar(c, "pendiente")),
          c.ordenId && h("a", { href: "#/reparaciones/" + c.ordenId }, "Ver la orden")));
    }, "No hay cotizaciones aqui.");
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Cotizar pantalla", "", () => cotizarPantalla()), puede("reparaciones") && boton("+ Cotizar reparacion", "secundario", () => cotizarReparacion()), puede("caja") && boton("+ Cotizar venta", "secundario", () => { location.hash = "#/caja"; mostrarAviso("Agrega los productos y toca Guardar cotizacion"); })),
      pestanas([["abiertas", "Pendientes"], ["cerradas", "Cerradas"], ["todas", "Todas"]], f.ver, (v) => { f.ver = v; pintar(); }), h("div", { clase: "buscar" }, texto), caja);
    pintar();
    return pintar;
  },
};

// ----- Sustitutos: si algo esta en 0, lo que sirve igual y SI hay en la tienda -----
function alternativas(a) {
  const tipo = tipoArticulo(a), seccion = seccionCompat(tipo), r = new Map();
  const poner = (x, por, seguro = true) => { if (x.id !== a.id && x.cantidad > 0 && (!r.has(x.id) || (seguro && !r.get(x.id)[2]))) r.set(x.id, [x, por, seguro]); };
  for (const x of db.articulos) if (x.inventario === a.inventario && ((a.familia && x.familia === a.familia) || simple(x.nombre) === simple(a.nombre))) poner(x, "Es el mismo, en otra variante");
  if (!tipo) return [...r.values()];
  const modelos = separarComas(a.modelos).length ? separarComas(a.modelos) : [...new Set(db.compat.flatMap((c) => c.modelos))].filter((m) => sirvePara(a, m));
  for (const m of modelos) { const clave = claveModelo(m); for (const [x, por, seguro] of articulosPara(clave, seccion === "piezas" ? clave : clave.replace(/ [45]g$/, ""), seccion, tipo)) poner(x, m + ": " + por[0].toLowerCase() + por.slice(1), seguro); }
  return [...r.values()];
}
// Se escribio algo que no hay: lo que si queda y ya se comprobo que le sirve a ese modelo. Solo grupos verificados.
// texto: "pantalla iphone 11 pro". Devuelve [articulo, por que]
function sugeridos(texto, inventario = "todos") {
  const escrito = claveModelo(texto), como = { nombre: escrito, variante: "" };
  if (!escrito) return [];
  // El modelo mas largo que aparece en lo escrito. "A15" basta para "Samsung A15"
  const claves = [...new Set(db.compat.filter((c) => c.verificado && !c.descartado).flatMap((c) => c.modelos.map(claveModelo)))].sort((a, b) => b.length - a.length);
  const corto = (k) => { const x = k.replace(/^\S+ /, ""); return x !== k && /^[a-z]+\d/.test(x) ? x : ""; };
  const clave = claves.find((k) => sirvePara(como, k)) || claves.find((k) => corto(k) && sirvePara(como, corto(k)));
  if (!clave) return [];
  const dicho = sirvePara(como, clave) ? clave : corto(clave), buscado = db.compat.flatMap((c) => c.modelos).find((m) => claveModelo(m) === clave), resto = (" " + escrito + " ").replace(" " + dicho + " ", " ").trim(), r = [];
  for (const [seccion, inv] of [["accesorios", "telefonos"], ["piezas", "piezas"]]) {
    if (inventario !== "todos" && inventario !== inv) continue;
    if (seccion === "piezas" && /^[45]g\b/.test(resto)) continue; // por dentro, el 4G y el 5G no son iguales
    const tipo = tipoArticulo({ inventario: inv, categoria: "", nombre: resto }), sinTipo = tipo === "Otro" || tipo === "Otra pieza";
    if (sinTipo && resto.replace(/^[45]g\b/, "").trim()) continue; // "cargador iphone 11": no se sabe que es, mejor no sugerir
    for (const [a, por, seguro] of articulosPara(clave, clave, seccion, sinTipo ? "todos" : tipo)) if (seguro && a.cantidad > 0) r.push([a, por.startsWith("Sirve por ser") ? "Comprobado: tambien le sirve al " + buscado : por]);
  }
  return r;
}
// Se pone debajo de una busqueda. hay: si la busqueda ya encontro algo con existencia
function pintarSugeridos(caja, texto, inventario, hay, dibujarUno = ([a, por]) => renglonCompat(a, por), sirve = () => true) {
  const l = hay || !texto.trim() ? [] : sugeridos(texto, inventario).filter(([a]) => sirve(a));
  caja.hidden = l.length === 0;
  rellenar(caja, l.length > 0 && [h("h3", null, "No hay disponible, pero esto le sirve (ya comprobado)"), h("div", { clase: "lista" }, l.slice(0, 12).map(dibujarUno))]);
}
function verAgotado(a) {
  const otros = alternativas(a), seguros = otros.filter(([, , si]) => si), dudosos = otros.filter(([, , si]) => !si);
  const v = ventana({ titulo: "Agotado: " + nombreCompleto(a), cuerpo: [
    h("h3", null, seguros.length ? "Esto le sirve y lo tienes ahora" : "No hay otro comprobado en la tienda"), seguros.length > 0 && h("div", { clase: "lista" }, seguros.map(([x, por]) => renglonCompat(x, por))),
    dudosos.length > 0 && h("details", { clase: "mas-datos", open: seguros.length === 0 }, h("summary", null, "Podrian servir, sin comprobar (" + dudosos.length + ")"), h("div", { clase: "lista" }, dudosos.map(([x, por]) => renglonCompat(x, por)))),
    otros.length === 0
      && h("p", { clase: "nota" }, "Se busca por los modelos de cada articulo y por los grupos de Compatibilidad." + (a.modelos ? "" : " Este articulo no tiene modelos escritos: agregalos para encontrar mas.")),
    puede(["caja", "ventas", "clientes", "reparaciones"]) && boton("Anotar cliente en lista de espera", "secundario", () => { v.cerrar(); editarEspera(null, { articuloId: a.id, que: nombreCompleto(a) }); })] });
}

// ----- Lista de espera: a quien avisar cuando llegue algo -----
const ESTADOS_ESPERA = { esperando: ["Esperando", "azul"], avisado: ["Avisado", "morado"], cerrada: ["Cerrada", "gris"] };
const FOTOS_ESPERA = 3; // van dentro del registro, por eso son pocas y pequeñas
// Covers, protectores y piezas se buscan por modelo. Lo demas (cables, cargadores, cabezas...) por su categoria y las palabras escritas
const tiposPorModelo = () => [...SECCIONES_COMPAT.accesorios.tipos, ...tiposPieza()].filter((t) => !t.startsWith("Otr"));
const raizTipo = (t) => simple(t).trim().replace(/s$/, "").replace(/([dl]o|a|e|u)re$/, "$1r"); // "Cargadores" y "Cargador" son lo mismo
function tiposEspera(actual) {
  const r = tiposPorModelo().slice(0, 2);
  for (const t of [...cfg.categorias.telefonos, "Cargadores", "Cables", "Cabezas", "Audifonos"]) if (!/cover|funda|forro|case|protector|cristal|mica|pantalla|^otros?$/.test(simple(t)) && !r.some((x) => raizTipo(x) === raizTipo(t))) r.push(t);
  return [...new Set([...r, ...tiposPorModelo().slice(2), ...(actual ? [actual] : [])])];
}
// Lo que ya hay en la tienda para esa espera
function llegoPara(e) {
  const a = e.articuloId && buscar("articulos", e.articuloId);
  if (a) return a.cantidad > 0 ? [a] : [];
  if (e.tipo && !tiposPorModelo().includes(e.tipo)) {
    const raiz = raizTipo(e.tipo), palabras = simple(e.modelo || e.que).split(/[^a-z0-9+]+/).filter(Boolean).map((p) => (p.length > 4 ? p.replace(/s$/, "") : p));
    const tiene = (x) => { const texto = " " + simple(textoArticulo(x)).replace(/[^a-z0-9+]+/g, " ") + " "; return palabras.every((p) => texto.includes((p.length < 3 ? " " + p + " " : p))); };
    return db.articulos.filter((x) => x.inventario === "telefonos" && x.cantidad > 0 && (raizTipo(x.categoria) === raiz || simple(x.nombre).startsWith(raiz)) && (tiene(x) || (e.modelo && sirvePara(x, e.modelo))));
  }
  if (!e.modelo) return [];
  const clave = claveModelo(e.modelo), r = [];
  for (const seccion of e.tipo ? [seccionCompat(e.tipo)] : ["accesorios", "piezas"]) r.push(...articulosPara(clave, seccion === "piezas" ? clave : clave.replace(/ [45]g$/, ""), seccion, e.tipo || "todos").map(([x]) => x));
  return r.filter((x) => x.cantidad > 0);
}
const esperasListas = () => db.espera.filter((e) => e.estado === "esperando" && (e.conseguido || llegoPara(e).length > 0));

function editarEspera(e, inicial = {}) {
  const a = { ...inicial, ...(e || {}) };
  const cliente = entrada("cliente", a.cliente, { required: true, maxlength: 80, list: "clientes-espera" }), telefono = entrada("telefono", a.telefono, { type: "tel", maxlength: 30, required: true });
  cliente.addEventListener("change", () => { const c = buscarCliente(cliente.value); if (c?.telefono) telefono.value = c.telefono; });
  let articuloId = a.articuloId || "";
  const cual = h("p", { clase: "nota" }), que = entrada("que", a.que, { required: true, maxlength: 100, placeholder: "Cover transparente" });
  const tipo = lista("tipo", [["", "Cualquiera"], ...tiposEspera(a.tipo).map((t) => [t, t])], a.tipo || "");
  const libre = () => tipo.value !== "" && !tiposPorModelo().includes(tipo.value); // cable, cargador, cabeza... no necesitan modelo
  const pintar = () => { const x = articuloId && buscar("articulos", articuloId); rellenar(cual, x ? "Avisa cuando haya: " + nombreCompleto(x) + " " : libre() ? "Avisa cuando haya algo de " + tipo.value + " con las palabras de " + (modelo.value.trim() ? "ese modelo. " : "lo que busca. ") : "Avisa cuando entre algo de ese tipo para ese modelo. ", x && boton("Quitar", "enlace", () => { articuloId = ""; pintar(); })); porModelo.hidden = !!x; textoModelo.textContent = libre() ? "Modelo o medida (opcional)" : "Para que modelo"; modelo.placeholder = libre() ? "Tipo C, 2 metros" : "Samsung A54"; };
  const modelo = entrada("modelo", a.modelo, { maxlength: 60 }), textoModelo = h("span");
  const porModelo = dos(campo("Que tipo", tipo), campo(textoModelo, modelo));
  tipo.addEventListener("change", pintar);
  modelo.addEventListener("input", pintar);
  let fotos = [...(a.fotos || [])];
  const vistas = h("div", { clase: "fotos" }), elegirFotos = h("div");
  const pintarFotos = () => {
    vistas.replaceChildren(...fotos.map((f, n) => h("div", null, h("img", { src: f, alt: "Foto " + (n + 1), onclick: () => verFoto(f, a.que || "Foto") }), boton("Quitar", "secundario", () => { fotos.splice(n, 1); pintarFotos(); tocado(); }))));
    elegirFotos.hidden = fotos.length >= FOTOS_ESPERA;
  };
  const tocado = () => vistas.dispatchEvent(new Event("input", { bubbles: true })); // para que avise si se cierra sin guardar
  elegirFotos.append(botonesFoto(async (archivo) => { if (fotos.length >= FOTOS_ESPERA) return mostrarAviso("Caben " + FOTOS_ESPERA + " fotos"); fotos.push(await reducirImagen(archivo, 480, 0.7)); pintarFotos(); tocado(); }, true));
  pintarFotos();
  const f = formulario({
    titulo: e ? "Editar espera" : "Anotar en lista de espera",
    campos: [dos(campo("Cliente", cliente), campo("Telefono (WhatsApp)", telefono)), h("datalist", { id: "clientes-espera" }, db.clientes.map((c) => h("option", { value: c.nombre }))), campo("Que busca", que), porModelo, cual,
      boton("Elegir un articulo del inventario", "secundario", async () => { const x = await elegirArticulo({ titulo: "Que esta esperando" }); if (x) { articuloId = x.id; if (!que.value) que.value = nombreCompleto(x); pintar(); } }), campo("Nota", entrada("nota", a.nota, { maxlength: 300, placeholder: "Color, forma, para cuando lo quiere" })),
      h("div", { clase: "campo" }, h("span", null, "Fotos de lo que busca (hasta " + FOTOS_ESPERA + ")"), elegirFotos, vistas)],
    extra: e && boton("Eliminar", "secundario peligro", async () => { if (await confirmar("Quitar a " + e.cliente + " de la lista?", "Quitar", true)) { await guardar({}, { espera: [e.id] }); refrescar(); f.cerrar(); } }),
    async alGuardar(d) {
      if (!articuloId && !d.modelo && !libre()) { await avisar("Escribe el modelo o elige el articulo: asi la app sabe cuando llego."); return false; }
      await guardar({ espera: [{ ...(e ? buscar("espera", e.id) : { id: nuevoId(), fecha: ahoraISO(), estado: "esperando", usuario: usuarioNombre() }), cliente: d.cliente, telefono: d.telefono, que: d.que, tipo: articuloId ? "" : d.tipo, modelo: articuloId ? "" : d.modelo, articuloId, nota: d.nota, fotos }] });
      refrescar();
      if (!e) mostrarAviso("Anotado. La app avisa en el panel cuando llegue.");
    },
  });
  pintar();
}
let caraEspera = "abiertas";
VISTAS.espera = {
  titulo: "Lista de espera", ico: "espera", permiso: ["caja", "ventas", "clientes", "reparaciones"],
  dibujar(cont) {
    const caja = h("div", { clase: "rejilla" }), resumen = h("div");
    const poner = async (e, cambios) => { const actual = buscar("espera", e.id); if (actual) await guardar({ espera: [{ ...actual, ...cambios }] }); pintar(); };
    const cambiar = (e, estado) => poner(e, { estado, ...(estado === "avisado" && { avisado: ahoraISO() }), ...(estado === "esperando" && { conseguido: "" }) });
    const pintar = () => {
      const filas = db.espera.filter((e) => (e.estado === "cerrada" ? caraEspera === "cerradas" : caraEspera === "abiertas" || (caraEspera === "conseguidos" && e.conseguido))).map((e) => [e, e.estado === "cerrada" ? [] : llegoPara(e)]);
      const listo = (e, hay) => e.estado === "esperando" && (!!e.conseguido || hay.length > 0);
      const pedidos = new Map();
      for (const e of db.espera) if (e.estado === "esperando" && !e.conseguido) { const k = simple([e.tipo || e.que, e.modelo].filter(Boolean).join(" ")); pedidos.set(k, [(pedidos.get(k)?.[0] || 0) + 1, [e.tipo || e.que, e.modelo].filter(Boolean).join(" ")]); }
      const top = [...pedidos.values()].filter(([n]) => n > 1).sort((a, b) => b[0] - a[0]).slice(0, 5);
      rellenar(resumen, top.length > 0 && h("p", { clase: "nota-aviso" }, icono("compras"), "Lo mas pedido: " + top.map(([n, t]) => t + " (" + n + ")").join(", ")));
      listaPorPartes(caja, filas.sort(([a, x], [b, y]) => listo(b, y) - listo(a, x) || Date.parse(b.fecha) - Date.parse(a.fecha)), ([e, hay]) => h("article", { clase: "ficha" + (listo(e, hay) ? " borde-verde orden" : "") },
        h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, e.cliente), h("small", null, e.telefono + ". Desde " + formatoDia(e.fecha))), pastilla(...(listo(e, hay) ? [e.conseguido ? "Conseguido" : "Ya llego", "verde"] : ESTADOS_ESPERA[e.estado]))),
        h("p", null, e.que + (e.modelo ? " para " + e.modelo : "")), e.tipo && h("p", null, pastilla(e.tipo, "azul")), e.nota && h("small", null, e.nota), e.fotos?.length > 0 && h("div", { clase: "fotos chicas" }, e.fotos.map((f, n) => h("img", { src: f, alt: "Foto " + (n + 1) + " de lo que busca " + e.cliente, loading: "lazy", onclick: () => verFoto(f, e.que) }))), hay.length > 0 && h("small", null, "Tienes: " + hay.slice(0, 4).map((x) => nombreCompleto(x) + " (" + x.cantidad + ")").join(", ")),
        e.estado !== "cerrada" && marca("conseguido", "Ya conseguimos lo que busca" + (e.conseguido ? " (" + formatoDia(e.conseguido) + ")" : ""), !!e.conseguido, { onchange: (ev) => poner(e, { conseguido: ev.target.checked ? ahoraISO() : "" }) }),
        h("div", { clase: "acciones" }, e.estado !== "cerrada" && (hay.length > 0 || e.conseguido) && boton("Avisar", "verde", async () => {
          if (await abrirWhatsApp(e.telefono, "Hola " + e.cliente + ", le escribimos de " + cfg.negocio.nombre + ". Ya nos llego lo que buscaba: " + e.que + (e.modelo ? " para " + e.modelo : "") + ". Se lo guardamos?")) cambiar(e, "avisado");
        }, "whatsapp"), e.estado !== "cerrada" && boton("Ya lo compro o no quiere", "secundario", () => cambiar(e, "cerrada")), e.estado === "cerrada" && boton("Volver a esperar", "secundario", () => cambiar(e, "esperando")), boton("Editar", "secundario", () => editarEspera(e)))),
      caraEspera === "conseguidos" ? "Nada marcado como conseguido." : "Nadie en espera. Anota aqui a quien pregunta por algo que no tienes.");
    };
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Anotar cliente", "", () => editarEspera())), pestanas([["abiertas", "Esperando"], ["conseguidos", "Conseguidos"], ["cerradas", "Cerradas"]], caraEspera, (v) => { caraEspera = v; pintar(); }), resumen, caja);
    pintar();
    return pintar;
  },
};
