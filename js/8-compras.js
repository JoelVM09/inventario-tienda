// ===== 8. COMPRAS: proveedores y ordenes de compra =====

let caraCompras = "ordenes";
const totalCompra = (c) => sumar(c.items, (i) => i.costo * i.cantidad);
const numeroCompra = (c) => "C-" + (c.serie || "") + String(c.numero).padStart(4, "0");
const ESTADOS_COMPRA = { pendiente: ["Pendiente", "ambar"], recibida: ["Recibida", "verde"], cancelada: ["Cancelada", "gris"] };

VISTAS.compras = {
  titulo: "Compras", ico: "compras", permiso: "compras",
  dibujar(cont) {
    const caja = h("div", { clase: "rejilla" });
    const acciones = h("div", { clase: "acciones-vista" });
    const texto = h("input", { type: "search", placeholder: "Buscar pieza o proveedor", "aria-label": "Buscar precio" }), buscador = h("div", { clase: "buscar" }, texto);
    texto.addEventListener("input", esperar(() => pintar()));
    const fondos = h("div");
    const pintar = () => {
      buscador.hidden = caraCompras !== "precios";
      const s = caraCompras === "ordenes" && puedeVerFondos() && saldoFondos();
      rellenar(fondos, s && h("div", { clase: "datos" }, dato("Para piezas (de reparaciones)", moneda(s.reparaciones), s.reparaciones < 0 ? "malo" : ""), dato("Para accesorios (de ventas)", moneda(s.ventas), s.ventas < 0 ? "malo" : ""), dato("Para telefonos", moneda(s.celulares), s.celulares < 0 ? "malo" : "")));
      if (caraCompras === "precios") {
        acciones.replaceChildren(boton("+ Anotar precio", "", () => anotarPrecio()));
        pintarPrecios(caja, texto.value);
      } else if (caraCompras === "ordenes") {
        acciones.replaceChildren(boton("+ Nueva orden", "", () => editarCompra()), boton("Pedir lo que falta", "secundario", pedirFaltantes));
        listaPorPartes(caja, [...db.compras].sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), (c) => {
          const p = buscar("proveedores", c.proveedorId);
          return h("article", { clase: "ficha" },
            h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, p?.nombre || c.proveedor), h("small", null, numeroCompra(c) + ", " + formatoDia(c.fecha) + ". Con dinero de " + AREAS[areaCompra(c)].toLowerCase())), pastilla(...ESTADOS_COMPRA[c.estado])),
            h("ul", null, c.items.map((i) => h("li", null, i.cantidad + " x " + i.nombre + " a " + moneda(i.costo) + (i.garantiaDias ? ", garantia hasta " + formatoDia(sumarDias(i.garantiaDesde || c.fechaRecibida, i.garantiaDias)) : "")))),
            c.ordenId && buscar("ordenes", c.ordenId) && h("p", null, pastilla("Pedido especial", "morado"), " ", h("a", { href: "#/reparaciones/" + c.ordenId }, folio(buscar("ordenes", c.ordenId)) + ", " + buscar("ordenes", c.ordenId).cliente)),
            h("p", null, h("strong", null, "Total " + moneda(totalCompra(c))), " ", c.pagada ? pastilla("Pagada", "verde") : c.estado !== "cancelada" && pastilla("Sin pagar", "rojo") || ""),
            h("div", { clase: "acciones" },
              c.estado === "pendiente" && boton("Recibir mercancia", "", () => recibirCompra(c)),
              c.estado !== "cancelada" && !c.pagada && boton("Pagar", "secundario", () => pagarCompra(c)),
              c.estado === "pendiente" && p?.telefono && boton("Enviar pedido", "secundario", () => abrirWhatsApp(p.telefono, "Hola, le escribimos de " + cfg.negocio.nombre + ". Queremos pedir:\n" + c.items.map((i) => "- " + i.cantidad + " x " + i.nombre).join("\n"))),
              c.estado === "pendiente" && boton("Editar", "secundario", () => editarCompra(c)),
              c.estado === "pendiente" && !c.pagada && boton("Cancelar", "secundario peligro", async () => {
                if (await confirmar("Cancelar la orden " + numeroCompra(c) + "?", "Cancelar orden", true)) { await guardar({ compras: [{ ...c, estado: "cancelada" }] }); refrescar(); }
              })));
        }, "Todavia no hay ordenes de compra.");
      } else {
        acciones.replaceChildren(boton("+ Nuevo proveedor", "", () => editarProveedor()));
        listaPorPartes(caja, [...db.proveedores].sort(porNombre), (p) => {
          const suyas = db.compras.filter((c) => c.proveedorId === p.id && c.estado !== "cancelada");
          return h("article", { clase: "ficha" }, h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, p.nombre), h("small", null, [p.contacto, p.telefono].filter(Boolean).join(", ") || "Sin contacto"))),
            p.notas && h("p", { clase: "comentario" }, p.notas), h("small", null, plural(suyas.length, "orden", "ordenes") + ", " + moneda(sumar(suyas, totalCompra)) + ". Se le debe " + moneda(sumar(suyas.filter((c) => !c.pagada && c.estado === "recibida"), totalCompra))),
            h("div", { clase: "acciones" }, p.telefono && boton("WhatsApp", "verde", () => abrirWhatsApp(p.telefono, "Hola, le escribimos de " + cfg.negocio.nombre + ". "), "whatsapp"), boton("Editar", "secundario", () => editarProveedor(p))));
        }, "Todavia no hay proveedores.");
      }
    };
    agregar(cont, pestanas([["ordenes", "Ordenes de compra"], ["precios", "Precios"], ["proveedores", "Proveedores"]], caraCompras, (v) => { caraCompras = v; pintar(); }), acciones, fondos, buscador, caja);
    pintar();
    return pintar;
  },
};

