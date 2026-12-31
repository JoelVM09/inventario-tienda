// ===== 3. INVENTARIO: articulos, variantes, combos, etiquetas, conteo y movimientos =====

let invActivo = localStorage.getItem("inventario_activo");
if (!(invActivo in INVENTARIOS)) invActivo = "telefonos";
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
const textoArticulo = (a) => [a.nombre, a.variante, a.sku, a.categoria, a.modelos, a.ubicacion, a.comentario, a.imeis.map((i) => [i.imei, i.color, i.gb].filter(Boolean).join(" ")).join(" ")].join(" ");
const sinPrecio = (a) => seVende(a) && (a.precio === 0 || (a.costo === 0 && a.condicion !== "recuperada")); // una pieza recuperada si puede costar 0

// Codigo automatico: VM00012, y con cuentas en la nube VMA00012 (la letra es de este equipo, asi dos sin internet no repiten)
function nuevoSku(otros = []) {
  const pre = "VM" + serieEquipo(), patron = new RegExp("^" + pre + "(\\d+)$");
  return pre + String([...db.articulos, ...otros].reduce((m, a) => Math.max(m, Number(patron.exec(a.sku)?.[1]) || 0), 0) + 1).padStart(5, "0");
}
// Dos articulos son el mismo si coinciden inventario, nombre con variante y condicion (una pieza recuperada no es la nueva)
const claveArticulo = (a) => a.inventario + "|" + simple(nombreCompleto(a)).replace(/\s+/g, " ").trim() + "|" + a.condicion;
const articuloIgual = (a) => db.articulos.find((x) => x.id !== a.id && claveArticulo(x) === claveArticulo(a));

// Lista por paginas: al cambiar de pagina sube al comienzo de la lista
const POR_PAGINA = 30;
function listaPorPaginas(cont, elementos, dibujarUno, vacio, estado) {
  const paginas = Math.max(1, Math.ceil(elementos.length / POR_PAGINA));
  estado.pagina = Math.min(paginas - 1, Math.max(0, estado.pagina || 0));
  const ir = (n) => { estado.pagina = n; listaPorPaginas(cont, elementos, dibujarUno, vacio, estado); cont.scrollIntoView({ block: "start" }); };
  const barra = () => paginas > 1 && h("nav", { clase: "paginas", "aria-label": "Paginas" }, h("button", { type: "button", clase: "secundario", disabled: estado.pagina === 0, onclick: () => ir(estado.pagina - 1) }, "Anterior"),
    lista("pagina", Array.from({ length: paginas }, (_, n) => [String(n), "Pagina " + (n + 1) + " de " + paginas]), String(estado.pagina), { "aria-label": "Ir a la pagina", onchange: (ev) => ir(Number(ev.target.value)) }),
    h("button", { type: "button", clase: "secundario", disabled: estado.pagina === paginas - 1, onclick: () => ir(estado.pagina + 1) }, "Siguiente"));
  const desde = estado.pagina * POR_PAGINA;
  rellenar(cont, estado.pagina > 0 && barra(), elementos.length === 0 && h("p", { clase: "vacio" }, vacio), elementos.slice(desde, desde + POR_PAGINA).map(dibujarUno), barra());
}

function articulosFiltrados() {
  const f = filtrosInv;
  return db.articulos.filter((a) =>
    a.inventario === invActivo &&
    (f.estado === "todos" || a.estado === f.estado) &&
    (f.categoria === "todas" || a.categoria === f.categoria) &&
    (!f.precioCero || sinPrecio(a)) &&
    encuentra(f.texto, textoArticulo(a))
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
  : h("div", { clase: clase + " sin-foto" }, icono(a.inventario === "telefonos" ? "inventario" : "reparar")));

// Cambia la cantidad sin abrir el articulo. Se guarda la diferencia: si otro equipo vendio uno mientras tanto, no se pierde.
function cambiarCantidad(a) {
  const base = a.cantidad;
  const n = entradaEntero("n", base, { required: true, "aria-label": "Cantidad total" });
  const dif = h("p", { clase: "devuelta" });
  const compra = seVende(a) ? null : zonaGasto();
  const cambio = () => Math.round(numero(n.value)) - base;
  const mostrar = () => {
    const c = cambio();
    dif.textContent = n.value === "" || c === 0 ? "" : c > 0 ? "Entran " + c : "Salen " + -c;
    if (compra) compra.ver(c, a.costo);
  };
  const paso = (d) => { n.value = Math.max(0, Math.round(numero(n.value)) + d); n.dispatchEvent(new Event("input", { bubbles: true })); };
  n.addEventListener("input", mostrar);
  n.addEventListener("focus", () => n.select());
  formulario({
    titulo: "Cantidad", guardar: "Guardar cantidad", ancho: "chica",
    campos: [h("p", { clase: "texto" }, h("b", null, nombreCompleto(a)), ". La app dice que hay " + base + "."),
      h("div", { clase: "contador grande" }, boton("\u2212", "secundario", () => paso(-1)), n, boton("+", "secundario", () => paso(1))), dif, compra && compra.nodo],
    async alGuardar(d) {
      const c = cambio();
      if (c === 0) return;
      const gasto = compra ? compra.leer(d, c, nombreCompleto(a)) : [];
      if (!gasto) { await avisar("Escribe cuanto pagaste, o quita la marca de gasto."); return false; }
      const m = moverStock([{ id: a.id, nombre: nombreCompleto(a), cantidad: c }], gasto.length ? "Compra" : "Cantidad corregida");
      if (m.faltantes.length) { await avisar("Este articulo ya fue eliminado."); return; }
      await guardar({ articulos: m.articulos, movimientos: m.movimientos, ...(gasto.length && { dinero: gasto }) });
      refrescar();
      mostrarAviso("Ahora hay " + m.articulos[0].cantidad);
    },
  });
  mostrar();
}
// Lo que se compra para el taller se puede anotar como gasto, para que la ganancia del mes salga correcta
function zonaGasto() {
  const casilla = marca("gasto", "Anotar esta compra como gasto", false);
  const monto = entradaDinero("gastoMonto", "");
  const pago = dos(campo("Cuanto pagaste en total", monto), campo("Se pago con", lista("gastoMetodo", metodos())));
  const nodo = h("div", { clase: "campo" }, casilla, pago);
  let escrito = false;
  const revisar = () => { pago.hidden = !casilla.querySelector("input").checked; };
  monto.addEventListener("input", () => { escrito = true; });
  casilla.addEventListener("change", revisar);
  revisar();
  return {
    nodo,
    ver(unidades, costo) { nodo.hidden = unidades <= 0 || !puede("turno"); if (!escrito) monto.value = unidades > 0 ? r2(unidades * (costo || 0)) || "" : ""; },
    // Devuelve lo que hay que anotar, o null si falta el monto
    leer(d, unidades, nombre) {
      if (nodo.hidden || !d.gasto || unidades <= 0) return [];
      return numero(d.gastoMonto) > 0 ? [anotarDinero("gasto", -numero(d.gastoMonto), d.gastoMetodo, "Compra de " + unidades + " x " + nombre, { categoria: "Consumibles", area: "reparaciones" })] : null;
    },
  };
}
const puedeUsar = () => ["editar", "reparaciones", "caja"].some(puede);
let usando = false; // evita gastar dos con un doble toque
async function usarConsumible(a) {
  if (usando) return;
  usando = true;
  try {
    const m = moverStock([{ id: a.id, cantidad: -1 }], "Usado en el taller");
    await guardar({ articulos: m.articulos, movimientos: m.movimientos });
    refrescar();
    if (m.articulos[0]) mostrarAviso("Usado 1. Quedan " + m.articulos[0].cantidad);
  } catch (error) { await avisar(error?.message || "No se pudo anotar."); } finally { usando = false; }
}

function tarjetaArticulo(a) {
  const ganancia = r2(a.precio - a.costo);
  const parteTecnico = a.inventario === "piezas" ? Math.round(Math.max(0, ganancia) * cfg.comision.instalacion) / 100 : 0;
  const textoCantidad = a.estado === "agotado" ? "Agotado" : a.cantidad + (a.estado === "bajo" ? " (bajo)" : " en stock");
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
      a.inventario === "piezas" && a.modelos && h("p", { clase: "comentario" }, icono("compat"), "Sirve para " + a.modelos),
      resumenTelefonos(a) && h("p", { clase: "comentario" }, icono("compat"), resumenTelefonos(a)),
      h("div", { clase: "tarjeta-fila" },
        seVende(a) && h("strong", { clase: "precio" }, a.precio === 0 ? "Sin precio" : moneda(a.precio)),
        a.inventario === "piezas" && a.precio > 0 && h("small", null, "con instalacion"),
        puede("editar") && !a.porImei
          ? h("button", { type: "button", clase: "estado " + a.estado, title: "Cambiar la cantidad", "aria-label": textoCantidad + ". Cambiar la cantidad de " + nombreCompleto(a), onclick: () => cambiarCantidad(a) }, textoCantidad, h("b", null, "\u00b1"))
          : h("span", { clase: "estado " + a.estado }, textoCantidad)),
      puede("costos") && h("p", { clase: "margen" + (seVende(a) && ganancia < 0 ? " perdida" : "") },
        "Compra " + moneda(a.costo) + (seVende(a) ? ", ganancia " + moneda(ganancia) : " c/u") + (parteTecnico ? " (tecnico " + moneda(parteTecnico) + ", tienda " + moneda(r2(ganancia - parteTecnico)) + ")" : ""))),
    h("div", { clase: "tarjeta-pie" },
      puede("editar") && boton("Editar", "secundario", () => editarArticulo(a)),
      !seVende(a) && puedeUsar() && h("button", { type: "button", clase: "suave", disabled: a.cantidad <= 0, onclick: () => usarConsumible(a) }, a.cantidad <= 0 ? "Agotado" : "Usar 1"),
      seVende(a) && (a.cantidad <= 0 ? boton("Ver alternativas", "suave", () => verAgotado(a)) : puede("caja") && boton("Agregar a caja", "suave", () => agregarAlCarrito(a))))
  );
}

