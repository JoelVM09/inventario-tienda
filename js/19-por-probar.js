// ===== 19. PIEZAS POR PROBAR: nuevas o de donantes, que todavia no se sabe si sirven =====
// Viven en la tabla "donantes" con la marca "prueba": asi las prueba un tecnico, que no puede cambiar el inventario.
// No estan en el inventario: no se venden, no suman en su valor y no salen en el catalogo hasta que se aprueban.
// Cada unidad es una parte: { estado: "disponible" (con "buena": ya se probo y espera entrar), "sacada" (paso al inventario) o "mala" }.
// Una mala puede llevar "devuelta" (al proveedor) y "respuesta": "cambio", "dinero" (con "devolvio" por unidad) o "no".

const pruebas = () => db.donantes.filter((d) => d.prueba);
const sinProbar = (d) => d.partes.filter((p) => p.estado === "disponible" && !p.buena);
const buenasEsperando = (d) => d.partes.filter((p) => p.estado === "disponible" && p.buena);
const porResponder = (d) => d.partes.filter((p) => p.estado === "mala" && p.devuelta && !p.respuesta);
const abiertaPrueba = (d) => d.partes.some((p) => p.estado === "disponible") || porResponder(d).length > 0;
const puedePasar = () => puede("editar") && puede(["costos", "compras"]); // al entrar lleva su costo
const unidadesPrueba = (nombre, n) => Array.from({ length: n }, () => ({ id: nuevoId() + Math.random().toString(36).slice(2, 5), nombre, estado: "disponible" }));
const cuantasPrueba = (d) => { const c = {}; for (const p of d.partes) { const k = p.estado === "disponible" ? (p.buena ? "buena" : "probar") : p.estado === "mala" ? (p.devuelta ? "devuelta" : "mala") : "paso"; c[k] = (c[k] || 0) + 1; } return c; };

// Una mala que se queda la tienda es una perdida: el reporte la resta como gasto, sin tocar la caja (esa pieza ya se habia pagado)
const costoPerdido = (d, p) => (p.estado !== "mala" || (p.devuelta && !p.respuesta) || p.respuesta === "cambio" ? 0 : r2(Math.max(0, (d.costo || 0) - (p.devolvio || 0))));
const perdidasPrueba = () => pruebas().flatMap((d) => d.partes.map((p) => [p, costoPerdido(d, p)]).filter(([, n]) => n > 0)
  .map(([p, n]) => ({ id: "perdida-" + p.id, tipo: "gasto", fecha: p.fecha, monto: -n, metodo: "interno", categoria: "Piezas que salieron malas", detalle: d.nombre + (p.detalle ? ": " + p.detalle : ""), area: "reparaciones" })));

// Cambia varias unidades sobre la version de ahora. Si otro equipo ya las movio, devuelve null.
function moverUnidades(d, unidades, cambios) {
  const actual = buscar("donantes", d.id), ids = new Set(unidades.map((p) => p.id));
  const sigueIgual = (p) => unidades.some((u) => u.id === p.id && u.estado === p.estado && !!u.buena === !!p.buena && (u.respuesta || "") === (p.respuesta || ""));
  if (!actual || actual.partes.filter(sigueIgual).length !== ids.size) return null;
  return { ...actual, partes: actual.partes.map((p) => (ids.has(p.id) ? { ...p, fecha: ahoraISO(), usuario: usuarioNombre(), ...cambios } : p)) };
}
const YA_SE_MOVIO = "Otra persona ya cambio esas piezas. Abre la ventana otra vez.";
const campoCuantas = (max) => max > 1 && campo("Cuantas", entradaEntero("n", max, { required: true, min: 1, max }), "Hay " + max + ".");
const leerCuantas = (d, max) => (d.n === undefined ? max : Math.min(max, Math.max(1, Math.round(numero(d.n)))));

