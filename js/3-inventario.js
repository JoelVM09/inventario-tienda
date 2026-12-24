// ===== 3. INVENTARIO: articulos, variantes, combos, etiquetas, conteo y movimientos =====

let invActivo = localStorage.getItem("inventario_activo") === "piezas" ? "piezas" : "telefonos";
const filtrosInv = { texto: "", estado: "todos", categoria: "todas", orden: "nombre", precioCero: false };

const ORDENES = {
  nombre: porNombre,
  "cantidad-asc": (a, b) => a.cantidad - b.cantidad,
  "cantidad-desc": (a, b) => b.cantidad - a.cantidad,
  "precio-asc": (a, b) => a.precio - b.precio,
  "precio-desc": (a, b) => b.precio - a.precio,
  ubicacion: (a, b) => (a.ubicacion || "zzz").localeCompare(b.ubicacion || "zzz", "es", { numeric: true }) || porNombre(a, b),
};
const CONDICIONES = [["nuevo", "Nuevo"], ["usado", "Usado"], ["recuperada", "Recuperado de otro equipo"]];
const textoArticulo = (a) => [a.nombre, a.variante, a.sku, a.categoria, a.modelos, a.ubicacion, a.comentario, a.imeis.map((i) => i.imei).join(" ")].join(" ");
const sinPrecio = (a) => a.precio === 0 || (a.costo === 0 && a.condicion !== "recuperada"); // una pieza recuperada si puede costar 0

function articulosFiltrados() {
  const f = filtrosInv;
  return db.articulos.filter((a) =>
    a.inventario === invActivo &&
    (f.estado === "todos" || a.estado === f.estado) &&
    (f.categoria === "todas" || a.categoria === f.categoria) &&
    (!f.precioCero || sinPrecio(a)) &&
    coincide(f.texto, textoArticulo(a))
  ).sort(ORDENES[f.orden]);
}

// Abre el inventario con un filtro puesto (lo usan las notificaciones del panel)
function irAInventario(filtro, inventario) {
  Object.assign(filtrosInv, { texto: "", estado: "todos", categoria: "todas", precioCero: false }, filtro);
  if (inventario) cambiarInventario(inventario);
  if (location.hash === "#/inventario") navegar(); else location.hash = "#/inventario";
}
function cambiarInventario(cual) {
  invActivo = cual;
  localStorage.setItem("inventario_activo", cual);
}

const foto = (a, clase = "foto") => (a.imagen
  ? h("img", { clase, src: a.imagen, alt: "", loading: "lazy", decoding: "async" })
  : h("div", { clase: clase + " sin-foto" }, icono(a.inventario === "piezas" ? "reparar" : "inventario")));

function tarjetaArticulo(a) {
  const ganancia = r2(a.precio - a.costo);
  return h("article", { clase: "tarjeta " + a.estado },
    foto(a),
    h("div", { clase: "tarjeta-info" },
      h("h3", null, a.nombre),
      h("p", { clase: "detalle" },
        a.variante && pastilla(a.variante, "morado"), pastilla(a.categoria, "azul"),
        a.condicion !== "nuevo" && pastilla(a.condicion === "usado" ? "Usado" : "Recuperado", "ambar"),
        a.ubicacion && h("span", { clase: "lugar" }, icono("lugar"), a.ubicacion),
        a.sku && h("span", null, "SKU " + a.sku)),
      a.comentario && h("p", { clase: "comentario" }, icono("comentario"), a.comentario),
      h("div", { clase: "tarjeta-fila" },
        h("strong", { clase: "precio" }, a.precio === 0 ? "Sin precio" : moneda(a.precio)),
        h("span", { clase: "estado " + a.estado }, a.estado === "agotado" ? "Agotado" : a.cantidad + (a.estado === "bajo" ? " (bajo)" : " en stock"))),
      puede("costos") && h("p", { clase: "margen" + (ganancia < 0 ? " perdida" : "") },
        "Compra " + moneda(a.costo) + ", ganancia " + moneda(ganancia))),
    h("div", { clase: "tarjeta-pie" },
      puede("editar") && boton("Editar", "secundario", () => editarArticulo(a)),
      puede("caja") && h("button", {
        type: "button", clase: "suave", disabled: a.cantidad === 0, onclick: () => agregarAlCarrito(a),
      }, a.cantidad === 0 ? "Agotado" : "Agregar a caja"))
  );
}