// Lo que se usa menos va en una ventana, para que la barra de arriba quepa en el telefono
function masDelInventario() {
  const vende = invActivo !== "consumibles", sinCodigo = db.articulos.filter((a) => seVende(a) && !a.sku), repetidos = articulosRepetidos();
  const opcion = (texto, detalle, fn) => h("button", { type: "button", clase: "fila-elegir", onclick: () => { v.cerrar(); fn(); } }, h("span", null, h("strong", null, texto), h("small", null, detalle)));
  const v = ventana({ titulo: "Mas opciones", ancho: "chica", cuerpo: h("div", { clase: "lista" },
    vende && opcion("Etiquetas", "Imprimir codigos de barras o QR", verEtiquetas),
    puede("editar") && opcion("Conteo por partes", "Comparar lo que hay con lo que dice la app", conteoFisico),
    opcion("Movimientos", "Todo lo que entro y salio", () => verMovimientos()),
    puede("editar") && sinCodigo.length > 0 && opcion("Poner codigo a los que faltan (" + sinCodigo.length + ")", "Cada articulo recibe su SKU", ponerCodigos),
    puede("editar") && repetidos.length > 0 && opcion("Articulos repetidos (" + repetidos.length + ")", "El mismo nombre registrado mas de una vez", verRepetidos),
    puede("costos") && opcion("Excel", "Descargar el inventario completo", exportarInventario)) });
}
async function ponerCodigos() {
  const faltan = db.articulos.filter((a) => seVende(a) && !a.sku).sort(porNombre);
  if (!(await confirmar("Se le pone un codigo a " + plural(faltan.length, "articulo que no tiene", "articulos que no tienen") + ". Los que ya tienen no cambian.", "Poner codigos"))) return;
  const nuevos = [];
  let sku = "";
  for (const a of faltan) { sku = nuevoSku(sku ? [{ sku }] : []); nuevos.push({ ...buscar("articulos", a.id), sku }); }
  await guardar({ articulos: nuevos });
  refrescar();
  mostrarAviso("Codigos puestos");
}
function articulosRepetidos() {
  const m = new Map();
  for (const a of db.articulos) { const k = claveArticulo(a); m.set(k, [...(m.get(k) || []), a]); }
  return [...m.values()].filter((l) => l.length > 1);
}
function verRepetidos() {
  const caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja, articulosRepetidos(), (l) => h("article", { clase: "ficha" }, h("strong", null, nombreCompleto(l[0])), l.map((a) => h("div", { clase: "renglon" }, foto(a, "mini"),
    h("span", null, a.sku ? "SKU " + a.sku : "Sin codigo", h("small", null, "Quedan " + a.cantidad + ", " + moneda(a.precio) + (a.ubicacion ? ", " + a.ubicacion : ""))),
    boton("Editar", "secundario", () => { v.cerrar(); editarArticulo(a); }), boton("Eliminar", "secundario peligro", async () => { if (await eliminarArticulo(a)) pintar(); })))), "No hay articulos repetidos.");
  const v = ventana({ titulo: "Articulos repetidos", ancho: "media", cuerpo: [h("p", { clase: "nota" }, "Deja uno solo de cada uno: suma las unidades en el que te quedes (Editar) y elimina el otro. Si en verdad son distintos, ponles una variante, por ejemplo el color."), caja] });
  pintar();
}