function editarProveedor(p) {
  const f = formulario({
    titulo: p ? "Editar proveedor" : "Nuevo proveedor",
    campos: [campo("Nombre", entrada("nombre", p?.nombre, { required: true })), dos(campo("Telefono", entrada("telefono", p?.telefono, { type: "tel", maxlength: 30 })), campo("Persona de contacto", entrada("contacto", p?.contacto))),
      campo("Garantia que suele dar (dias)", entradaEntero("garantiaDias", p?.garantiaDias || "")), campo("Notas", area("notas", p?.notas, { placeholder: "Que vende, dias de entrega, condiciones" }))],
    extra: p && boton("Eliminar", "secundario peligro", async () => {
      if (await confirmar('Eliminar a "' + p.nombre + '"?\nSus ordenes de compra se conservan.', "Eliminar", true)) { await guardar({}, { proveedores: [p.id] }); refrescar(); f.cerrar(); }
    }),
    async alGuardar(d) { await guardar({ proveedores: [{ ...(p || { id: nuevoId() }), ...d, garantiaDias: Math.round(numero(d.garantiaDias)) }] }); refrescar(); },
  });
}

// extra.ordenId: es un pedido especial para esa reparacion
async function editarCompra(c, itemsIniciales, extra = {}) {
  const orden = buscar("ordenes", extra.ordenId || c?.ordenId);
  if (db.proveedores.length === 0) { await avisar("Primero agrega un proveedor."); caraCompras = "proveedores"; navegar(); return editarProveedor(); }
  const items = (c?.items || itemsIniciales || []).map((i) => ({ ...i }));
  const nuevos = new Map(); // productos creados aqui: se guardan junto con la orden, todo o nada
  const caja = h("div", { clase: "lista" });
  const poner = (a, cantidad, costo) => { items.push({ id: a.id, nombre: nombreCompleto(a), cantidad, costo }); pintar(); caja.dispatchEvent(new Event("input", { bubbles: true })); };
  const masBarato = (i) => { const p = preciosDe(i.id)[0]; return p && h("small", { clase: p.costo < i.costo ? "malo" : "" }, "Mas barato: " + nombreProveedor(p) + " a " + moneda(p.costo)); };
  const pintar = () => caja.replaceChildren(...items.map((i, n) => h("div", { clase: "renglon" }, (nuevos.get(i.id) || buscar("articulos", i.id))?.imagen && foto(nuevos.get(i.id) || buscar("articulos", i.id), "mini"), h("span", null, i.nombre, nuevos.has(i.id) && h("small", null, "Producto nuevo"), masBarato(i)),
    h("input", { type: "number", min: 1, step: 1, value: i.cantidad, "aria-label": "Cantidad de " + i.nombre, onchange: (ev) => { i.cantidad = Math.max(1, Math.round(numero(ev.target.value))); pintar(); } }),
    h("input", { type: "number", min: 0, step: "0.01", value: i.costo, "aria-label": "Costo de " + i.nombre, onchange: (ev) => { i.costo = r2(Math.max(0, numero(ev.target.value))); pintar(); } }),
    boton("Quitar", "secundario", () => { items.splice(n, 1); pintar(); }))), h("p", { clase: "nota" }, "Cantidad y costo de cada unidad. Total: " + moneda(totalCompra({ items }))));
  pintar();
  formulario({
    titulo: c ? "Editar " + numeroCompra(c) : orden ? "Pedido especial para " + folio(orden) : "Nueva orden de compra", ancho: "media",
    campos: [orden && h("p", { clase: "nota" }, "Para " + equipoTexto(orden) + " de " + orden.cliente + ". Al recibirla, la pieza se pone en esa reparacion."), campo("Proveedor", lista("proveedorId", [...db.proveedores].sort(porNombre).map((p) => [p.id, p.nombre]), c?.proveedorId)), caja,
      boton("+ Agregar articulo", "secundario", async () => {
        const a = await elegirArticulo({ titulo: "Que vas a comprar", filtro: (x) => !items.some((i) => i.id === x.id), detalle: (x) => "Quedan " + x.cantidad + ", ultimo costo " + moneda(x.costo), ...(orden && { inventario: "piezas" }) });
        if (a) poner(a, orden ? 1 : Math.max(1, a.minimo * 2 - a.cantidad), a.costo);
      }),
      puede("editar") ? boton("+ Producto nuevo", "secundario", () => productoNuevo((a, cantidad) => {
        const ya = items.find((i) => i.id === a.id);
        if (ya) { ya.cantidad += cantidad; return pintar(); }
        if (!buscar("articulos", a.id)) nuevos.set(a.id, a);
        poner(a, cantidad, a.costo);
      }, [...nuevos.values()].filter((a) => items.some((i) => i.id === a.id)), orden || items.some((i) => (nuevos.get(i.id) || buscar("articulos", i.id))?.inventario === "piezas"))) : h("p", { clase: "nota" }, "Si el articulo es nuevo, pide al dueño que lo cree en Inventario."), h("p", { clase: "nota" }, "Las piezas se pagan con el dinero de reparaciones, los accesorios con el de ventas y los telefonos con el suyo: van en ordenes separadas."), campo("Nota", entrada("nota", c?.nota))],
    async alGuardar(d) {
      if (items.length === 0) { await avisar("Agrega al menos un articulo."); return false; }
      const areas = new Set(items.map((i) => areaArticulo(nuevos.get(i.id) || buscar("articulos", i.id))));
      // una orden de antes de separar los telefonos puede traerlos junto con accesorios: esa sigue pagandose con lo de ventas
      const deAntes = c?.area === "ventas" && !areas.has("reparaciones") && c.items.some((i) => areaArticulo(buscar("articulos", i.id)) === "celulares");
      if (areas.size > 1 && !deAntes) { await avisar("Esta orden mezcla " + [...areas].map((x) => PARA_COMPRAR[x]).join(" y ").toLowerCase() + ". Haz una para cada cosa, porque se pagan con dinero distinto."); return false; }
      const crear = items.filter((i) => nuevos.has(i.id)).map((i) => ({ ...nuevos.get(i.id), costo: i.costo }));
      await guardar({ ...(crear.length && { articulos: crear }), compras: [{ ...(c || { id: nuevoId(), numero: siguiente("compras", "numero"), ...conSerie(), fecha: ahoraISO(), estado: "pendiente" }), ...d, proveedor: buscar("proveedores", d.proveedorId)?.nombre || "", items, area: deAntes ? "ventas" : [...areas][0], ...(orden && { ordenId: orden.id }) }],
        ...(orden && !c && enTaller(orden) && { ordenes: [conHistorial(buscar("ordenes", orden.id), "Pedido especial: " + items.map((i) => i.cantidad + " x " + i.nombre).join(", "), { estado: "pieza", fechaListo: "", piezaEsperada: items.map((i) => i.nombre).join(", ") })] }) });
      refrescar();
    },
  });
}