VISTAS.inventario = {
  titulo: "Inventario", ico: "inventario",
  dibujar(cont) {
    const f = filtrosInv;
    const resumen = h("div", { clase: "chips deslizar" });
    const inversion = h("div", { clase: "datos" });
    const rejilla = h("div", { clase: "rejilla" });
    const categorias = lista("categoria", [], null, { "aria-label": "Filtrar por categoria" });
    const estado = lista("estado", [["todos", "Todo estado"], ["disponible", "Disponible"], ["bajo", "Stock bajo"], ["agotado", "Agotado"]], f.estado, { "aria-label": "Filtrar por estado" });
    const orden = lista("orden", [["nombre", "Nombre (A-Z)"], ["ubicacion", "Ubicacion en tienda"], ["cantidad-asc", "Menos cantidad"],
      ["cantidad-desc", "Mas cantidad"], ["precio-asc", "Menor precio"], ["precio-desc", "Mayor precio"]], f.orden, { "aria-label": "Ordenar" });
    const buscador = h("input", { type: "search", value: f.texto, placeholder: "Buscar por nombre, modelo, SKU, IMEI o ubicacion", "aria-label": "Buscar articulo" });

    const chip = (texto, n, clase, activo, alTocar) => h("button", { type: "button", clase: "chip " + clase, "aria-pressed": String(activo), onclick: alTocar },
      h("strong", null, String(n)), h("span", null, texto));
    const alternar = (e) => { f.estado = f.estado === e ? "todos" : e; f.precioCero = false; estado.value = f.estado; pintar(); };

    const pintar = () => {
      const todos = db.articulos.filter((a) => a.inventario === invActivo);
      const usadas = [...new Set([...cfg.categorias[invActivo], ...todos.map((a) => a.categoria)])];
      if (f.categoria !== "todas" && !usadas.includes(f.categoria)) f.categoria = "todas";
      categorias.replaceChildren(h("option", { value: "todas" }, "Categorias"), ...usadas.map((c) => h("option", { value: c }, c)));
      categorias.value = f.categoria;
      const cero = todos.filter(sinPrecio).length;
      resumen.replaceChildren(
        chip("Articulos", todos.length, "", f.estado === "todos" && !f.precioCero, () => { f.estado = "todos"; f.precioCero = false; estado.value = "todos"; pintar(); }),
        chip("Stock bajo", todos.filter((a) => a.estado === "bajo").length, "ambar", f.estado === "bajo", () => alternar("bajo")),
        chip("Agotados", todos.filter((a) => a.estado === "agotado").length, "rojo", f.estado === "agotado", () => alternar("agotado")),
        ...(cero > 0 && puede("costos") ? [chip("Con precio en 0", cero, "morado", f.precioCero, () => { f.precioCero = !f.precioCero; f.estado = "todos"; estado.value = "todos"; pintar(); })] : [])
      );
      if (puede("costos")) {
        const invertido = sumar(todos, (a) => a.cantidad * a.costo), venta = sumar(todos, (a) => a.cantidad * a.precio);
        inversion.replaceChildren(dato("Invertido", moneda(invertido)), dato("Valor de venta", moneda(venta)),
          dato("Ganancia posible", moneda(r2(venta - invertido)), venta < invertido ? "malo" : "bueno"));
      }
      listaPorPartes(rejilla, articulosFiltrados(), tarjetaArticulo, todos.length === 0
        ? "Todavia no hay articulos aqui. Usa Nuevo articulo para agregar el primero."
        : "Ningun articulo coincide con la busqueda o los filtros.");
    };

    buscador.addEventListener("input", esperar(() => { f.texto = buscador.value; pintar(); }));
    categorias.addEventListener("change", () => { f.categoria = categorias.value; pintar(); });
    estado.addEventListener("change", () => { f.estado = estado.value; pintar(); });
    orden.addEventListener("change", () => { f.orden = orden.value; pintar(); });

    agregar(cont, 
      pestanas(Object.entries(INVENTARIOS), invActivo, (v) => { cambiarInventario(v); f.categoria = "todas"; pintar(); }),
      h("div", { clase: "buscar" }, buscador), resumen,
      h("div", { clase: "acciones-vista deslizar" },
        puede("editar") && boton("+ Nuevo articulo", "", () => editarArticulo()),
        puede("editar") && boton("Variantes", "secundario", crearVariantes),
        puede("editar") && boton("Combos", "secundario", verCombos),
        boton("Etiquetas", "secundario", verEtiquetas),
        puede("editar") && boton("Conteo fisico", "secundario", conteoFisico),
        boton("Movimientos", "secundario", () => verMovimientos()),
        puede("costos") && boton("Excel", "secundario", exportarInventario)),
      puede("costos") && h("details", { clase: "mas-datos" }, h("summary", null, "Cuanto vale este inventario"), inversion),
      h("div", { clase: "filtros" }, estado, categorias, orden), rejilla);
    pintar();
    return pintar;
  },
};