const paginaInv = { pagina: 0, filtros: "" };
VISTAS.inventario = {
  titulo: "Inventario", ico: "inventario",
  dibujar(cont) {
    const f = filtrosInv;
    const resumen = h("div", { clase: "chips" });
    const inversion = h("div", { clase: "datos" });
    const rejilla = h("div", { clase: "rejilla con-paginas" }), enForros = h("div", { clase: "apilado forros-hallados" }), sugiere = h("div", { clase: "apilado sugeridos" });
    const categorias = lista("categoria", [], null, { "aria-label": "Filtrar por categoria" });
    const estado = lista("estado", [["todos", "Todo estado"], ["disponible", "Disponible"], ["bajo", "Stock bajo"], ["agotado", "Agotado"]], f.estado, { "aria-label": "Filtrar por estado" });
    const orden = lista("orden", [["nombre", "Nombre (A-Z)"], ["ubicacion", "Ubicacion en tienda"], ["cantidad-asc", "Menos cantidad"],
      ["cantidad-desc", "Mas cantidad"], ["precio-asc", "Menor precio"], ["precio-desc", "Mayor precio"]], f.orden, { "aria-label": "Ordenar" });
    const buscador = h("input", { type: "search", value: f.texto, placeholder: "Buscar por nombre, modelo, SKU, IMEI o ubicacion", "aria-label": "Buscar articulo" });

    const chip = (texto, n, clase, activo, alTocar) => h("button", { type: "button", clase: "chip " + clase, "aria-pressed": String(activo), onclick: alTocar },
      h("strong", null, String(n)), h("span", null, texto));
    const alternar = (e) => { f.estado = f.estado === e ? "todos" : e; f.precioCero = false; estado.value = f.estado; pintar(); };

    const acciones = h("div", { clase: "acciones-vista" });
    let vistos = JSON.stringify([f, invActivo]); // si cambia un filtro se vuelve a la pagina 1; si solo se guardo algo, se queda en la misma
    const paginado = { pagina: vistos === paginaInv.filtros ? paginaInv.pagina : 0 };
    const pintar = () => {
      const vende = invActivo !== "consumibles";
      rellenar(acciones,
        puede("editar") && boton(vende ? "+ Nuevo articulo" : "+ Nuevo consumible", "", () => editarArticulo()),
        vende && puede("editar") && boton("Variantes", "secundario", crearVariantes),
        vende && puede("editar") && boton("Combos", "secundario", verCombos),
        invActivo === "piezas" && puede(VISTAS.porprobar.permiso) && boton("Por probar (" + pruebas().reduce((s, d) => s + sinProbar(d).length, 0) + ")", "secundario", () => { location.hash = "#/porprobar"; }),
        boton("Mas opciones", "secundario", masDelInventario));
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
        inversion.replaceChildren(dato("Invertido", moneda(invertido)), ...(invActivo === "consumibles" ? [] : [dato("Valor de venta", moneda(venta)),
          dato("Ganancia posible", moneda(r2(venta - invertido)), venta < invertido ? "malo" : "bueno")]));
      }
      const filtros = JSON.stringify([f, invActivo]);
      if (filtros !== vistos) { vistos = filtros; paginado.pagina = 0; }
      const filtrados = articulosFiltrados();
      const buscaForro = invActivo === "telefonos" && f.estado === "todos" && !f.precioCero && (f.categoria === "todas" || esCategoriaCover(f.categoria));
      const conForro = pintarForrosHallados(enForros, buscaForro ? forrosDisponibles() : [], f.texto, { alGrupo: (grupo) => irAForros({ grupo, antes: f.texto.trim() }), alTexto: (t) => irAForros({ texto: t.trim() }) });
      pintarSugeridos(sugiere, f.texto, invActivo, !vende || conForro > 0 || filtrados.some((a) => a.cantidad > 0));
      listaPorPaginas(rejilla, filtrados, (a) => { paginaInv.pagina = paginado.pagina; return tarjetaArticulo(a); }, todos.length === 0
        ? vende ? "Todavia no hay articulos aqui. Usa Nuevo articulo para agregar el primero." : "Agrega aqui lo que se gasta en el taller: estaño, flux, puntas de cautin, mallas, pinzas, agujas..."
        : conForro ? "No hay otros articulos con esa busqueda." : "Ningun articulo coincide con la busqueda o los filtros.", paginado);
      paginaInv.filtros = filtros;
    };

    buscador.addEventListener("input", esperar(() => { f.texto = buscador.value; pintar(); }));
    categorias.addEventListener("change", () => { f.categoria = categorias.value; pintar(); });
    estado.addEventListener("change", () => { f.estado = estado.value; pintar(); });
    orden.addEventListener("change", () => { f.orden = orden.value; pintar(); });

    agregar(cont, 
      pestanas(Object.entries(INVENTARIOS), invActivo, (v) => { cambiarInventario(v); f.categoria = "todas"; pintar(); }),
      h("div", { clase: "buscar" }, buscador), resumen,
      acciones,
      puede("costos") && h("details", { clase: "mas-datos" }, h("summary", null, "Cuanto vale este inventario"), inversion),
      h("div", { clase: "filtros" }, estado, categorias, orden), enForros, sugiere, rejilla);
    pintar();
    return pintar;
  },
};

// ----- Telefonos por IMEI: una fila por telefono, con su color y sus GB -----
const conGB = (t) => (/^\d+$/.test(t.trim()) ? t.trim() + " GB" : t.trim()); // "128" -> "128 GB"
function zonaTelefonos(iniciales = [], alCambiar = () => {}) {
  const caja = h("div", { clase: "lista" }), filas = [];
  const cambio = () => { alCambiar(leer().length); caja.dispatchEvent(new Event("input", { bubbles: true })); };
  const leer = () => { // sin filas vacias ni IMEI repetidos
    const m = new Map();
    for (const f of filas) { const imei = f.imei.value.trim(); if (imei && !m.has(imei)) { const { color, gb, ...resto } = f.base; m.set(imei, { ...resto, imei, ...(f.color.value.trim() && { color: f.color.value.trim() }), ...(f.gb.value.trim() && { gb: conGB(f.gb.value) }) }); } }
    return [...m.values()];
  };
  const fila = (base = {}) => {
    const n = { "aria-label": "IMEI", maxlength: 40, autocomplete: "off", type: "text" };
    const f = { base, imei: h("input", { ...n, value: base.imei || "", placeholder: "IMEI", inputmode: "numeric" }), color: h("input", { ...n, "aria-label": "Color", value: base.color || "", placeholder: "Color", list: "colores-telefono" }), gb: h("input", { ...n, "aria-label": "GB", value: base.gb || "", placeholder: "GB", list: "gb-telefono" }) };
    // Un lector de codigo escribe el IMEI y pulsa Enter: pasa a la fila siguiente en vez de guardar
    f.imei.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); const s = filas[filas.indexOf(f) + 1] || agregarFila(); s.imei.focus(); } });
    // Pegar varios de una vez: uno por linea o separados por coma
    f.imei.addEventListener("paste", (ev) => { const varios = separarComas(ev.clipboardData?.getData("text")); if (varios.length < 2) return; ev.preventDefault(); f.imei.value = varios[0]; for (const x of varios.slice(1)) agregarFila({ imei: x }); cambio(); });
    f.nodo = h("div", { clase: "telefono" }, f.imei, f.color, f.gb, h("button", { type: "button", clase: "secundario", "aria-label": "Quitar este telefono", onclick: () => { filas.splice(filas.indexOf(f), 1); f.nodo.remove(); if (!filas.length) agregarFila(); cambio(); } }, "\u00d7"));
    return f;
  };
  const agregarFila = (base) => { const f = fila(base); filas.push(f); caja.append(f.nodo); return f; };
  for (const x of iniciales) agregarFila(x);
  if (!filas.length) agregarFila();
  caja.addEventListener("input", (ev) => { if (ev.target !== caja) alCambiar(leer().length); });
  const colores = [...new Set([...db.articulos.flatMap((a) => a.imeis.map((i) => i.color)), "Negro", "Blanco", "Azul", "Dorado", "Plateado", "Gris", "Rojo", "Verde", "Morado", "Rosado"].filter(Boolean))];
  const nodo = h("div", { clase: "campo" }, h("span", null, "Telefonos: IMEI, color y GB"), caja, h("datalist", { id: "colores-telefono" }, colores.map((c) => h("option", { value: c }))), h("datalist", { id: "gb-telefono" }, ["32 GB", "64 GB", "128 GB", "256 GB", "512 GB", "1 TB"].map((g) => h("option", { value: g }))),
    boton("+ Otro telefono", "secundario", () => agregarFila().imei.focus()), h("small", null, "La cantidad se calcula sola: una fila por telefono. El color y los GB son opcionales. Puedes pegar varios IMEI juntos."));
  return { nodo, leer };
}