const filtroPruebas = { texto: "", ver: "abiertas" };
VISTAS.porprobar = {
  titulo: "Piezas por probar", ico: "escudo", permiso: ["reparaciones", "editar"],
  dibujar(cont) {
    const f = filtroPruebas, caja = h("div", { clase: "rejilla" });
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por pieza, modelo o proveedor", "aria-label": "Buscar pieza por probar" });
    const pintar = () => listaPorPartes(caja, pruebas().filter((d) => (f.ver === "abiertas") === abiertaPrueba(d) && coincide(f.texto, d.nombre, d.modelos || "", d.proveedor || "", d.nota || "", d.lugar || "")).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), fichaPrueba,
      f.ver === "abiertas" ? "No hay piezas por probar. Anota aqui las que llegan nuevas o sacas de un donante y no sabes si sirven." : "Todavia no hay piezas probadas.");
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Pieza por probar", "", () => editarPrueba())), pestanas([["abiertas", "Pendientes"], ["cerradas", "Ya probadas"]], f.ver, (v) => { f.ver = v; pintar(); }),
      h("div", { clase: "buscar" }, texto), h("p", { clase: "nota" }, "Estas piezas no se venden ni cuentan en el inventario. Cuando compruebes que sirven, pasan a Piezas."), caja);
    pintar();
    return pintar;
  },
};
function fichaPrueba(d) {
  const c = cuantasPrueba(d), probar = sinProbar(d), buenas = buenasEsperando(d), esperan = porResponder(d);
  return h("article", { clase: "ficha" },
    h("div", { clase: "ficha-cabeza" }, d.imagen && h("img", { clase: "mini", src: d.imagen, alt: "", onclick: () => verFoto(d.imagen, d.nombre) }), h("div", null, h("strong", null, d.nombre),
      h("small", null, [d.origen === "donante" ? "De donante" : d.proveedor && "De " + d.proveedor, formatoDia(d.fecha), d.lugar && "Esta en " + d.lugar, puede("costos") && d.costo > 0 && "Costo " + moneda(d.costo) + " c/u"].filter(Boolean).join(". "))), pastilla(plural(d.partes.length, "pieza", "piezas"), "gris")),
    d.modelos && h("small", null, "Para " + d.modelos), d.nota && h("p", { clase: "comentario" }, d.nota),
    h("p", { clase: "pastillas" }, [["probar", "Por probar", "ambar"], ["buena", "Sirven, falta pasarlas", "verde"], ["paso", "En el inventario", "azul"], ["mala", "No sirvieron", "rojo"], ["devuelta", "Devueltas al proveedor", "morado"]].filter(([k]) => c[k]).map(([k, t, color]) => pastilla(t + ": " + c[k], color))),
    buenas.length > 0 && !puedePasar() && h("small", null, "Ya se probaron. Las pasa al inventario quien puede crear articulos y ver costos."),
    h("div", { clase: "acciones" }, probar.length > 0 && boton(probar.length > 1 ? "Sirven" : "Sirve", "verde", () => siSirve(d)), probar.length > 0 && boton(probar.length > 1 ? "No sirven" : "No sirve", "secundario peligro", () => noSirvePieza(d)),
      buenas.length > 0 && puedePasar() && boton("Pasar al inventario", "", () => pruebaAlInventario(d, buenas)), esperan.length > 0 && boton("Que dijo el proveedor", "secundario", () => respuestaProveedor(d)),
      boton("Historial", "secundario", () => historialPrueba(d)), boton("Editar", "secundario", () => editarPrueba(d))));
}