// ----- Formulario de articulo -----
function editarArticulo(original, inicial = {}) {
  const a = normalizar({ nombre: "", cantidad: 0, precio: 0, inventario: invActivo, ...inicial, ...(original ? buscar("articulos", original.id) : {}) });
  let imagen = a.imagen;
  const opcionesCategoria = (inv) => [...new Set([...cfg.categorias[inv], ...(a.categoria && a.inventario === inv && original ? [a.categoria] : [])])];
  const categoria = lista("categoria", opcionesCategoria(a.inventario), original || inicial.categoria ? a.categoria : "", { required: true });
  if (!original && !inicial.categoria) { categoria.prepend(h("option", { value: "" }, "Selecciona una categoria")); categoria.value = ""; }

  const vista = h("div", { clase: "vista" });
  const pintarFoto = () => vista.replaceChildren(...(imagen
    ? [h("img", { src: imagen, alt: "Vista previa" }), boton("Quitar imagen", "secundario", () => { imagen = ""; pintarFoto(); })] : []));
  pintarFoto();

  const cantidad = entradaEntero("cantidad", a.cantidad, { required: true });
  const imeis = area("imeis", a.imeis.map((i) => i.imei).join("\n"), { rows: 4, maxlength: 20000, placeholder: "Un IMEI por linea" });
  const zonaImeis = campo("IMEI de cada telefono", imeis, "La cantidad se calcula sola: un IMEI por linea.");
  const porImei = marca("porImei", "Vender por IMEI (telefonos)", a.porImei);
  const casilla = porImei.querySelector("input");
  const contarImeis = () => {
    zonaImeis.hidden = !casilla.checked;
    cantidad.readOnly = casilla.checked;
    if (casilla.checked) cantidad.value = separarComas(imeis.value).length;
  };
  casilla.addEventListener("change", contarImeis);
  imeis.addEventListener("input", contarImeis);
  contarImeis();

  const nuevaCategoria = boton("+ Categoria", "secundario", async () => {
    const nombre = await pedir("Nueva categoria", "Nombre", "", { maxlength: 40 });
    if (!nombre) return;
    const actuales = cfg.categorias[a.inventario];
    const existente = actuales.find((c) => simple(c) === simple(nombre));
    if (!existente) {
      await guardarConfig({ categorias: { [a.inventario]: [...actuales, nombre] } });
      categoria.append(h("option", { value: nombre }, nombre));
    }
    categoria.value = existente || nombre;
  });
  const ubicaciones = [...new Set(db.articulos.map((x) => x.ubicacion).filter(Boolean))].sort();

  const f = formulario({
    titulo: original ? "Editar articulo" : "Nuevo articulo en " + INVENTARIOS[a.inventario],
    ancho: "media",
    campos: [
      campo("Nombre", entrada("nombre", a.nombre, { required: true, maxlength: 80 })),
      campo("Categoria", categoria), nuevaCategoria,
      dos(campo("Cantidad", cantidad), campo("Stock minimo", entradaEntero("minimo", a.minimo, { required: true }), "Avisa cuando queden estas o menos.")),
      dos(puede("costos") && campo("Precio de compra", entradaDinero("costo", a.costo, { required: true })), campo("Precio de venta", entradaDinero("precio", a.precio, { required: true }))),
      dos(campo("Ubicacion en la tienda", entrada("ubicacion", a.ubicacion, { maxlength: 60, list: "ubicaciones", placeholder: "Vitrina 2, gancho 5" })),
        campo("Codigo (SKU)", entrada("sku", a.sku, { maxlength: 40 }))),
      h("datalist", { id: "ubicaciones" }, ubicaciones.map((u) => h("option", { value: u }))),
      campo("Comentario", area("comentario", a.comentario, { rows: 2, maxlength: 500 })),
      h("div", { clase: "campo" }, h("span", null, "Imagen"), botonesFoto(async (archivo) => { imagen = await reducirImagen(archivo); pintarFoto(); }), vista),
      h("details", { clase: "mas-datos", open: a.porImei || !!a.modelos || a.condicion !== "nuevo" }, h("summary", null, "Mas datos: compatibilidad, variante, IMEI y garantia"),
        campo("Modelos compatibles", entrada("modelos", a.modelos, { maxlength: 500, placeholder: "iPhone 11, iPhone XR" }), "Separados por coma. Los usa el buscador de compatibilidad."),
        dos(campo("Variante", entrada("variante", a.variante, { maxlength: 60, placeholder: "Negro, 128 GB" })),
          campo("Garantia al vender (dias)", entradaEntero("garantiaDias", a.garantiaDias))),
        dos(campo("Condicion", lista("condicion", CONDICIONES, a.condicion)),
          campo("Viene de (equipo de origen)", entrada("origen", a.origen, { maxlength: 100, placeholder: "iPhone 8 con placa dañada" }))),
        porImei, zonaImeis),
    ],
    extra: original && [
      boton("Copiar como variante", "secundario", () => { f.cerrar(); editarArticulo(null, { ...a, id: undefined, sku: "", cantidad: 0, imeis: [], variante: "", familia: a.familia || a.nombre }); }),
      boton("Ver movimientos", "secundario", () => verMovimientos(a.id)),
      boton("Eliminar articulo", "secundario peligro", async () => { if (await eliminarArticulo(a)) f.cerrar(); }),
    ],
    async alGuardar(d) {
      const actual = original ? buscar("articulos", original.id) : null;
      if (original && !actual) { await avisar("Este articulo ya fue eliminado."); return; }
      if (d.sku && db.articulos.some((x) => simple(x.sku) === simple(d.sku) && x.id !== actual?.id)) {
        await avisar("Ya existe otro articulo con ese SKU.");
        return false;
      }
      const antes = d.porImei ? a.imeis.map((i) => i.imei) : [];
      const escritos = d.porImei ? separarComas(d.imeis) : [];
      // si no los tocaste, valen los de ahora (pudo venderse uno en otro equipo mientras editabas)
      const listaImeis = actual && d.porImei && a.porImei && antes.join() === escritos.join() ? actual.imeis.map((i) => i.imei) : escritos;
      const escrita = Math.round(numero(d.cantidad));
      const repetido = listaImeis.find((i) => db.articulos.some((x) => x.id !== actual?.id && x.imeis.some((y) => y.imei === i)));
      if (repetido) { await avisar("El IMEI " + repetido + " ya esta en otro articulo."); return false; }
      const nuevo = normalizar({
        ...(actual || { id: nuevoId(), inventario: a.inventario, familia: a.familia }),
        nombre: d.nombre, categoria: d.categoria, sku: d.sku, ubicacion: d.ubicacion, comentario: d.comentario, imagen,
        cantidad: actual && escrita === a.cantidad ? actual.cantidad : Math.max(0, escrita), minimo: Math.max(0, Math.round(numero(d.minimo))),
        costo: d.costo === undefined ? a.costo : r2(numero(d.costo)), precio: r2(numero(d.precio)),
        modelos: separarComas(d.modelos).join(", "), variante: d.variante, garantiaDias: Math.round(numero(d.garantiaDias)),
        condicion: d.condicion, origen: d.origen, porImei: d.porImei, imeis: listaImeis.map((imei) => ({ imei })),
      });
      if (nuevo.precio < nuevo.costo && puede("costos") && !(await confirmar(
        "El precio de venta (" + moneda(nuevo.precio) + ") es menor que el de compra (" + moneda(nuevo.costo) + "). Venderias con perdida.", "Guardar igual"))) return false;
      const cambio = nuevo.cantidad - (actual ? actual.cantidad : 0);
      const cambios = { articulos: [nuevo] };
      if (cambio !== 0) cambios.movimientos = [{
        id: nuevoId(), fecha: ahoraISO(), articuloId: nuevo.id, nombre: nombreCompleto(nuevo), cambio, queda: nuevo.cantidad,
        motivo: actual ? "Ajuste al editar" : "Articulo nuevo", usuario: usuarioNombre(),
      }];
      await guardar(cambios);
      refrescar();
      mostrarAviso("Articulo guardado");
    },
  });
}