// Un producto que todavia no esta en el inventario. Entra con cantidad 0: las unidades se suman al recibir la orden.
function productoNuevo(alListo, recienCreados, dePiezas) {
  const categoria = lista("categoria", []);
  const donde = lista("inventario", [["telefonos", INVENTARIOS.telefonos], ["piezas", INVENTARIOS.piezas]], dePiezas || invActivo === "piezas" ? "piezas" : "telefonos");
  const textoPrecio = h("span");
  const cambiar = () => {
    categoria.replaceChildren(h("option", { value: "" }, "Selecciona"), ...cfg.categorias[donde.value].map((x) => h("option", { value: x }, x)));
    textoPrecio.textContent = nombrePrecio(donde.value);
  };
  donde.addEventListener("change", cambiar);
  categoria.required = true;
  cambiar();
  let imagen = "";
  const vista = h("div", { clase: "vista" });
  const pintarFoto = () => {
    vista.replaceChildren(...(imagen ? [h("img", { src: imagen, alt: "Foto del producto" }), boton("Quitar imagen", "secundario", () => { imagen = ""; pintarFoto(); })] : []));
    vista.dispatchEvent(new Event("input", { bubbles: true })); // para que avise si se cierra sin guardar
  };
  formulario({
    titulo: "Producto nuevo", guardar: "Agregar a la orden",
    campos: [
      campo("Nombre", entrada("nombre", "", { required: true, maxlength: 80 })),
      dos(campo("Donde va", donde), campo("Categoria", categoria)),
      dos(campo("Cantidad a pedir", entradaEntero("cantidad", 1, { required: true, min: 1 })), campo("Costo de cada uno", entradaDinero("costo", "", { required: true }))),
      dos(campo(textoPrecio, entradaDinero("precio", ""), "Puedes ponerlo despues."), campo("Stock minimo", entradaEntero("minimo", 0))),
      campo("Variante", entrada("variante", "", { maxlength: 60, placeholder: "Negro, 128 GB" })),
      h("div", { clase: "campo" }, h("span", null, "Foto (opcional)"), botonesFoto(async (archivo) => { imagen = await reducirImagen(archivo); pintarFoto(); }), vista),
      marca("porImei", "Vender por IMEI (telefonos)", false),
      h("p", { clase: "nota" }, "Se crea en el inventario con cantidad 0 al guardar la orden. Las unidades entran cuando la recibas."),
    ],
    async alGuardar(d) {
      const cantidad = Math.max(1, Math.round(numero(d.cantidad)));
      const nuevo = normalizar({ id: nuevoId(), sku: nuevoSku(recienCreados), nombre: d.nombre, inventario: d.inventario, categoria: d.categoria, variante: d.variante, imagen, cantidad: 0, minimo: Math.max(0, Math.round(numero(d.minimo))),
        costo: r2(numero(d.costo)), precio: r2(numero(d.precio)), porImei: d.porImei });
      const igual = [...db.articulos, ...recienCreados].find((a) => a.inventario === nuevo.inventario && simple(nombreCompleto(a)) === simple(nombreCompleto(nuevo)));
      if (igual) {
        if (!(await confirmar('Ya existe "' + nombreCompleto(igual) + '" en ' + INVENTARIOS[igual.inventario] + ". Se pide ese, sin crear otro." + (imagen ? "\nLa foto que elegiste no se usa: cambiala en Inventario, Editar." : ""), "Usar el que existe"))) return false;
        return alListo(igual, cantidad);
      }
      alListo(nuevo, cantidad);
    },
  });
}