// Desde un donante llega "inicial" con lo que ya se sabe, y "delDonante" devuelve el donante sin esa pieza (o null si ya no la tiene)
function editarPrueba(d, inicial = {}, delDonante) {
  const a = { origen: "compra", ...inicial, ...(d || {}) }, veCosto = !d || puede(["costos", "compras"]);
  let imagen = a.imagen || "", articuloId = a.articuloId || "";
  const nombre = entrada("nombre", a.nombre, { required: true, maxlength: 80, placeholder: "Pantalla iPhone 11" });
  const modelos = campoModelos(a.modelos, "Los telefonos donde deberia servir.");
  const categoria = lista("categoria", [...new Set([...cfg.categorias.piezas, a.categoria].filter(Boolean))], a.categoria);
  const costo = veCosto && entradaDinero("costo", a.costo ?? ""), origen = lista("origen", [["compra", "Comprada a un proveedor"], ["donante", "Sacada de un donante"], ["otro", "Otro"]], a.origen);
  const vista = h("div", { clase: "vista" }), pago = h("div", { clase: "campo" }), deCompra = h("div");
  const pintarFoto = () => vista.replaceChildren(...(imagen ? [h("img", { src: imagen, alt: "Foto de la pieza" }), boton("Quitar imagen", "secundario", () => { imagen = ""; pintarFoto(); })] : []));
  const casilla = marca("pagar", "Anotar el pago: sale del dinero de reparaciones", true), metodo = campo("Se pago con", lista("metodo", metodos()));
  const revisar = () => { deCompra.hidden = origen.value !== "compra"; pago.hidden = !!d || origen.value !== "compra"; metodo.hidden = !casilla.querySelector("input").checked; };
  deCompra.append(campo("Proveedor", entrada("proveedor", a.proveedor, { list: "proveedores-prueba", maxlength: 80 })), h("datalist", { id: "proveedores-prueba" }, [...new Set([...db.proveedores.map((p) => p.nombre), ...pruebas().map((x) => x.proveedor)].filter(Boolean))].map((n) => h("option", { value: n }))));
  pago.append(casilla, metodo);
  origen.addEventListener("change", revisar);
  casilla.addEventListener("change", revisar);
  pintarFoto();
  revisar();
  const f = formulario({
    titulo: d ? "Editar pieza por probar" : "Pieza por probar", ancho: "media",
    campos: [campo("Que pieza es", nombre), !d && boton("Es una que ya tengo en Piezas", "secundario", async () => {
      const x = await elegirArticulo({ titulo: "Cual pieza", inventario: "piezas", filtro: (y) => y.inventario === "piezas" && !y.porImei });
      if (!x) return;
      articuloId = x.id; nombre.value = nombreCompleto(x); modelos.poner(separarComas(x.modelos));
      if (![...categoria.options].some((o) => o.value === x.categoria)) categoria.append(h("option", { value: x.categoria }, x.categoria));
      categoria.value = x.categoria;
      if (costo && !costo.value && x.costo > 0) costo.value = x.costo;
      if (!imagen && x.imagen) { imagen = x.imagen; pintarFoto(); }
    }),
      dos(campo(d ? "Agregar mas unidades" : "Cuantas", entradaEntero("cantidad", d ? 0 : a.cantidad || 1, { required: true, min: d ? 0 : 1, max: 200 })), campo("Categoria", categoria)), modelos.nodo,
      dos(campo("De donde viene", origen), costo && campo("Costo de cada una", costo)), deCompra, pago,
      dos(campo("Donde esta guardada", entrada("lugar", a.lugar, { maxlength: 60, placeholder: "Caja por probar" })), campo("Nota", entrada("nota", a.nota, { maxlength: 300 }))),
      h("div", { clase: "campo" }, h("span", null, "Foto (opcional)"), botonesFoto(async (archivo) => { imagen = await reducirImagen(archivo); pintarFoto(); }), vista)],
    extra: d && puede("editar") && boton("Eliminar", "secundario peligro", async () => { if (await confirmar('Eliminar "' + d.nombre + '" y su historial de pruebas?\nLo que ya paso al inventario no cambia. Las perdidas de sus piezas malas dejan de contar en el reporte.', "Eliminar", true)) { await guardar({}, { donantes: [d.id] }); refrescar(); f.cerrar(); } }),
    async alGuardar(x) {
      const actual = d && buscar("donantes", d.id), n = Math.min(200, Math.max(d ? 0 : 1, Math.round(numero(x.cantidad)))), valor = r2(numero(x.costo));
      if (d && !actual) { await avisar("Ya la eliminaron en otro equipo."); return; }
      const pagar = !d && x.origen === "compra" && x.pagar && valor > 0;
      const nueva = { ...(actual || { id: nuevoId(), fecha: ahoraISO(), prueba: true }), nombre: x.nombre, modelos: separarComas(x.modelos).join(", "), categoria: x.categoria, origen: x.origen, proveedor: x.origen === "compra" ? x.proveedor : "", lugar: x.lugar, nota: x.nota, imagen, articuloId: articuloId || "",
        ...(veCosto && { costo: valor }), partes: [...(actual?.partes || []), ...unidadesPrueba(x.nombre, n)] };
      const donante = delDonante && delDonante();
      if (delDonante && !donante) { await avisar("Esa pieza ya no esta disponible en el donante."); return; }
      await guardar({ donantes: [nueva, ...(donante ? [donante] : [])], ...(pagar && { dinero: [anotarDinero("compra", -r2(valor * n), x.metodo, "Por probar: " + n + " x " + x.nombre + (x.proveedor ? ", de " + x.proveedor : ""), { area: "reparaciones" })] }) });
      refrescar();
      mostrarAviso("Anotada en Piezas por probar");
    },
  });
}