async function eliminarArticulo(a) {
  if (!(await confirmar('Eliminar "' + nombreCompleto(a) + '"?\nEsta accion no se puede deshacer. Las ventas pasadas no cambian.', "Eliminar", true))) return false;
  const actual = buscar("articulos", a.id);
  await guardar({
    movimientos: [{ id: nuevoId(), fecha: ahoraISO(), articuloId: a.id, nombre: nombreCompleto(a), cambio: -(actual?.cantidad || 0), queda: 0, motivo: "Articulo eliminado", usuario: usuarioNombre() }],
  }, { articulos: [a.id] });
  refrescar();
  return true;
}

// ----- Elegir un articulo de una lista (lo usan combos, compras y reparaciones) -----
function elegirArticulo({ titulo, filtro = () => true, inventario, detalle }) {
  return new Promise((resolver) => {
    let elegido = null;
    let cual = inventario || "todos";
    const texto = h("input", { type: "search", placeholder: "Buscar articulo", "aria-label": "Buscar articulo" });
    const caja = h("div", { clase: "lista" });
    const pintar = () => listaPorPartes(caja,
      db.articulos.filter((a) => (cual === "todos" || a.inventario === cual) && filtro(a) && coincide(texto.value, textoArticulo(a))).sort(porNombre),
      (a) => h("button", { type: "button", clase: "fila-elegir", onclick: () => { elegido = a; v.cerrar(); } },
        foto(a, "mini"), h("span", null, h("strong", null, nombreCompleto(a)),
          h("small", null, detalle ? detalle(a) : "Quedan " + a.cantidad + (a.ubicacion ? ", " + a.ubicacion : "")))),
      "Ningun articulo coincide.", 25);
    const v = ventana({
      titulo, alCerrar: () => resolver(elegido),
      cuerpo: [pestanas([["todos", "Todos"], ...Object.entries(INVENTARIOS)], cual, (x) => { cual = x; pintar(); }), texto, caja],
    });
    texto.addEventListener("input", esperar(pintar));
    pintar();
    texto.focus();
  });
}