const PARA_COMPRAR = { ventas: "Accesorios", celulares: "Telefonos", reparaciones: "Piezas" };
async function pedirFaltantes() {
  let faltan = db.articulos.filter((a) => seVende(a) && a.estado !== "disponible" && !db.compras.some((c) => c.estado === "pendiente" && c.items.some((i) => i.id === a.id))).sort(porNombre);
  if (faltan.length === 0) return avisar("No hay articulos agotados o con stock bajo que no esten ya pedidos.");
  const areas = [...new Set(faltan.map(areaArticulo))];
  if (areas.length > 1) { // van en ordenes separadas, cada una con su dinero
    const cual = await preguntar("Que vas a pedir?", h("p", { clase: "texto" }, "Se pagan con dinero distinto, asi que van en ordenes separadas."), areas.map((x) => [PARA_COMPRAR[x] + " (" + faltan.filter((a) => areaArticulo(a) === x).length + ")", "secundario", x]));
    if (!cual) return;
    faltan = faltan.filter((a) => areaArticulo(a) === cual);
  }
  editarCompra(null, faltan.map((a) => ({ id: a.id, nombre: nombreCompleto(a), cantidad: Math.max(1, a.minimo * 2 - a.cantidad), costo: a.costo })));
}

function recibirCompra(c) {
  const proveedor = buscar("proveedores", c.proveedorId);
  const recibidos = {}; // por numero de linea: los telefonos con su IMEI, color y GB
  const garantiaUsual = (i) => { const p = db.precios.filter((x) => x.articuloId === i.id && x.proveedorId === c.proveedorId && x.garantiaDias).sort((a, b) => b.fecha.localeCompare(a.fecha))[0]; return p?.garantiaDias || proveedor?.garantiaDias || ""; };
  formulario({
    titulo: "Recibir " + numeroCompra(c), guardar: "Sumar al inventario", ancho: "media",
    campos: [h("p", { clase: "nota" }, "Confirma lo que llego de verdad. El precio de compra se actualiza con el promedio entre lo que tenias y lo que llego."),
      c.items.map((i, n) => {
        const a = buscar("articulos", i.id);
        return h("fieldset", null, h("legend", null, i.nombre + (a ? "" : " (ya no existe)")), a && dos(campo("Llegaron", entradaEntero("n" + n, i.cantidad, { required: true })), campo("Costo por unidad", entradaDinero("c" + n, i.costo, { required: true }))),
          a && dos(campo("Garantia del proveedor (dias)", entradaEntero("g" + n, garantiaUsual(i)), "Vacio si no da."), campo("Empieza el", entrada("d" + n, fechaLocal(), { type: "date" }))),
          a?.porImei && (recibidos[n] = zonaTelefonos()).nodo, a?.inventario === "piezas" && !a.porImei && puede(VISTAS.porprobar.permiso) && marca("p" + n, "Dejarlas por probar: no entran al inventario hasta saber si sirven", false));
      })],
    async alGuardar(d) {
      const cambios = [], items = [], precios = [], porProbar = [];
      for (const [n, i] of c.items.entries()) {
        const a = buscar("articulos", i.id);
        const cantidad = Math.round(numero(d["n" + n])), costo = r2(numero(d["c" + n]));
        if (!a || cantidad <= 0) continue;
        const poner = a.porImei ? recibidos[n].leer() : [];
        if (a.porImei && poner.length !== cantidad) { await avisar(i.nombre + ": escribe " + plural(cantidad, "IMEI", "IMEI") + ", hay " + poner.length + "."); return false; }
        const repetido = poner.map((x) => x.imei).find((x) => db.articulos.some((y) => y.imeis.some((z) => z.imei === x)));
        if (repetido) { await avisar("El IMEI " + repetido + " ya esta en el inventario."); return false; }
        const promedio = a.cantidad > 0 && a.costo > 0 ? r2((a.cantidad * a.costo + cantidad * costo) / (a.cantidad + cantidad)) : costo;
        const garantiaDias = Math.round(numero(d["g" + n])), desde = new Date((d["d" + n] || fechaLocal()) + "T12:00:00").toISOString();
        const lote = { proveedor: proveedor?.nombre || c.proveedor || "Proveedor", desde, hasta: garantiaDias > 0 ? sumarDias(desde, garantiaDias) : "" };
        if (d["p" + n]) porProbar.push({ id: nuevoId() + n, fecha: ahoraISO(), prueba: true, nombre: nombreCompleto(a), modelos: a.modelos, categoria: a.categoria, origen: "compra", proveedor: lote.proveedor, lugar: "", nota: "Compra " + numeroCompra(c), imagen: "", articuloId: a.id, costo, partes: unidadesPrueba(nombreCompleto(a), cantidad) });
        else cambios.push({ id: a.id, cantidad, poner, costo: promedio, lote });
        items.push({ ...i, cantidad, costo, ...(garantiaDias > 0 && { garantiaDias, garantiaDesde: desde }) });
        precios.push({ id: nuevoId() + n, articuloId: a.id, nombre: nombreCompleto(a), proveedorId: c.proveedorId, proveedor: lote.proveedor, costo, garantiaDias, nota: "", fecha: ahoraISO() });
      }
      if (cambios.length + porProbar.length === 0) { await avisar("No hay nada que recibir."); return false; }
      const m = moverStock(cambios, "Compra " + numeroCompra(c));
      // si llego menos de lo pedido, la orden queda con lo que llego: es lo que se debe pagar
      const nueva = { ...buscar("compras", c.id), items, estado: "recibida", fechaRecibida: ahoraISO() };
      await guardar({ articulos: m.articulos, movimientos: m.movimientos, compras: [nueva], precios, ...(porProbar.length && { donantes: porProbar }) });
      refrescar();
      mostrarAviso(porProbar.length ? "Recibida. Lo que falta probar esta en Piezas por probar" : "Mercancia sumada al inventario");
      if (!nueva.pagada && (await confirmar("Registrar ahora el pago de " + moneda(totalCompra(nueva)) + "?", "Pagar"))) await pagarCompra(nueva);
      const orden = nueva.ordenId && buscar("ordenes", nueva.ordenId);
      const entraron = items.filter((i) => cambios.some((x) => x.id === i.id));
      if (orden && entraron.length && enTaller(orden) && puede("reparaciones") && (await confirmar("Llego la pieza para " + folio(orden) + " (" + equipoTexto(orden) + " de " + orden.cliente + ").", "Ponerla en la reparacion"))) for (const i of entraron) await usarPieza(orden, buscar("articulos", i.id), i.cantidad);
      const esperan = db.espera.filter((e) => e.estado === "esperando" && llegoPara(e).some((a) => entraron.some((i) => i.id === a.id)));
      if (esperan.length && puede(VISTAS.espera.permiso) && (await confirmar("Llego algo que esperaban: " + esperan.map((e) => e.cliente + " (" + e.que + ")").join(", ") + ".", "Ver lista de espera"))) location.hash = "#/espera";
    },
  });
}

async function pagarCompra(c) {
  const area = areaCompra(c), hay = puedeVerFondos() ? saldoFondos()[area] : null, total = totalCompra(c);
  if (hay !== null && hay < total && !(await confirmar("No alcanza: " + AREAS[area].toLowerCase() + " tiene " + moneda(hay) + " y esta orden cuesta " + moneda(total) + ".\nSi sigues, queda en negativo. Tambien puedes pasar dinero de una parte a otra en Caja y gastos.", "Pagar igual", true))) return;
  const como = await elegirMetodo("Pagar " + moneda(total), "Sale del dinero de " + AREAS[area].toLowerCase() + (hay !== null ? ", que tiene " + moneda(hay) : "") + ".");
  if (!como) return;
  await guardar({ compras: [{ ...buscar("compras", c.id), pagada: ahoraISO() }], dinero: [anotarDinero("compra", -totalCompra(c), como, "Compra " + numeroCompra(c) + " a " + (c.proveedor || "proveedor"), { ref: c.id, area })] });
  refrescar();
  mostrarAviso("Pago registrado");
}