async function siSirve(d) {
  const probar = sinProbar(d);
  if (puedePasar()) return pruebaAlInventario(d, probar);
  // Quien no puede crear articulos solo la aprueba: queda esperando a que la pasen
  formulario({
    titulo: "Sirve: " + d.nombre, guardar: "Ya la probe y sirve", ancho: "chica", campos: [campoCuantas(probar.length), campo("Nota", entrada("nota", "", { placeholder: "Probada en un iPhone 11" })), h("p", { clase: "nota" }, "Queda aprobada. Entra al inventario cuando la pase quien puede crear articulos.")],
    async alGuardar(x) {
      const nueva = moverUnidades(d, probar.slice(0, leerCuantas(x, probar.length)), { buena: true, detalle: x.nota });
      if (!nueva) { await avisar(YA_SE_MOVIO); return; }
      await guardar({ donantes: [nueva] });
      refrescar();
    },
  });
}
function pruebaAlInventario(d, unidades) {
  const piezas = db.articulos.filter((a) => a.inventario === "piezas" && !a.porImei).sort(porNombre), sugerida = buscar("articulos", d.articuloId) || piezas.find((a) => simple(nombreCompleto(a)) === simple(d.nombre));
  const existe = lista("articulo", [["", "Crear una pieza nueva"], ...piezas.map((a) => [a.id, nombreCompleto(a) + " (" + a.cantidad + ")"])], sugerida?.id || "");
  const nueva = h("div", { clase: "campo" }, campo("Nombre", entrada("nombre", d.nombre, { maxlength: 80 })), dos(campo("Categoria", lista("categoria", [...new Set([...cfg.categorias.piezas, d.categoria].filter(Boolean))], d.categoria)), campo(nombrePrecio("piezas"), entradaDinero("precio", ""))));
  const ver = () => { nueva.hidden = !!existe.value; };
  existe.addEventListener("change", ver);
  ver();
  formulario({
    titulo: d.nombre + " al inventario", guardar: "Pasar al inventario", ancho: "chica",
    campos: [campoCuantas(unidades.length), campo("Donde se suma", existe), nueva, h("p", { clase: "nota" }, d.costo > 0 ? "Entra con su costo de " + moneda(d.costo) + " cada una." : "Entra con costo $0.00.")],
    async alGuardar(x) {
      const suyas = unidades.slice(0, leerCuantas(x, unidades.length)), n = suyas.length, motivo = "Probada y aprobada" + (d.origen === "donante" ? ", de donante" : d.proveedor ? ", de " + d.proveedor : ""), costo = d.costo || 0;
      let a = x.articulo && buscar("articulos", x.articulo), cambios;
      if (a) {
        const m = moverStock([{ id: a.id, cantidad: n, costo: a.cantidad > 0 && (a.costo > 0 || !costo) ? r2((a.cantidad * a.costo + n * costo) / (a.cantidad + n)) : costo }], motivo);
        cambios = { articulos: m.articulos, movimientos: m.movimientos };
      } else {
        if (!x.nombre) { await avisar("Escribe el nombre de la pieza."); return false; }
        a = normalizar({ id: nuevoId(), sku: nuevoSku(), nombre: x.nombre, inventario: "piezas", categoria: x.categoria, modelos: d.modelos || "", imagen: d.imagen || "", precio: r2(numero(x.precio)), costo, cantidad: n, ...(d.origen === "donante" && { condicion: "recuperada", origen: d.nota || "" }) });
        if (articuloIgual(a)) { await avisar('"' + a.nombre + '" ya existe en Piezas. Eligela arriba, en Donde se suma.'); return false; }
        cambios = { articulos: [a], movimientos: [{ id: nuevoId(), fecha: ahoraISO(), articuloId: a.id, nombre: nombreCompleto(a), cambio: n, queda: n, motivo, usuario: usuarioNombre() }] };
      }
      const movida = moverUnidades(d, suyas, { estado: "sacada", buena: false, detalle: "Paso al inventario: " + nombreCompleto(a), articuloId: a.id });
      if (!movida) { await avisar(YA_SE_MOVIO); return; }
      await guardar({ ...cambios, donantes: [{ ...movida, articuloId: a.id }] });
      refrescar();
      mostrarAviso(plural(n, "pieza paso", "piezas pasaron") + " al inventario");
    },
  });
}
function noSirvePieza(d) {
  const probar = sinProbar(d), deProveedor = d.origen !== "donante", cuesta = deProveedor && (d.costo === null || d.costo > 0);
  formulario({
    titulo: "No sirve: " + d.nombre, guardar: "Anotar", ancho: "chica",
    campos: [campoCuantas(probar.length), campo("Que tiene", entrada("motivo", "", { required: true, placeholder: "Manchas, no da imagen" })),
      deProveedor && campo("Que se hace con ella", lista("que", [["perdida", cuesta ? "Se pierde: la tienda asume el costo" : "Se descarta"], ["devolver", "Se devuelve al proveedor"]]), cuesta && "La perdida se resta de la ganancia en Reportes. Si se devuelve, no cuenta hasta saber que respondio el proveedor.")],
    async alGuardar(x) {
      const nueva = moverUnidades(d, probar.slice(0, leerCuantas(x, probar.length)), { estado: "mala", detalle: x.motivo, devuelta: x.que === "devolver" });
      if (!nueva) { await avisar(YA_SE_MOVIO); return; }
      await guardar({ donantes: [nueva] });
      refrescar();
      mostrarAviso(x.que === "devolver" ? "Anotada como devuelta al proveedor" : "Anotada como mala");
    },
  });
}
function respuestaProveedor(d) {
  const esperan = porResponder(d), que = lista("que", [["cambio", "Dio otra: la nueva queda por probar"], ["dinero", "Devolvio el dinero"], ["no", "No respondio o no acepto: se pierde"]]);
  const total = entradaDinero("total", d.costo ? r2(d.costo * esperan.length) : "", { min: 0 }), dinero = dos(campo("Cuanto devolvio en total", total), campo("Entro en", lista("metodo", metodos())));
  const ver = () => { dinero.hidden = que.value !== "dinero"; };
  que.addEventListener("change", ver);
  ver();
  const f = formulario({
    titulo: "Que dijo el proveedor", ancho: "chica", campos: [h("p", { clase: "texto" }, d.nombre + (d.proveedor ? ", de " + d.proveedor : "")), campoCuantas(esperan.length), campo("Respuesta", que), dinero],
    async alGuardar(x) {
      const suyas = esperan.slice(0, leerCuantas(x, esperan.length)), n = suyas.length, monto = r2(numero(x.total));
      if (x.que === "dinero" && !(monto > 0)) { await avisar("Escribe cuanto devolvio."); return false; }
      const nueva = moverUnidades(d, suyas, { respuesta: x.que, ...(x.que === "dinero" && { devolvio: r2(monto / n) }) });
      if (!nueva) { await avisar(YA_SE_MOVIO); return; }
      if (x.que === "cambio") nueva.partes = [...nueva.partes, ...unidadesPrueba(d.nombre, n)];
      await guardar({ donantes: [nueva], ...(x.que === "dinero" && { dinero: [anotarDinero("compra", monto, x.metodo, "Devolvio el proveedor" + (d.proveedor ? " " + d.proveedor : "") + ": " + n + " x " + d.nombre, { area: "reparaciones" })] }) });
      refrescar();
    },
  });
  const cuantas = f.form.elements.n;
  if (cuantas && d.costo) cuantas.addEventListener("input", () => { total.value = r2(d.costo * numero(cuantas.value)); });
}
// Lo que paso con cada unidad. Se puede deshacer mientras no haya movido inventario ni dinero.
function historialPrueba(d) {
  const texto = (p) => (p.estado === "sacada" ? p.detalle : p.estado === "mala" ? "No sirvio" + (p.detalle ? ": " + p.detalle : "") + (p.devuelta ? ". Devuelta al proveedor" + ({ cambio: ", dio otra", dinero: ", devolvio el dinero", no: ", no acepto" }[p.respuesta] || "") : "") : "Sirve" + (p.detalle ? ": " + p.detalle : ""));
  const movidas = d.partes.filter((p) => p.estado !== "disponible" || p.buena).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  const v = ventana({ titulo: "Historial de " + d.nombre, ancho: "chica", cuerpo: movidas.length ? h("div", { clase: "lista" }, movidas.map((p) => h("div", { clase: "renglon" }, h("span", null, texto(p), h("small", null, [formatoFecha(p.fecha), p.usuario].filter(Boolean).join(", "))),
    p.estado !== "sacada" && !p.respuesta && boton("Deshacer", "secundario", async () => {
      if (!(await confirmar("Volver a dejarla por probar?", "Por probar"))) return;
      const nueva = moverUnidades(d, [p], { estado: "disponible", buena: false, devuelta: false, detalle: "" });
      v.cerrar();
      if (!nueva) return avisar(YA_SE_MOVIO);
      await guardar({ donantes: [nueva] });
      refrescar();
    })))) : h("p", { clase: "vacio" }, "Todavia no se ha probado ninguna.") });
}