// ----- Variantes: crea de una vez todas las combinaciones (color x capacidad) -----
function crearVariantes() {
  const cuenta = h("p", { clase: "nota" });
  const f = formulario({
    titulo: "Crear variantes", guardar: "Crear variantes", ancho: "media",
    campos: [
      h("p", { clase: "nota" }, "Ejemplo: colores Negro, Azul y capacidades 64 GB, 128 GB crean 4 articulos, cada uno con su propia cantidad."),
      campo("Nombre del producto", entrada("nombre", "", { required: true, maxlength: 80 })),
      campo("Categoria", lista("categoria", cfg.categorias[invActivo])),
      campo("Opcion 1 (colores)", entrada("uno", "", { required: true, maxlength: 400, placeholder: "Negro, Azul, Rojo" })),
      campo("Opcion 2 (modelo, talla o capacidad)", entrada("otra", "", { maxlength: 400, placeholder: "64 GB, 128 GB" })),
      dos(campo("Precio de compra", entradaDinero("costo", 0, { required: true })), campo("Precio de venta", entradaDinero("precio", 0, { required: true }))),
      dos(campo("Cantidad de cada una", entradaEntero("cantidad", 0, { required: true })), campo("Stock minimo", entradaEntero("minimo", 0, { required: true }))),
      campo("Ubicacion en la tienda", entrada("ubicacion", "", { maxlength: 60 })), cuenta,
    ],
    async alGuardar(d) {
      const variantes = combinar(d);
      if (variantes.length === 0) { await avisar("Escribe al menos una opcion."); return false; }
      if (variantes.length > 100) { await avisar("Son " + variantes.length + " combinaciones. El maximo es 100 por vez."); return false; }
      const articulos = variantes.map((variante) => normalizar({
        id: nuevoId(), inventario: invActivo, nombre: d.nombre, familia: d.nombre, variante, categoria: d.categoria, ubicacion: d.ubicacion,
        costo: r2(numero(d.costo)), precio: r2(numero(d.precio)), cantidad: Math.round(numero(d.cantidad)), minimo: Math.round(numero(d.minimo)),
      }));
      await guardar({
        articulos,
        movimientos: articulos.filter((a) => a.cantidad > 0).map((a) => ({
          id: nuevoId(), fecha: ahoraISO(), articuloId: a.id, nombre: nombreCompleto(a), cambio: a.cantidad, queda: a.cantidad, motivo: "Articulo nuevo", usuario: usuarioNombre(),
        })),
      });
      refrescar();
      mostrarAviso(plural(articulos.length, "variante creada", "variantes creadas"));
    },
  });
  const combinar = (d) => {
    const a = separarComas(d.uno), b = separarComas(d.otra);
    return b.length ? a.flatMap((x) => b.map((y) => x + ", " + y)) : a;
  };
  f.form.addEventListener("input", () => { cuenta.textContent = "Se crearan " + plural(combinar(datosDe(f.form)).length, "articulo.", "articulos."); });
}