// ----- Formulario de articulo -----
function editarArticulo(original, inicial = {}) {
  const a = normalizar({ nombre: "", cantidad: 0, precio: 0, inventario: invActivo, ...inicial, ...(original ? buscar("articulos", original.id) : {}) });
  let imagen = a.imagen;
  const vende = seVende(a), pieza = a.inventario === "piezas";
  const modelos = campoModelos(a.modelos, pieza ? "Agrega todos los telefonos donde sirve esta pieza. Los usa el buscador de Compatibilidad." : "Los usa el buscador de Compatibilidad.");
  const compra = vende ? null : zonaGasto();
  const opcionesCategoria = (inv) => [...new Set([...cfg.categorias[inv], ...(a.categoria && a.inventario === inv && original ? [a.categoria] : [])])];
  const categoria = lista("categoria", opcionesCategoria(a.inventario), original || inicial.categoria ? a.categoria : "", { required: true });
  if (!original && !inicial.categoria) { categoria.prepend(h("option", { value: "" }, "Selecciona una categoria")); categoria.value = ""; }

  const vista = h("div", { clase: "vista" });
  const pintarFoto = () => vista.replaceChildren(...(imagen
    ? [h("img", { src: imagen, alt: "Vista previa" }), boton("Quitar imagen", "secundario", () => { imagen = ""; pintarFoto(); })] : []));
  pintarFoto();

  const cantidad = entradaEntero("cantidad", a.cantidad, { required: true });
  const telefonos = zonaTelefonos(a.imeis, () => contarImeis());
  const porImei = marca("porImei", "Vender por IMEI (telefonos)", a.porImei);
  const casilla = porImei.querySelector("input");
  const contarImeis = () => {
    telefonos.nodo.hidden = !casilla.checked;
    cantidad.readOnly = casilla.checked;
    if (casilla.checked) cantidad.value = telefonos.leer().length;
  };
  casilla.addEventListener("change", contarImeis);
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

  const costo = puede("costos") && entradaDinero("costo", a.costo, { required: true });
  if (compra) {
    const verCompra = () => compra.ver(Math.round(numero(cantidad.value)) - (original ? a.cantidad : 0), numero(costo ? costo.value : a.costo));
    cantidad.addEventListener("input", verCompra);
    if (costo) costo.addEventListener("input", verCompra);
    verCompra();
  }

  const f = formulario({
    titulo: original ? "Editar articulo" : "Nuevo articulo en " + INVENTARIOS[a.inventario],
    ancho: "media",
    campos: [
      campo("Nombre", entrada("nombre", a.nombre, { required: true, maxlength: 80 })),
      campo("Categoria", categoria), nuevaCategoria,
      pieza && modelos.nodo,
      dos(campo("Cantidad", cantidad), campo("Stock minimo", entradaEntero("minimo", a.minimo, { required: true }), "Avisa cuando queden estas o menos.")),
      dos(costo && campo(vende ? "Precio de compra" : "Precio de compra (cada uno)", costo), vende && campo(nombrePrecio(a.inventario), entradaDinero("precio", a.precio, { required: true }),
        pieza && "Lo que paga el cliente con la pieza ya puesta. El tecnico gana " + cfg.comision.instalacion + "% de la ganancia.")),
      compra && compra.nodo,
      dos(campo("Ubicacion en la tienda", entrada("ubicacion", a.ubicacion, { maxlength: 60, list: "ubicaciones", placeholder: "Vitrina 2, gancho 5" })),
        campo("Codigo (SKU)", entrada("sku", a.sku, { maxlength: 40, placeholder: "Se pone solo" }), !a.sku && "Dejalo vacio, o escanea el del paquete.")),
      h("datalist", { id: "ubicaciones" }, ubicaciones.map((u) => h("option", { value: u }))),
      campo("Comentario", area("comentario", a.comentario, { rows: 2, maxlength: 500 })),
      h("div", { clase: "campo" }, h("span", null, "Imagen"), botonesFoto(async (archivo) => { imagen = await reducirImagen(archivo); pintarFoto(); }), vista),
      vende && h("details", { clase: "mas-datos", open: a.porImei || (!pieza && !!a.modelos) || a.condicion !== "nuevo" }, h("summary", null, pieza ? "Mas datos: variante, condicion, IMEI y garantia" : "Mas datos: compatibilidad, variante, IMEI y garantia"),
        !pieza && modelos.nodo,
        dos(campo("Variante", entrada("variante", a.variante, { maxlength: 60, placeholder: "Negro, 128 GB" })),
          campo("Garantia al vender (dias)", entradaEntero("garantiaDias", a.garantiaDias), a.garantiaDias ? "" : "En 0 usa la general de Ajustes (" + garantiaDe(a, pieza) + ").")),
        dos(campo("Condicion", lista("condicion", CONDICIONES, a.condicion)),
          campo("Viene de (equipo de origen)", entrada("origen", a.origen, { maxlength: 100, placeholder: "iPhone 8 con placa dañada" }))),
        !pieza && marca("oculto", "No mostrar en el catalogo para clientes", a.oculto), porImei, telefonos.nodo),
      a.lote?.hasta && h("p", { clase: "nota" }, "Garantia del proveedor " + a.lote.proveedor + ": del " + formatoDia(a.lote.desde) + " al " + formatoDia(a.lote.hasta) + "."),
    ],
    extra: original && [
      vende && boton("Copiar como variante", "secundario", () => { f.cerrar(); editarArticulo(null, { ...a, id: undefined, sku: "", cantidad: 0, imeis: [], variante: "", familia: a.familia || a.nombre }); }),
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
      // Mientras editabas pudo venderse uno o entrar otro en otro equipo: el vendido no vuelve y el nuevo no se pierde
      const esta = (l, imei) => l.some((x) => x.imei === imei);
      const listaImeis = !d.porImei ? [] : telefonos.leer().filter((x) => !(actual && esta(a.imeis, x.imei) && !esta(actual.imeis, x.imei)));
      if (d.porImei && actual) listaImeis.push(...actual.imeis.filter((x) => !esta(a.imeis, x.imei) && !esta(listaImeis, x.imei)));
      const escrita = Math.round(numero(d.cantidad));
      const repetido = listaImeis.map((x) => x.imei).find((i) => db.articulos.some((x) => x.id !== actual?.id && x.imeis.some((y) => y.imei === i)));
      if (repetido) { await avisar("El IMEI " + repetido + " ya esta en otro articulo."); return false; }
      const nuevo = normalizar({
        ...(actual || { id: nuevoId(), inventario: a.inventario, familia: a.familia }),
        nombre: d.nombre, categoria: d.categoria, sku: d.sku || nuevoSku(), ubicacion: d.ubicacion, comentario: d.comentario, imagen,
        cantidad: actual && escrita === a.cantidad ? actual.cantidad : Math.max(0, escrita), minimo: Math.max(0, Math.round(numero(d.minimo))),
        costo: d.costo === undefined ? a.costo : r2(numero(d.costo)), precio: r2(numero(d.precio)),
        modelos: separarComas(d.modelos).join(", "), variante: d.variante ?? a.variante, garantiaDias: Math.round(numero(d.garantiaDias)),
        condicion: d.condicion ?? a.condicion, origen: d.origen ?? a.origen, porImei: !!d.porImei, imeis: listaImeis, ...(d.oculto !== undefined && { oculto: d.oculto }),
      });
      const igual = (!actual || claveArticulo(actual) !== claveArticulo(nuevo)) && articuloIgual(nuevo);
      if (igual) {
        if (!(await preguntar("Ya existe", h("p", { clase: "texto" }, '"' + nombreCompleto(igual) + '" ya esta en ' + INVENTARIOS[igual.inventario] + " (quedan " + igual.cantidad + "). Si es el mismo, suma las unidades alli. Si es distinto, ponle una variante, por ejemplo el color."), [["Volver y corregir", "", false], ["Dejar este y abrir el que existe", "secundario", true]]))) return false;
        return void setTimeout(() => editarArticulo(igual));
      }
      if (vende && nuevo.precio < nuevo.costo && puede("costos") && !(await confirmar(
        "El " + nombrePrecio(a.inventario).toLowerCase() + " (" + moneda(nuevo.precio) + ") es menor que el de compra (" + moneda(nuevo.costo) + "). Venderias con perdida.", "Guardar igual"))) return false;
      const cambio = nuevo.cantidad - (actual ? actual.cantidad : 0);
      const cambios = { articulos: [nuevo] };
      const gasto = compra ? compra.leer(d, cambio, nombreCompleto(nuevo)) : [];
      if (!gasto) { await avisar("Escribe cuanto pagaste, o quita la marca de gasto."); return false; }
      if (gasto.length) cambios.dinero = gasto;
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
// sugerir: si no hay lo que se busca, enseña lo que ya se comprobo que le sirve
function elegirArticulo({ titulo, filtro = () => true, inventario, detalle, sugerir }) {
  return new Promise((resolver) => {
    let elegido = null;
    let cual = inventario || "todos";
    const texto = h("input", { type: "search", placeholder: "Buscar articulo", "aria-label": "Buscar articulo" });
    const caja = h("div", { clase: "lista" }), sugiere = h("div", { clase: "apilado sugeridos" });
    const fila = (a, por) => h("button", { type: "button", clase: "fila-elegir", onclick: () => { elegido = a; v.cerrar(); } },
      foto(a, "mini"), h("span", null, h("strong", null, nombreCompleto(a)),
        h("small", null, detalle ? detalle(a) : "Quedan " + a.cantidad + (a.ubicacion ? ", " + a.ubicacion : "")), por && h("small", null, por)));
    const pintar = () => {
      const l = db.articulos.filter((a) => seVende(a) && (cual === "todos" || a.inventario === cual) && filtro(a) && encuentra(texto.value, textoArticulo(a))).sort(porNombre);
      listaPorPartes(caja, l, (a) => fila(a), "Ningun articulo coincide.", 25);
      pintarSugeridos(sugiere, texto.value, cual, !sugerir || l.some((a) => a.cantidad > 0), ([a, por]) => fila(a, por), filtro);
    };
    const v = ventana({
      titulo, alCerrar: () => resolver(elegido),
      cuerpo: [pestanas([["todos", "Todos"], ...Object.entries(INVENTARIOS).filter(([id]) => id !== "consumibles")], cual, (x) => { cual = x; pintar(); }), texto, caja, sugiere],
    });
    texto.addEventListener("input", esperar(pintar));
    pintar();
    texto.focus();
  });
}

// Elige un articulo que se pueda vender (y cual telefono, si va por IMEI). Devuelve la linea lista, o null
async function elegirParaVender({ titulo, inventario, filtro = () => true }) {
  const a = await elegirArticulo({ titulo, inventario, sugerir: true, filtro: (x) => x.cantidad > 0 && filtro(x), detalle: (x) => moneda(x.precio) + ", quedan " + x.cantidad });
  if (!a) return null;
  let imeis, telefono;
  if (a.porImei) {
    const cual = a.imeis.length === 1 ? a.imeis[0].imei : await preguntar("Cual telefono?", h("p", { clase: "nota" }, nombreCompleto(a)), a.imeis.map((i) => [textoTelefono(i), "secundario", i.imei]));
    if (!cual) return null;
    imeis = [cual];
    telefono = a.imeis.find((i) => i.imei === cual);
  }
  return { id: a.id, nombre: nombreCompleto(a), cantidad: 1, precio: a.precio, ...(imeis && { imeis, telefono }) };
}

// Lista de articulos dentro de otro formulario (entrega, cambio de producto): se eligen, se cuentan y dan un total
function zonaArticulos({ titulo, texto, inventario, filtro = () => true, alCambiar = () => {} }) {
  const lineas = [];
  const caja = h("div", { clase: "lista" });
  const total = () => sumar(lineas, (l) => l.precio * l.cantidad);
  const pintar = () => {
    caja.replaceChildren(...lineas.map((l, n) => h("div", { clase: "renglon" }, h("span", null, l.nombre, h("small", null, moneda(l.precio) + " c/u" + (l.imeis ? ", IMEI " + textoTelefono(l.telefono) : ""))),
      !l.imeis && h("input", { type: "number", min: 1, max: buscar("articulos", l.id).cantidad, step: 1, value: l.cantidad, "aria-label": "Cantidad de " + l.nombre,
        onchange: (ev) => { l.cantidad = Math.min(buscar("articulos", l.id).cantidad, Math.max(1, Math.round(numero(ev.target.value)))); pintar(); } }),
      boton("Quitar", "secundario", () => { lineas.splice(n, 1); pintar(); }))));
    alCambiar(total());
  };
  const poner = async () => {
    const l = await elegirParaVender({ titulo, inventario, filtro: (x) => filtro(x) && !lineas.some((y) => y.id === x.id) });
    if (!l) return;
    lineas.push(l);
    pintar();
    caja.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return { nodo: h("div", { clase: "campo" }, caja, boton(texto, "secundario", poner)), lineas, total };
}

// ----- Variantes: crea de una vez todas las combinaciones (color x capacidad), cada una con su precio, cantidad y foto -----
const MAX_VARIANTES = 100;
function crearVariantes() {
  const propios = new Map(); // variante -> lo que se escribio solo para ella: { costo, precio, cantidad, imagen }
  const cuenta = h("p", { clase: "nota" }), caja = h("div", { clase: "lista" });
  const modelos = campoModelos("", "Se le ponen a todas. Para forros: escribe el modelo aqui y cada diseño en la opcion 1.");
  const combinar = (d) => {
    const a = separarComas(d.uno), b = separarComas(d.otra);
    return b.length ? a.flatMap((x) => b.map((y) => x + ", " + y)) : a;
  };
  let cajas = [], puestas = null;
  const fila = (variante) => {
    const p = propios.get(variante) || {};
    propios.set(variante, p);
    const de = (clave, crear, texto) => { const e = crear("", p[clave] ?? "", { "aria-label": texto + " de " + variante, oninput: (ev) => { p[clave] = ev.target.value; } }); cajas.push([clave, e]); return campo(texto, e); };
    const vista = h("div");
    const verFotoFila = () => rellenar(vista, p.imagen ? h("div", { clase: "foto-variante" }, h("img", { clase: "mini", src: p.imagen, alt: "Foto de " + variante }), boton("Quitar foto", "enlace", () => { p.imagen = ""; verFotoFila(); })) : null);
    verFotoFila();
    return h("fieldset", { clase: "variante" }, h("legend", null, variante), h("div", { clase: "fila-3" }, de("costo", entradaDinero, "Compra"), de("precio", entradaDinero, "Venta"), de("cantidad", entradaEntero, "Cantidad")),
      botonesFoto(async (archivo) => { p.imagen = await reducirImagen(archivo); verFotoFila(); }), vista);
  };
  const pintar = () => {
    const d = datosDe(f.form), variantes = combinar(d), clave = variantes.join("|");
    cuenta.textContent = variantes.length > MAX_VARIANTES ? "Son " + variantes.length + " combinaciones. El maximo es " + MAX_VARIANTES + " por vez."
      : variantes.length ? "Se crearan " + plural(variantes.length, "articulo", "articulos") + ". Abajo puedes darle a cada uno su precio, cantidad y foto. Lo que dejes vacio usa lo de arriba." : "";
    if (clave !== puestas) { puestas = clave; cajas = []; caja.replaceChildren(...variantes.slice(0, MAX_VARIANTES).map(fila)); }
    for (const [campoFila, e] of cajas) e.placeholder = d[campoFila] || "0";
  };
  const f = formulario({
    titulo: "Crear variantes", guardar: "Crear variantes", ancho: "media",
    campos: [
      h("p", { clase: "nota" }, "Ejemplo: colores Negro, Azul y capacidades 64 GB, 128 GB crean 4 articulos."),
      campo("Nombre del producto", entrada("nombre", "", { required: true, maxlength: 80 })),
      campo("Categoria", lista("categoria", cfg.categorias[invActivo])),
      campo("Opcion 1 (colores o diseños)", entrada("uno", "", { required: true, maxlength: 400, placeholder: "Negro, Azul, Rojo" })),
      campo("Opcion 2 (modelo, talla o capacidad)", entrada("otra", "", { maxlength: 400, placeholder: "64 GB, 128 GB" })),
      dos(campo("Precio de compra", entradaDinero("costo", 0, { required: true })), campo(nombrePrecio(invActivo), entradaDinero("precio", 0, { required: true }))),
      dos(campo("Cantidad de cada una", entradaEntero("cantidad", 0, { required: true })), campo("Stock minimo", entradaEntero("minimo", 0, { required: true }))),
      campo("Ubicacion en la tienda", entrada("ubicacion", "", { maxlength: 60 })), modelos.nodo, cuenta, caja,
    ],
    async alGuardar(d) {
      const variantes = combinar(d);
      if (variantes.length === 0) { await avisar("Escribe al menos una opcion."); return false; }
      if (variantes.length > MAX_VARIANTES) { await avisar("Son " + variantes.length + " combinaciones. El maximo es " + MAX_VARIANTES + " por vez."); return false; }
      const articulos = [], existen = [];
      for (const variante of variantes) {
        const p = propios.get(variante) || {}, valor = (clave) => Math.max(0, numero(p[clave] === undefined || p[clave] === "" ? d[clave] : p[clave]));
        const a = normalizar({
          id: nuevoId(), inventario: invActivo, nombre: d.nombre, familia: d.nombre, variante, categoria: d.categoria, ubicacion: d.ubicacion, imagen: p.imagen || "", sku: nuevoSku(articulos), modelos: separarComas(d.modelos).join(", "),
          costo: r2(valor("costo")), precio: r2(valor("precio")), cantidad: Math.round(valor("cantidad")), minimo: Math.round(numero(d.minimo)),
        });
        if (articuloIgual(a)) existen.push(variante); else articulos.push(a);
      }
      if (articulos.length === 0) { await avisar("Todas esas variantes ya existen."); return false; }
      if (existen.length && !(await confirmar("Ya existen y no se crean otra vez: " + existen.join("; ") + ".", "Crear las otras " + articulos.length))) return false;
      const perdida = articulos.filter((a) => a.precio < a.costo);
      if (perdida.length && puede("costos") && !(await confirmar("Se venderian por debajo de lo que costaron: " + perdida.map((a) => a.variante).join("; ") + ".", "Crear igual"))) return false;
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
  f.form.addEventListener("input", pintar);
}

// ----- Combos (forro + protector a un precio especial) -----
const precioSuelto = (c) => sumar(c.items, (i) => (buscar("articulos", i.id)?.precio || 0) * i.cantidad);
const combosPosibles = (c) => Math.min(...c.items.map((i) => Math.floor((buscar("articulos", i.id)?.cantidad || 0) / i.cantidad)));
function verCombos() {
  const caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja, db.combos.filter((c) => !c.general).sort(porNombre), (c) => h("article", { clase: "ficha" },
    h("div", { clase: "ficha-cabeza" }, h("strong", null, c.nombre), h("strong", null, moneda(c.precio))),
    h("small", null, c.items.map((i) => i.cantidad + " x " + (buscar("articulos", i.id) ? nombreCompleto(buscar("articulos", i.id)) : "(eliminado)")).join(" + ")),
    h("small", null, "Por separado cuesta " + moneda(precioSuelto(c)) + ". Alcanza para " + combosPosibles(c) + "."),
    h("div", { clase: "acciones" }, boton("Editar", "secundario", () => editarCombo(c, pintar)),
      boton("Eliminar", "secundario peligro", async () => {
        if (await confirmar('Eliminar el combo "' + c.nombre + '"?', "Eliminar", true)) { await guardar({}, { combos: [c.id] }); pintar(); }
      }))), "Todavia no hay combos con articulos fijos.");
  ventana({ titulo: "Combos", cuerpo: [
    h("section", { clase: "ficha" }, h("strong", null, "Combo forro + protector"), h("small", null, "Al vender se escoge el forro (de $100 a $350) y el protector, normal o de privacidad. Aqui pones cuanto cuesta cada combinacion."), h("div", { clase: "acciones" }, boton("Poner los precios", "", preciosCombos))),
    h("h3", null, "Combos con articulos fijos"), boton("+ Nuevo combo", "secundario", () => editarCombo(null, pintar)), caja] });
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

// ----- Combo general: un forro de cierto precio + un protector. Cual forro y cual protector se escoge al vender -----
const FORROS_COMBO = [100, 150, 200, 250, 300, 350];
const PROTECTORES_COMBO = { normal: "normal", privacidad: "de privacidad" };
const esPrivacidad = (a) => /priva|espia/.test(simple(a.nombre + " " + a.variante + " " + a.categoria));
const idCombo = (forro, protector) => "gen-" + forro + "-" + protector; // fijo: dos equipos no crean el mismo dos veces
const nombreCombo = (forro, protector) => "Forro de $" + forro + " + protector " + PROTECTORES_COMBO[protector];
const forrosCombo = () => [...new Set([...FORROS_COMBO, ...db.combos.filter((c) => c.general).map((c) => c.general.forro)])].sort((a, b) => a - b);
function preciosCombos() {
  const celda = (f, p) => entradaDinero("c_" + f + "_" + p, buscar("combos", idCombo(f, p))?.precio ?? "", { "aria-label": nombreCombo(f, p), placeholder: "La suma" });
  formulario({
    titulo: "Precios del combo", ancho: "chica",
    campos: [h("p", { clase: "nota" }, "Cuanto paga el cliente por los dos juntos. Donde quede vacio se cobra la suma de los dos, sin rebaja."),
      h("div", { clase: "tabla-combos" }, h("b", null, "Forro"), h("b", null, "Protector normal"), h("b", null, "De privacidad"), forrosCombo().map((f) => [h("span", null, "$" + f), celda(f, "normal"), celda(f, "privacidad")]),
        entradaDinero("otro", "", { placeholder: "Otro", "aria-label": "Otro precio de forro" }), entradaDinero("otro_normal", "", { "aria-label": "Combo con ese forro y protector normal" }), entradaDinero("otro_privacidad", "", { "aria-label": "Combo con ese forro y protector de privacidad" }))],
    async alGuardar(d) {
      const combos = [], quitar = [];
      const poner = (f, p, texto) => {
        const antes = buscar("combos", idCombo(f, p)), precio = r2(numero(texto));
        if (!(precio > 0)) { if (antes) quitar.push(antes.id); } else if (antes?.precio !== precio) combos.push({ id: idCombo(f, p), nombre: nombreCombo(f, p), precio, items: [], general: { forro: f, protector: p } });
      };
      for (const f of forrosCombo()) for (const p of Object.keys(PROTECTORES_COMBO)) poner(f, p, d["c_" + f + "_" + p]);
      const otro = r2(numero(d.otro));
      if (otro > 0 && !forrosCombo().includes(otro)) for (const p of Object.keys(PROTECTORES_COMBO)) poner(otro, p, d["otro_" + p]);
      if (combos.length || quitar.length) await guardar({ combos }, quitar.length ? { combos: quitar } : {});
      refrescar();
      mostrarAviso("Precios guardados");
    },
  });
}
// En la caja: forro, protector, y el modelo del telefono para encontrar los dos
const comboElegido = { forro: 100, protector: "normal" };
function escogerCombo() {
  const e = comboElegido, puesto = { Cover: "", Protector: "" }, fotos = h("div", { clase: "cat-rejilla" }), tituloFotos = h("h3", null, "Cual es (opcional)");
  let foto1 = ""; // la foto de la biblioteca que se lleva
  const pintarFotos = () => {
    const l = puesto.Cover && texto.value.trim() ? buscarForros(forrosDisponibles().filter((f) => f.articulo === puesto.Cover && f.cantidad > forroEnCarrito(f.id)), texto.value, true) : [];
    if (!l.some((f) => f.id === foto1)) foto1 = "";
    fotos.hidden = tituloFotos.hidden = l.length === 0;
    if (l.length) listaPorPartes(fotos, l, (f) => h("button", { type: "button", clase: "cat-articulo cat-opcion", data: { forro: f.id }, "aria-pressed": String(foto1 === f.id), "aria-label": "Forro " + detalleForro(f), onclick: () => { foto1 = foto1 === f.id ? "" : f.id; for (const b of fotos.querySelectorAll("[data-forro]")) b.setAttribute("aria-pressed", String(b.dataset.forro === foto1)); } }, marcoForro(f, () => {}), h("small", null, "Codigo " + codigoForro(f) + ". " + separarComas(f.modelos).join(", "))), "", 12);
  };
  const texto = h("input", { type: "search", placeholder: "Modelo del telefono: iPhone 13, A54", "aria-label": "Modelo del telefono" });
  const cajas = { Cover: h("div", { clase: "lista" }), Protector: h("div", { clase: "lista" }) }, cuenta = h("div", { clase: "total" });
  const libres = (a) => a.cantidad - cantidadEnCarrito(a.id);
  const candidatos = (tipo) => {
    const generales = new Set(db.forros.map((f) => f.articulo)), clave = claveModelo(texto.value), motivos = new Map(clave ? articulosPara(clave, clave.replace(/ [45]g$/, ""), "accesorios", tipo).map(([a, por]) => [a.id, por]) : []);
    const todos = db.articulos.filter((a) => tipoArticulo(a) === tipo && !a.porImei && libres(a) > 0 && (tipo === "Cover" ? a.precio === e.forro : esPrivacidad(a) === (e.protector === "privacidad"))).sort(porNombre);
    const suyos = todos.filter((a) => (motivos.has(a.id) || encuentra(texto.value, textoArticulo(a)) || (tipo === "Cover" && generales.has(a.id))));
    // Los generales ("Protector normal") no tienen modelo: salen si no hay uno con ese modelo escrito
    return suyos.length ? suyos.map((a) => [a, motivos.get(a.id) || ""]) : todos.filter((a) => !a.modelos).map((a) => [a, "No tiene modelo escrito: revisa que le sirva"]);
  };
  const precio = () => { const f = buscar("articulos", puesto.Cover), p = buscar("articulos", puesto.Protector); return f && p ? buscar("combos", idCombo(e.forro, e.protector))?.precio ?? r2(f.precio + p.precio) : null; };
  const poner = boton("Agregar al carrito", "rojo grande", async () => {
    const total = precio();
    if (total === null) return;
    const antes = carrito.lineas.length;
    await agregarCombo({ nombre: nombreCombo(e.forro, e.protector), precio: total, items: [{ id: puesto.Cover, cantidad: 1, ...(foto1 ? { forro: foto1 } : {}) }, { id: puesto.Protector, cantidad: 1 }] });
    if (carrito.lineas.length > antes) v.cerrar();
  });
  const pintar = () => {
    for (const tipo of ["Cover", "Protector"]) {
      const l = candidatos(tipo);
      if (!l.some(([a]) => a.id === puesto[tipo])) puesto[tipo] = l.length === 1 ? l[0][0].id : "";
      listaPorPartes(cajas[tipo], l, ([a, por]) => h("button", { type: "button", clase: "fila-elegir", "aria-pressed": String(puesto[tipo] === a.id), onclick: () => { puesto[tipo] = a.id; pintar(); } }, foto(a, "mini"),
        h("span", null, h("strong", null, nombreCompleto(a)), h("small", null, "Quedan " + libres(a) + (a.ubicacion ? " en " + a.ubicacion : "") + (por ? ". " + por : ""))), h("b", null, moneda(a.precio))),
      tipo === "Cover" ? "No hay forros con precio de $" + e.forro + (texto.value ? " para ese modelo." : ".") : "No hay protectores " + (e.protector === "privacidad" ? "de privacidad" : "normales") + (texto.value ? " para ese modelo." : "."), 6);
    }
    pintarFotos();
    const total = precio();
    rellenar(cuenta, h("span", null, total === null ? "Escoge el forro y el protector" : "Los dos por"), total !== null && h("strong", null, moneda(total)));
    poner.disabled = total === null;
  };
  texto.addEventListener("input", esperar(pintar));
  const v = ventana({ titulo: "Combo forro + protector", ancho: "media", cuerpo: h("div", { clase: "apilado" },
    h("h3", null, "Forro de"), pestanas(forrosCombo().map((f) => [f, "$" + f]), e.forro, (f) => { e.forro = f; pintar(); }), h("h3", null, "Protector"), pestanas([["normal", "Normal"], ["privacidad", "Privacidad"]], e.protector, (p) => { e.protector = p; pintar(); }),
    texto, h("h3", null, "Cual forro"), cajas.Cover, tituloFotos, fotos, h("h3", null, "Cual protector"), cajas.Protector, cuenta, poner) });
  pintar();
}

// ----- Etiquetas con codigo de barras -----
function verEtiquetas() {
  const cantidades = new Map();
  const caja = h("div", { clase: "lista" });
  const texto = h("input", { type: "search", value: filtrosInv.texto, placeholder: "Buscar articulo", "aria-label": "Buscar articulo" });
  const total = h("p", { clase: "nota" });
  const tipo = lista("codigo", [["barras", "Codigo de barras"], ["qr", "Codigo QR"]], cfg.etiqueta.codigo);
  const contar = () => { total.textContent = plural([...cantidades.values()].reduce((s, n) => s + n, 0), "etiqueta seleccionada", "etiquetas seleccionadas"); };
  const pintar = () => {
    listaPorPartes(caja, db.articulos.filter((a) => a.inventario === invActivo && encuentra(texto.value, textoArticulo(a))).sort(porNombre), (a) => h("div", { clase: "renglon" },
      h("span", null, nombreCompleto(a), h("small", null, (a.sku ? "SKU " + a.sku : "Sin codigo") + ", quedan " + a.cantidad)),
      h("input", { type: "number", min: 0, max: 200, step: 1, value: cantidades.get(a.id) || 0, "aria-label": "Etiquetas de " + a.nombre,
        onchange: (ev) => { cantidades.set(a.id, Math.min(200, Math.max(0, Math.round(numero(ev.target.value))))); contar(); } })), "Ningun articulo coincide.", 25);
    contar();
  };
  texto.addEventListener("input", esperar(pintar));
  ventana({
    titulo: "Imprimir etiquetas",
    cuerpo: [h("p", { clase: "nota" }, "Escribe cuantas etiquetas quieres de cada articulo. A los que no tienen codigo se les crea uno. El tamaño se cambia en Ajustes."),
      campo("Tipo de codigo", tipo, "El QR cabe en etiquetas muy pequeñas. Para leerlo hace falta un lector que acepte QR."), texto,
      boton("Una por cada unidad en stock", "secundario", () => {
        for (const a of db.articulos) if (a.inventario === invActivo && a.cantidad > 0 && encuentra(texto.value, textoArticulo(a))) cantidades.set(a.id, Math.min(200, a.cantidad));
        pintar();
      }), caja, total,
      boton("Imprimir etiquetas", "", async () => {
        const elegidos = [...cantidades].filter(([id, n]) => n > 0 && buscar("articulos", id));
        if (elegidos.length === 0) return avisar("Escribe cuantas etiquetas quieres.");
        const sinCodigo = [];
        for (const [id] of elegidos) { const a = buscar("articulos", id); if (!a.sku) sinCodigo.push({ ...a, sku: nuevoSku(sinCodigo) }); }
        if (sinCodigo.length) { await guardar({ articulos: sinCodigo }); refrescar(); pintar(); }
        const e = cfg.etiqueta;
        const hoja = h("div", { clase: "etiquetas", estilo: "--ancho:" + e.ancho + "mm;--alto:" + e.alto + "mm" });
        const malos = [];
        const qr = tipo.value === "qr", dibujo = qr ? codigoQR : codigoBarras;
        for (const [id, veces] of elegidos) {
          const a = buscar("articulos", id);
          if (!dibujo(a.sku)) { malos.push(a.nombre); continue; }
          for (let i = 0; i < veces; i++) hoja.append(h("div", { clase: "etiqueta" + (qr ? " con-qr" : "") },
            e.nombre && h("span", null, nombreCompleto(a)), dibujo(a.sku), h("small", null, a.sku), e.precio && seVende(a) && h("strong", null, moneda(a.precio))));
        }
        if (malos.length) await avisar("Estos codigos son muy largos o tienen letras que el codigo no admite (ñ o acentos): " + malos.join(", "));
        if (hoja.children.length) imprimir(hoja, e.ancho + "mm " + e.alto + "mm", "0");
      }, "imprimir")],
  });
  pintar();
}

// ----- Conteo fisico: comparar lo que hay en la tienda con lo que dice la app -----
// Se hace por partes ("hoy solo baterias") sin parar las ventas: guarda la diferencia del momento en que contaste.
const DIAS_CONTEO = 30;
const contadoHace = (a) => (a.contado ? diasDesde(a.contado) : null);
function conteoFisico() {
  const contados = new Map(); // id -> { n: lo contado, dif: contra lo que decia la app en ese momento }
  const caja = h("div", { clase: "lista" });
  const texto = h("input", { type: "search", placeholder: "Buscar: iPhone, vitrina 2...", "aria-label": "Buscar articulo" });
  const delInventario = db.articulos.filter((a) => a.inventario === invActivo && !a.porImei);
  const alDia = (a) => contadoHace(a) !== null && contadoHace(a) < DIAS_CONTEO;
  const cats = [...new Set(delInventario.map((a) => a.categoria))].map((c) => { const suyos = delInventario.filter((a) => a.categoria === c); return { c, n: suyos.length, faltan: suyos.filter((a) => !alDia(a)).length }; }).sort((x, y) => y.faltan - x.faltan);
  const categoria = lista("categoria", [["", "Todas las categorias"], ...cats.map((x) => [x.c, x.c + " (" + (x.faltan ? "faltan " + x.faltan + " de " + x.n : "al dia") + ")"])], filtrosInv.categoria === "todas" ? "" : filtrosInv.categoria, { "aria-label": "Que vas a contar hoy" });
  const faltantes = marca("faltantes", "Solo lo que no se ha contado en " + DIAS_CONTEO + " dias", true);
  const pintar = () => listaPorPartes(caja, db.articulos.filter((a) => a.inventario === invActivo && !a.porImei && (!categoria.value || a.categoria === categoria.value) &&
    (!faltantes.querySelector("input").checked || !alDia(a) || contados.has(a.id)) && encuentra(texto.value, textoArticulo(a))).sort(ORDENES.ubicacion),
    (a) => {
      const dif = h("small");
      const mostrar = () => {
        const c = contados.get(a.id);
        const actual = buscar("articulos", a.id)?.cantidad ?? 0;
        dif.textContent = "La app dice " + actual + (!c ? (a.contado ? ". Contado el " + formatoDia(a.contado) : "") : c.dif === 0 ? ". Correcto" : ". Diferencia " + (c.dif > 0 ? "+" : "") + c.dif);
        dif.className = c && c.dif !== 0 ? "malo" : "";
      };
      mostrar();
      return h("div", { clase: "renglon" }, h("span", null, nombreCompleto(a), a.ubicacion && h("small", null, a.ubicacion), dif),
        h("input", { type: "number", min: 0, step: 1, inputmode: "numeric", value: contados.get(a.id)?.n ?? "", placeholder: "Contado", "aria-label": "Contado de " + a.nombre,
          onchange: (ev) => {
            const n = Math.max(0, Math.round(numero(ev.target.value)));
            if (ev.target.value === "") contados.delete(a.id); else contados.set(a.id, { n, dif: n - (buscar("articulos", a.id)?.cantidad ?? n) });
            mostrar();
          } }));
    }, "Nada por contar aqui. Quita la marca de abajo para ver tambien lo ya contado.", 30);
  texto.addEventListener("input", esperar(pintar));
  categoria.addEventListener("change", pintar);
  faltantes.addEventListener("change", pintar);
  const v = ventana({
    titulo: "Conteo por partes: " + INVENTARIOS[invActivo], ancho: "media", protegida: true,
    cuerpo: [h("p", { clase: "nota" }, "Elige que contar hoy y escribe lo que hay. Lo que dejes vacio no cambia. Puedes seguir vendiendo mientras cuentas. Los telefonos por IMEI se corrigen al editarlos."),
      dos(categoria, texto), faltantes, caja,
      boton("Guardar conteo", "", async () => {
        if (contados.size === 0) return avisar("Todavia no escribiste ningun conteo.");
        const cambios = [...contados].filter(([id, c]) => c.dif !== 0 && buscar("articulos", id)).map(([id, c]) => ({ id, cantidad: c.dif }));
        if (cambios.length && !(await confirmar("Se corregira la cantidad de " + plural(cambios.length, "articulo.", "articulos."), "Aplicar"))) return;
        const m = moverStock(cambios, "Conteo fisico");
        const corregidos = new Map(m.articulos.map((a) => [a.id, a]));
        const fecha = ahoraISO();
        const articulos = [...contados.keys()].map((id) => corregidos.get(id) || buscar("articulos", id)).filter(Boolean).map((a) => ({ ...a, contado: fecha }));
        await guardar({ articulos, movimientos: m.movimientos });
        refrescar();
        v.cerrar();
        mostrarAviso(cambios.length ? "Inventario corregido" : "Todo coincide. Conteo guardado");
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
    filas: [["Nombre", "Variante", "Categoria", "SKU", "Ubicacion", "Cantidad", "Stock minimo", "Precio de compra", nombrePrecio(inv), "Invertido", "Valor de venta", "Estado", "Modelos compatibles", "Comentario"],
      ...db.articulos.filter((a) => a.inventario === inv).sort(porNombre).map((a) => [a.nombre, a.variante, a.categoria, a.sku, a.ubicacion, a.cantidad, a.minimo,
        a.costo, a.precio, r2(a.cantidad * a.costo), r2(a.cantidad * a.precio), ETIQUETAS[a.estado], a.modelos, a.comentario])],
  });
  const porImei = db.articulos.filter((a) => a.porImei).sort(porNombre).flatMap((a) => a.imeis.map((x) => [nombreCompleto(a), x.imei, x.color || "", x.gb || "", a.costo, a.precio]));
  descargarExcel([...Object.keys(INVENTARIOS).map(hoja), ...(porImei.length ? [{ nombre: "Telefonos por IMEI", filas: [["Telefono", "IMEI", "Color", "GB", "Precio de compra", "Precio de venta"], ...porImei] }] : [])], "inventario");
}