// ----- Combos (forro + protector a un precio especial) -----
const precioSuelto = (c) => sumar(c.items, (i) => (buscar("articulos", i.id)?.precio || 0) * i.cantidad);
const combosPosibles = (c) => Math.min(...c.items.map((i) => Math.floor((buscar("articulos", i.id)?.cantidad || 0) / i.cantidad)));
function verCombos() {
  const caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja, [...db.combos].sort(porNombre), (c) => h("article", { clase: "ficha" },
    h("div", { clase: "ficha-cabeza" }, h("strong", null, c.nombre), h("strong", null, moneda(c.precio))),
    h("small", null, c.items.map((i) => i.cantidad + " x " + (buscar("articulos", i.id) ? nombreCompleto(buscar("articulos", i.id)) : "(eliminado)")).join(" + ")),
    h("small", null, "Por separado cuesta " + moneda(precioSuelto(c)) + ". Alcanza para " + combosPosibles(c) + "."),
    h("div", { clase: "acciones" }, boton("Editar", "secundario", () => editarCombo(c, pintar)),
      boton("Eliminar", "secundario peligro", async () => {
        if (await confirmar('Eliminar el combo "' + c.nombre + '"?', "Eliminar", true)) { await guardar({}, { combos: [c.id] }); pintar(); }
      }))), "Todavia no hay combos.");
  ventana({ titulo: "Combos", cuerpo: [boton("+ Nuevo combo", "", () => editarCombo(null, pintar)), caja] });
  pintar();
}
function editarCombo(c, alTerminar) {
  const items = c ? c.items.map((i) => ({ ...i })) : [];
  const caja = h("div", { clase: "lista" });
  const pintar = () => caja.replaceChildren(...items.map((i, n) => h("div", { clase: "renglon" },
    h("span", null, buscar("articulos", i.id) ? nombreCompleto(buscar("articulos", i.id)) : "(eliminado)"),
    h("input", { type: "number", min: 1, step: 1, value: i.cantidad, "aria-label": "Cantidad", onchange: (ev) => { i.cantidad = Math.max(1, Math.round(numero(ev.target.value))); ev.target.value = i.cantidad; pintar(); } }),
    boton("Quitar", "secundario", () => { items.splice(n, 1); pintar(); }))),
  h("p", { clase: "nota" }, "Por separado: " + moneda(precioSuelto({ items }))));
  pintar();
  formulario({
    titulo: c ? "Editar combo" : "Nuevo combo",
    campos: [
      campo("Nombre", entrada("nombre", c?.nombre, { required: true, placeholder: "Forro + protector" })), caja,
      boton("+ Agregar articulo", "secundario", async () => {
        const a = await elegirArticulo({ titulo: "Agregar al combo", filtro: (x) => !x.porImei && !items.some((i) => i.id === x.id), detalle: (x) => moneda(x.precio) });
        if (a) { items.push({ id: a.id, cantidad: 1 }); pintar(); }
      }),
      campo("Precio del combo", entradaDinero("precio", c?.precio, { required: true })),
    ],
    async alGuardar(d) {
      if (items.length === 0) { await avisar("Agrega al menos un articulo."); return false; }
      if (numero(d.precio) > precioSuelto({ items })) { await avisar("El combo cuesta mas que los articulos por separado."); return false; }
      await guardar({ combos: [{ id: c?.id || nuevoId(), nombre: d.nombre, precio: r2(numero(d.precio)), items }] });
      alTerminar();
    },
  });
}

// ----- Etiquetas con codigo de barras -----
function verEtiquetas() {
  const cantidades = new Map();
  const caja = h("div", { clase: "lista" });
  const texto = h("input", { type: "search", value: filtrosInv.texto, placeholder: "Buscar articulo", "aria-label": "Buscar articulo" });
  const total = h("p", { clase: "nota" });
  const contar = () => { total.textContent = plural([...cantidades.values()].reduce((s, n) => s + n, 0), "etiqueta seleccionada", "etiquetas seleccionadas"); };
  const pintar = () => {
    listaPorPartes(caja, db.articulos.filter((a) => a.inventario === invActivo && coincide(texto.value, textoArticulo(a))).sort(porNombre), (a) => h("div", { clase: "renglon" },
      h("span", null, nombreCompleto(a), h("small", null, (a.sku ? "SKU " + a.sku : "Sin codigo") + ", quedan " + a.cantidad)),
      h("input", { type: "number", min: 0, max: 200, step: 1, value: cantidades.get(a.id) || 0, "aria-label": "Etiquetas de " + a.nombre,
        onchange: (ev) => { cantidades.set(a.id, Math.min(200, Math.max(0, Math.round(numero(ev.target.value))))); contar(); } })), "Ningun articulo coincide.", 25);
    contar();
  };
  texto.addEventListener("input", esperar(pintar));
  ventana({
    titulo: "Imprimir etiquetas",
    cuerpo: [h("p", { clase: "nota" }, "Escribe cuantas etiquetas quieres de cada articulo. A los que no tienen codigo se les crea uno. El tamaño se cambia en Ajustes."),
      texto, caja, total,
      boton("Imprimir etiquetas", "", async () => {
        const elegidos = [...cantidades].filter(([id, n]) => n > 0 && buscar("articulos", id));
        if (elegidos.length === 0) return avisar("Escribe cuantas etiquetas quieres.");
        let n = db.articulos.reduce((m, a) => Math.max(m, Number(/^VM(\d+)$/.exec(a.sku)?.[1]) || 0), 0);
        const sinCodigo = elegidos.map(([id]) => buscar("articulos", id)).filter((a) => !a.sku)
          .map((a) => ({ ...a, sku: "VM" + String(++n).padStart(5, "0") }));
        if (sinCodigo.length) { await guardar({ articulos: sinCodigo }); refrescar(); pintar(); }
        const e = cfg.etiqueta;
        const hoja = h("div", { clase: "etiquetas", estilo: "--ancho:" + e.ancho + "mm;--alto:" + e.alto + "mm" });
        const malos = [];
        for (const [id, veces] of elegidos) {
          const a = buscar("articulos", id);
          if (!codigoBarras(a.sku)) { malos.push(a.nombre); continue; }
          for (let i = 0; i < veces; i++) hoja.append(h("div", { clase: "etiqueta" },
            e.nombre && h("span", null, nombreCompleto(a)), codigoBarras(a.sku), h("small", null, a.sku), e.precio && h("strong", null, moneda(a.precio))));
        }
        if (malos.length) await avisar("Estos codigos tienen letras que el codigo de barras no admite (ñ o acentos): " + malos.join(", "));
        if (hoja.children.length) imprimir(hoja, e.ancho + "mm " + e.alto + "mm", "0");
      }, "imprimir")],
  });
  pintar();
}

// ----- Conteo fisico: comparar lo que hay en la tienda con lo que dice la app -----
function conteoFisico() {
  const contados = new Map();
  const caja = h("div", { clase: "lista" });
  const texto = h("input", { type: "search", placeholder: "Buscar articulo", "aria-label": "Buscar articulo" });
  const pintar = () => listaPorPartes(caja, db.articulos.filter((a) => a.inventario === invActivo && !a.porImei && coincide(texto.value, textoArticulo(a))).sort(ORDENES.ubicacion),
    (a) => {
      const dif = h("small");
      const mostrar = () => {
        const n = contados.get(a.id);
        dif.textContent = "La app dice " + a.cantidad + (n === undefined ? "" : n === a.cantidad ? ". Correcto" : ". Diferencia " + (n > a.cantidad ? "+" : "") + (n - a.cantidad));
        dif.className = n !== undefined && n !== a.cantidad ? "malo" : "";
      };
      mostrar();
      return h("div", { clase: "renglon" }, h("span", null, nombreCompleto(a), a.ubicacion && h("small", null, a.ubicacion), dif),
        h("input", { type: "number", min: 0, step: 1, inputmode: "numeric", value: contados.get(a.id) ?? "", placeholder: "Contado", "aria-label": "Contado de " + a.nombre,
          onchange: (ev) => {
            if (ev.target.value === "") contados.delete(a.id); else contados.set(a.id, Math.max(0, Math.round(numero(ev.target.value))));
            mostrar();
          } }));
    }, "Ningun articulo coincide.", 30);
  texto.addEventListener("input", esperar(pintar));
  const v = ventana({
    titulo: "Conteo fisico: " + INVENTARIOS[invActivo], ancho: "media", protegida: true,
    cuerpo: [h("p", { clase: "nota" }, "Cuenta lo que hay en cada lugar y escribelo. Lo que dejes vacio no cambia. Los telefonos por IMEI se corrigen al editarlos."), texto, caja,
      boton("Aplicar conteo", "", async () => {
        const cambios = [...contados].map(([id, n]) => ({ id, cantidad: n - (buscar("articulos", id)?.cantidad ?? n) })).filter((c) => c.cantidad !== 0);
        if (cambios.length === 0) return avisar(contados.size ? "Todo coincide, no hay nada que corregir." : "Todavia no escribiste ningun conteo.");
        if (!(await confirmar("Se corregira la cantidad de " + plural(cambios.length, "articulo.", "articulos."), "Aplicar"))) return;
        const m = moverStock(cambios, "Conteo fisico");
        await guardar({ articulos: m.articulos, movimientos: m.movimientos });
        refrescar();
        v.cerrar();
        mostrarAviso("Inventario corregido");
      })],
  });
  pintar();
}

function verMovimientos(articuloId) {
  const texto = h("input", { type: "search", placeholder: "Buscar por articulo, motivo o usuario", "aria-label": "Buscar movimiento" });
  const caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja,
    db.movimientos.filter((m) => (!articuloId || m.articuloId === articuloId) && coincide(texto.value, m.nombre, m.motivo, m.usuario)).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)),
    (m) => h("div", { clase: "renglon" }, h("span", null, m.nombre, h("small", null, formatoFecha(m.fecha) + ". " + m.motivo + (m.usuario ? " (" + m.usuario + ")" : ""))),
      h("strong", { clase: m.cambio < 0 ? "malo" : "bueno" }, (m.cambio > 0 ? "+" : "") + m.cambio), h("small", null, "quedan " + m.queda)),
    "Todavia no hay movimientos registrados.");
  texto.addEventListener("input", esperar(pintar));
  ventana({ titulo: "Movimientos de inventario", ancho: "media", cuerpo: [texto, caja] });
  pintar();
}

function exportarInventario() {
  const hoja = (inv) => ({
    nombre: INVENTARIOS[inv],
    filas: [["Nombre", "Variante", "Categoria", "SKU", "Ubicacion", "Cantidad", "Stock minimo", "Precio de compra", "Precio de venta", "Invertido", "Valor de venta", "Estado", "Modelos compatibles", "Comentario"],
      ...db.articulos.filter((a) => a.inventario === inv).sort(porNombre).map((a) => [a.nombre, a.variante, a.categoria, a.sku, a.ubicacion, a.cantidad, a.minimo,
        a.costo, a.precio, r2(a.cantidad * a.costo), r2(a.cantidad * a.precio), ETIQUETAS[a.estado], a.modelos, a.comentario])],
  });
  descargarExcel(["telefonos", "piezas"].map(hoja), "inventario");
}
