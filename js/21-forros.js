// ===== 21. BIBLIOTECA DE FORROS: una foto por diseño, sin crear un articulo para cada uno =====
// En el inventario siguen los generales ("Forro de 200": 600 unidades). Cada foto esta unida a uno de ellos:
// de ahi sale su precio, y al venderla baja el general y la foto deja de salir.
// Las fotos van a la carpeta publica "forros" de la nube (las ve el catalogo); aqui solo se guardan sus datos.

const DIAS_VENDIDO = 30; // lo vendido se guarda este tiempo por si se devuelve; despues se borra con su foto
const direccionForro = (f) => NUBE.url + "/storage/v1/object/public/forros/" + encodeURIComponent(f.id) + ".jpg";
const codigoForro = (f) => (f.serie || "") + f.numero;
const precioForro = (f) => buscar("articulos", f.articulo)?.precio ?? f.precio;
const forrosDisponibles = () => db.forros.filter((f) => f.cantidad > 0);
const forrosVendidos = () => db.forros.filter((f) => f.cantidad <= 0);
const detalleForro = (f) => separarComas(f.modelos).join(", ") + ", codigo " + codigoForro(f);
const esCategoriaCover = (c) => /cover|funda|forro|case/.test(simple(c));
const articulosForro = () => db.articulos.filter((a) => a.inventario === "telefonos" && !a.porImei && tipoArticulo(a) === "Cover").sort((a, b) => a.precio - b.precio || porNombre(a, b));
const fotoForro = (f, clase) => h("img", { clase, src: direccionForro(f), alt: "Forro codigo " + codigoForro(f), loading: "lazy", decoding: "async", onerror: (ev) => ev.target.replaceWith(h("div", { clase: (clase || "") + " sin-foto" }, icono("inventario"))) });
const marcoForro = (f, alTocar) => h("div", { clase: "cat-foto", onclick: alTocar || (() => verFoto(direccionForro(f), "Forro codigo " + codigoForro(f))) }, fotoForro(f));

// Cuantos forros hay de verdad: una foto puede ser de 2 o 3 iguales
const unidadesForros = (lista, cuantos = (f) => f.cantidad) => lista.reduce((s, f) => s + Math.max(0, cuantos(f)), 0);
const textoCantidad = (lista, cuantos) => { const n = unidadesForros(lista, cuantos); return plural(n, "forro", "forros") + (n !== lista.length ? " (" + plural(lista.length, "diseño", "diseños") + ")" : ""); };
// Los modelos que se registraron juntos ("iPhone 13, iPhone 14") son un solo renglon: es el mismo forro.
// Lo anotado solo para uno de ellos va en su propio renglon: puede no servirle al otro (un forro de 16 Pro Max y uno de 17 Pro Max).
function forrosPorModelo(lista) {
  const juntos = new Map();
  for (const f of lista) {
    const nombres = new Map(separarComas(f.modelos).map((m) => [claveModelo(m), m])), clave = [...nombres.keys()].sort().join("|");
    if (!juntos.has(clave)) juntos.set(clave, { nombres, forros: [] });
    juntos.get(clave).forros.push(f);
  }
  return [...juntos].map(([clave, g]) => {
    const modelos = [...g.nombres.values()].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    return [clave, { nombre: modelos.length > 1 ? modelos.slice(0, -1).join(", ") + " y " + modelos.at(-1) : modelos[0] || "Sin modelo", modelos, forros: g.forros }];
  }).sort(([, a], [, b]) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
}
const ordenarForros = (l) => [...l].sort((a, b) => precioForro(a) - precioForro(b) || a.numero - b.numero);
const rangoPrecios = (lista) => { const p = lista.map(precioForro), a = Math.min(...p), b = Math.max(...p); return a === b ? moneda(a) : moneda(a) + " a " + moneda(b); };
const filaForros = (nombre, detalle, forros, alTocar) => h("button", { type: "button", clase: "fila-elegir", onclick: alTocar }, fotoForro(forros[0], "mini"), h("span", null, h("strong", null, nombre), h("small", null, detalle)), icono("flecha"));
const filaModelo = ([clave, g], alTocar, cuantos) => filaForros(g.nombre, textoCantidad(g.forros, cuantos) + ", " + rangoPrecios(g.forros), g.forros, () => alTocar(clave));

// ----- Por marca y por serie, como los ve el cliente en el catalogo. grupos: los de forrosPorModelo -----
// Un renglon con telefonos de dos marcas o dos series sale en las dos
function repartirForros(grupos, de, orden) {
  const m = new Map();
  for (const x of grupos) for (const k of new Set(x[1].modelos.length ? x[1].modelos.map(de) : [de("")])) { if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return new Map([...m].sort(([a], [b]) => orden(a, b)));
}
const forrosPorMarca = (grupos) => repartirForros(grupos, marcaDe, ordenMarcas);
function forrosPorSerie(marca, grupos) {
  const nombres = [...(SERIES[marca] || []).map(([n]) => n), OTRA_SERIE];
  return repartirForros(grupos, (m) => serieDe(marca, m), (a, b) => nombres.indexOf(a) - nombres.indexOf(b));
}
const forrosDe = (grupos) => [...new Set(grupos.flatMap(([, g]) => g.forros))];
const cuantosModelos = (forros) => new Set(forros.flatMap((f) => separarComas(f.modelos).map(claveModelo))).size;
// e: { marca, serie } donde se esta; se corrige si esa marca ya no tiene forros. ir: cambia de lugar
function pintarMarcas(caja, grupos, e, ir, vacio, cuantos) {
  const marcas = forrosPorMarca(grupos), marca1 = marcas.has(e.marca) ? e.marca : marcas.size === 1 ? [...marcas.keys()][0] : "", suyos = marcas.get(marca1); // si solo hay una marca se abre sola
  caja.className = suyos ? "apilado" : "lista";
  if (!suyos) return listaPorPartes(caja, [...marcas], ([marca, l]) => { const f = forrosDe(l), n = marca === OTRAS ? 0 : cuantosModelos(f.filter((x) => separarComas(x.modelos).some((m) => marcaDe(m) === marca))); return filaForros(marca, (n ? plural(n, "modelo", "modelos") + ", " : "") + textoCantidad(f, cuantos), f, () => ir({ marca, serie: "", grupo: "" })); }, vacio);
  const series = forrosPorSerie(marca1, suyos), modelo = (x) => filaModelo(x, (grupo) => ir({ grupo }), cuantos);
  if (series.size < 2) return rellenar(caja, h("div", { clase: "lista" }, suyos.map(modelo)));
  const ver = [...series].filter(([s]) => !e.serie || s === e.serie);
  rellenar(caja, h("div", { clase: "chips", role: "group", "aria-label": "Serie" }, [["", "Todas"], ...[...series.keys()].map((s) => [s, s])].map(([s, t]) => h("button", { type: "button", clase: "chip" + (s === e.serie ? " azul" : ""), "aria-pressed": String(s === e.serie), onclick: () => ir({ serie: s }) }, t))),
    ver.map(([s, l]) => [h("h3", null, s + " (" + plural(unidadesForros(forrosDe(l), cuantos), "forro", "forros") + ")"), h("div", { clase: "lista" }, l.map(modelo))]));
}
// Camino para volver: [[texto, a donde]]. El ultimo es donde se esta
function pintarRuta(ruta, pasos, ir) {
  ruta.hidden = pasos.length < 2;
  rellenar(ruta, pasos.map(([t, a], n) => [n > 0 && " / ", n < pasos.length - 1 ? boton(t, "enlace", () => ir(a)) : h("b", null, t)]));
}
// Al abrir un modelo: los que se registraron para ese y para otro a la vez
const forrosCompartidos = (lista, grupo) => ordenarForros(lista.filter((f) => !grupo.forros.includes(f) && grupo.modelos.every((m) => separarComas(f.modelos).some((x) => claveModelo(x) === claveModelo(m))))).map((f) => [f, separarComas(f.modelos).join(" y ")]);
// Los de otro modelo que ya se comprobo que comparte forro con el que se busca: [forro, de cual es]
function forrosCompatibles(lista, texto) {
  const clave = claveModelo(texto), corta = clave.replace(/ [45]g$/, ""), es = (m) => esModelo(m, clave) || esModelo(m, corta);
  if (!clave) return [];
  const otros = db.compat.filter((c) => c.tipo === "Cover" && c.verificado && !c.descartado && c.modelos.some(es)).flatMap((c) => c.modelos).filter((m) => !es(m));
  return ordenarForros(lista).filter((f) => !separarComas(f.modelos).some(es)).map((f) => [f, otros.find((m) => separarComas(f.modelos).some((x) => esModelo(x, claveModelo(m))))]).filter(([, m]) => m);
}

// ----- Contar por precio: lo que hay en fotos contra lo que dice el inventario -----
const PRECIOS_FORRO = [100, 150, 200, 250, 300, 350, 400];
function conteoForros() {
  const m = new Map(PRECIOS_FORRO.map((p) => [p, { precio: p, fotos: 0, inventario: 0 }]));
  const de = (p) => { if (!m.has(p)) m.set(p, { precio: p, fotos: 0, inventario: 0 }); return m.get(p); };
  for (const f of forrosDisponibles()) de(precioForro(f)).fotos += f.cantidad;
  for (const a of articulosForro()) if (a.cantidad > 0) de(a.precio).inventario += a.cantidad;
  return [...m.values()].sort((a, b) => a.precio - b.precio);
}
function tablaConteo(alTocar) {
  const filas = conteoForros(), total = { fotos: filas.reduce((s, x) => s + x.fotos, 0), inventario: filas.reduce((s, x) => s + x.inventario, 0) };
  const resultado = ({ fotos, inventario: n }) => (!fotos && !n ? pastilla("No hay", "gris") : fotos === n ? pastilla("Cuadra", "verde") : n > fotos ? pastilla((n - fotos) + " sin foto", "ambar") : pastilla((fotos - n) + " de mas", "rojo"));
  const celdas = (nombre, x) => [h("b", null, nombre), h("span", null, String(x.fotos)), h("span", null, String(x.inventario)), resultado(x)];
  return h("div", { clase: "conteo-forros" }, h("div", { clase: "conteo-titulo" }, ["Forro de", "Biblioteca", "Inventario", ""].map((t) => h("span", null, t))),
    filas.map((x) => h("button", { type: "button", disabled: !x.fotos, "aria-label": "Forros de " + x.precio + ": " + x.fotos + " en la biblioteca y " + x.inventario + " en el inventario", onclick: () => alTocar(x.precio) }, celdas("$" + x.precio.toLocaleString("es-DO"), x))),
    h("div", { clase: "conteo-total" }, celdas("Todos", total)));
}

// ----- Vender una foto -----
const forroEnCarrito = (id) => carrito.lineas.reduce((s, l) => s + (l.forro === id ? l.cantidad : 0), 0);
function venderForro(f) {
  f = buscar("forros", f.id);
  if (!f || f.cantidad - forroEnCarrito(f.id) <= 0) { mostrarAviso(f && forroEnCarrito(f.id) ? "Ese forro ya esta en la caja" : "Ese forro ya se vendio"); return false; }
  const a = buscar("articulos", f.articulo);
  if (!a) { avisar("Este forro no esta unido a ningun articulo del inventario. Editalo en Biblioteca de forros y escoge cual es."); return false; }
  if (a.cantidad - cantidadEnCarrito(a.id) <= 0) { avisar('En el inventario no quedan unidades de "' + nombreCompleto(a) + '". Corrige la cantidad en Inventario y vuelve a intentarlo.'); return false; }
  const linea = carrito.lineas.find((l) => l.forro === f.id && !l.combo);
  if (linea) linea.cantidad += 1; else carrito.lineas.push({ id: a.id, cantidad: 1, tipo: "monto", valor: 0, forro: f.id });
  cambioCarrito();
  refrescar();
  mostrarAviso("Agregado a la caja");
  return true;
}
// Las fotos que se venden, con la cantidad que les queda. lineas: las del carrito
function bajarForros(lineas, fecha) {
  const n = new Map();
  for (const l of lineas) if (l.forro && buscar("forros", l.forro)) n.set(l.forro, (n.get(l.forro) || 0) + l.cantidad);
  return [...n].map(([id, cant]) => { const f = buscar("forros", id), cantidad = f.cantidad - cant; return { ...f, cantidad, ...(cantidad <= 0 ? { agotado: fecha } : {}) }; });
}
// Lo contrario: la venta se anulo o el forro volvio bueno. cuales: [{ i: lo vendido, cant }]
function volverForros(cuales) {
  const n = new Map();
  for (const { i, cant } of cuales) if (i.forro && cant > 0 && buscar("forros", i.forro)) n.set(i.forro, (n.get(i.forro) || 0) + cant);
  return [...n].map(([id, cant]) => { const { agotado, ...f } = buscar("forros", id), cantidad = f.cantidad + cant; return { ...f, cantidad, ...(cantidad <= 0 && agotado ? { agotado } : {}) }; });
}
// En la caja: se escribe el modelo y se toca la foto
const TITULO_COMPARTIDOS = "Tambien le sirven, anotados junto con otro modelo", TITULO_COMPATIBLES = "De otro modelo, ya comprobado que le sirve";
let modeloCaja = "", grupoCaja = "", antesCaja = ""; // antesCaja: lo que se busco antes de abrir el modelo
const lugarCaja = { marca: "", serie: "" };
function escogerForro() {
  const texto = h("input", { type: "search", value: modeloCaja, placeholder: "Modelo o codigo: iPhone 11 Pro Max, 45", "aria-label": "Modelo o codigo del forro" }), caja = h("div");
  const ruta = h("nav", { clase: "cat-ruta", "aria-label": "Modelo" }), parecidos = h("div", { clase: "chips parecidos" }), tituloOtros = h("h3"), otros = h("div", { clase: "cat-rejilla" });
  const quedan = (f) => f.cantidad - forroEnCarrito(f.id);
  const opcion = (f, nota) => h("button", { type: "button", clase: "cat-articulo cat-opcion", "aria-label": "Vender forro " + detalleForro(f), onclick: () => { if (venderForro(f)) v.cerrar(); } },
    marcoForro(f, () => {}), h("span", null, h("strong", null, moneda(precioForro(f))), h("small", null, "Codigo " + codigoForro(f) + (quedan(f) > 1 ? ", quedan " + quedan(f) : "")), nota && h("small", null, nota)));
  const pintar = () => {
    modeloCaja = texto.value.trim();
    const libres = forrosDisponibles().filter((f) => quedan(f) > 0), grupos = forrosPorModelo(libres), grupo = !modeloCaja && grupos.find(([c]) => c === grupoCaja)?.[1];
    if (!grupo) grupoCaja = "";
    const abrir = (c) => ir({ grupo: c, texto: "", antes: modeloCaja });
    if (!modeloCaja && !forrosPorMarca(grupos).has(lugarCaja.marca)) lugarCaja.marca = lugarCaja.serie = "";
    pintarRuta(ruta, [["Todas las marcas", { marca: "", serie: "", grupo: "", texto: "", antes: "" }], grupo && antesCaja ? ["Busqueda: " + antesCaja, { grupo: "", texto: antesCaja, antes: "" }] : !modeloCaja && lugarCaja.marca && [lugarCaja.marca, { grupo: "" }], grupo ? [grupo.nombre] : modeloCaja && [modeloCaja]].filter(Boolean), ir);
    const hallado = modeloCaja ? hallarForros(libres, modeloCaja) : null, chips = !!hallado?.fotos.length && hallado.parecidos.length > 0;
    parecidos.hidden = !chips;
    rellenar(parecidos, chips && chipsParecidos(hallado.parecidos, abrir, quedan));
    const sirven = grupo ? forrosCompartidos(libres, grupo) : modeloCaja ? forrosCompatibles(libres, modeloCaja) : [];
    tituloOtros.textContent = grupo ? TITULO_COMPARTIDOS : TITULO_COMPATIBLES;
    otros.hidden = tituloOtros.hidden = sirven.length === 0;
    listaPorPartes(otros, sirven, ([f, de]) => opcion(f, "Es de " + de), "", 12);
    caja.className = grupo || hallado?.fotos.length ? "cat-rejilla" : "lista";
    if (grupo) listaPorPartes(caja, ordenarForros(grupo.forros), (f) => opcion(f), "", 24);
    else if (!hallado) pintarMarcas(caja, grupos, lugarCaja, ir, "No hay forros en la biblioteca.", quedan);
    else if (hallado.fotos.length) listaPorPartes(caja, hallado.fotos, (f) => opcion(f, separarComas(f.modelos).join(", ")), "", 24);
    else listaPorPartes(caja, hallado.parecidos, (x) => filaModelo(x, abrir, quedan), "No hay forros con ese modelo o codigo.");
  };
  const ir = (a) => { if ("marca" in a) lugarCaja.marca = a.marca; if ("serie" in a) lugarCaja.serie = a.serie; if ("grupo" in a) grupoCaja = a.grupo; if ("antes" in a) antesCaja = a.antes; if ("texto" in a) texto.value = a.texto; pintar(); };
  texto.addEventListener("input", esperar(() => { grupoCaja = antesCaja = ""; pintar(); }));
  const v = ventana({ titulo: "Escoger forro por foto", ancho: "grande", cuerpo: h("div", { clase: "apilado" }, texto, ruta, parecidos, caja, tituloOtros, otros) });
  pintar();
}
// Buscar en la biblioteca. "j" o "j5" trae todos los que empiezan asi; "cover j5 prime" es igual que "j5 prime".
// fotos: los de ese modelo exacto, ese codigo o esa nota. parecidos: los demas modelos ("iPhone 15 Pro" al buscar "iPhone 15"), aparte para no confundirlos al vender.
const sinPalabraForro = (t) => simple(t).split(/\s+/).filter((p) => p && !/^(forros?|covers?|fundas?|cases?|carcasas?|de|para)$/.test(p)).join(" ");
function hallarForros(lista, texto) {
  const q = sinPalabraForro(texto), clave = claveModelo(q), grupos = forrosPorModelo(lista);
  if (!clave) return { fotos: [], codigos: [], exactos: [], parecidos: simple(texto).trim() ? grupos : [] };
  const exacto = ([, g]) => g.modelos.some((m) => esModelo(m, clave)), exactos = grupos.filter(exacto), codigos = lista.filter((f) => simple(codigoForro(f)) === q);
  let parecidos = grupos.filter((x) => !exacto(x) && x[1].modelos.some((m) => encuentra(q, m)));
  const ya = new Set([...exactos, ...parecidos].flatMap(([, g]) => g.forros));
  let fotos = [...new Set([...codigos, ...ordenarForros(forrosDe(exactos)), ...ordenarForros(lista.filter((f) => f.nota && !ya.has(f) && encuentra(q, f.modelos, f.nota)))])];
  const filas = [...exactos, ...parecidos];
  if (!fotos.length && parecidos.length === 1) { fotos = ordenarForros(parecidos[0][1].forros); parecidos = []; }
  return { fotos, codigos, exactos, parecidos, filas };
}
// Todos seguidos: primero los del modelo exacto. soloExactos: los demas solo si de ese no hay
function buscarForros(lista, texto, soloExactos) {
  const { fotos, parecidos } = hallarForros(lista, texto);
  return soloExactos && fotos.length ? fotos : [...new Set([...fotos, ...parecidos.flatMap(([, g]) => ordenarForros(g.forros))])];
}
const chipsParecidos = (grupos, alTocar, cuantos) => [h("b", null, "Tambien hay de:"), grupos.map(([c, g]) => h("button", { type: "button", clase: "chip", onclick: () => alTocar(c) }, g.nombre + " (" + unidadesForros(g.forros, cuantos) + ")"))];
// Lo que hay en la biblioteca de lo que se busca en la caja o en el inventario. Devuelve los renglones que salieron
const VER_FORROS = 5;
function pintarForrosHallados(cont, lista, texto, { alGrupo, alTexto, cuantos }) {
  const { codigos, filas = [], parecidos } = hallarForros(lista, texto), grupos = filas.length ? filas : parecidos, total = grupos.length + codigos.length;
  cont.hidden = !total;
  rellenar(cont, total > 0 && [h("h3", null, "En la biblioteca de forros"), h("div", { clase: "lista" },
    codigos.map((f) => filaForros("Forro codigo " + codigoForro(f), separarComas(f.modelos).join(", ") + ", " + moneda(precioForro(f)), [f], () => alTexto(codigoForro(f)))),
    grupos.slice(0, VER_FORROS).map((x) => filaModelo(x, alGrupo, cuantos))), grupos.length > VER_FORROS && boton("Ver los " + grupos.length + " modelos con forro", "suave", () => alTexto(texto))]);
  return total;
}
// Para no escribir el modelo cada vez: los de la biblioteca (los que se registraron juntos, juntos) y los demas que conoce la app
function elegirModelo() {
  return new Promise((resolver) => {
    let elegido = null, marca = "";
    const propios = forrosPorModelo(db.forros).filter(([, g]) => g.modelos.length).map(([, g]) => ({ nombre: g.nombre, modelos: g.modelos, forros: g.forros })), claves = new Set(propios.flatMap((x) => x.modelos.map(claveModelo))), otros = [];
    for (const m of [...db.compat.flatMap((c) => c.modelos), ...db.articulos.flatMap((a) => separarComas(a.modelos))]) { const k = claveModelo(m); if (k && !claves.has(k)) { claves.add(k); otros.push({ nombre: m, modelos: [m] }); } }
    otros.sort(porNombre);
    const texto = h("input", { type: "search", placeholder: "Buscar: j5, iPhone 15, note", "aria-label": "Buscar modelo registrado" }), chips = h("div", { clase: "chips", role: "group", "aria-label": "Marca" }), nota = h("p", { clase: "nota" }), caja = h("div", { clase: "lista" });
    const pintar = () => {
      const todos = [...propios, ...otros], marcas = [...new Set(todos.flatMap((x) => x.modelos.map(marcaDe)))].sort(ordenMarcas);
      chips.hidden = marcas.length < 2;
      chips.replaceChildren(...["", ...marcas].map((m) => h("button", { type: "button", clase: "chip" + (m === marca ? " azul" : ""), "aria-pressed": String(m === marca), onclick: () => { marca = m; pintar(); } }, !m ? "Todas" : m === OTRAS ? "Otras" : m)));
      const l = todos.filter((x) => (!marca || x.modelos.some((m) => marcaDe(m) === marca)) && x.modelos.some((m) => encuentra(sinPalabraForro(texto.value), m)));
      nota.textContent = l.length ? "Toca el modelo y se agrega." : "";
      listaPorPartes(caja, l, (x) => h("button", { type: "button", clase: "fila-elegir", onclick: () => { elegido = x.modelos; v.cerrar(); } }, h("span", null, h("strong", null, x.nombre), h("small", null, !x.forros ? "Todavia sin forros" : unidadesForros(x.forros) ? "En la biblioteca: " + textoCantidad(x.forros.filter((f) => f.cantidad > 0)) : "En la biblioteca, ya vendidos"))), "Ese modelo no esta registrado. Cierra esta ventana y escribelo.");
    };
    texto.addEventListener("input", esperar(pintar));
    const v = ventana({ titulo: "Modelos registrados", alCerrar: () => resolver(elegido), cuerpo: h("div", { clase: "apilado" }, texto, chips, nota, caja) });
    pintar();
  });
}

// ----- La pantalla -----
const TODAS_MARCAS = { texto: "", grupo: "", marca: "", serie: "", antes: "", precio: 0 };
const filtroForros = { ver: "hay", elegir: false, ...TODAS_MARCAS }; // grupo: los modelos abiertos; antes: lo que se busco antes de abrirlos; precio: 0 = todos
function irAForros(cambios) { // desde el inventario
  Object.assign(filtroForros, { ver: "hay", elegir: false }, TODAS_MARCAS, cambios);
  location.hash = "#/forros";
}
const elegidosForro = new Set();
let conteoAbierto = false;
VISTAS.forros = {
  titulo: "Biblioteca de forros", ico: "camara", permiso: "inventario",
  dibujar(cont) {
    const f = filtroForros, edita = puede("editar");
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar: j5, iPhone 15 o codigo", "aria-label": "Buscar forro" });
    const acciones = h("div", { clase: "acciones-vista" }), resumen = h("div", { clase: "datos" }), nota = h("p", { clase: "nota" }), ruta = h("nav", { clase: "cat-ruta", "aria-label": "Modelo" }), parecidos = h("div", { clase: "chips parecidos" }), caja = h("div"), barra = h("div", { clase: "acciones" });
    const conteo = h("details", { clase: "mas-datos", open: conteoAbierto, ontoggle: () => { conteoAbierto = conteo.open; } }), tituloOtros = h("h3"), otros = h("div", { clase: "cat-rejilla" });
    const ir = (cambios) => { Object.assign(f, cambios); texto.value = f.texto; elegidosForro.clear(); pintar(); };
    const pintarBarraForros = () => {
      barra.hidden = !f.elegir;
      if (f.elegir) rellenar(barra, h("b", null, plural(elegidosForro.size, "elegido", "elegidos")), elegidosForro.size > 0 && boton("Borrar los elegidos", "secundario peligro", () => quitarForros([...elegidosForro])));
    };
    const tarjeta = (x, nota) => {
      const a = buscar("articulos", x.articulo), vendido = x.cantidad <= 0;
      const elegido = () => elegidosForro.has(x.id);
      const caja = h("article", { clase: "cat-articulo" + (elegido() ? " elegido" : "") }, marcoForro(x, f.elegir && (() => tocar())), h("div", null, h("strong", null, "Codigo " + codigoForro(x)), h("small", null, separarComas(x.modelos).join(", ")), x.nota && h("small", null, x.nota), nota && h("small", { clase: "cat-sirve" }, nota),
        !a && pastilla("Sin articulo", "rojo"), x.cantidad > 1 && pastilla("Quedan " + x.cantidad, "azul"), vendido && x.agotado && h("small", null, "Vendido el " + formatoDia(x.agotado))),
      h("div", { clase: "cat-pie" }, h("b", null, moneda(precioForro(x))),
        f.elegir ? marca("elegir", "Elegir", elegido(), { onchange: () => tocar() }) : [!vendido && puede("caja") && boton("Vender", "", () => venderForro(x)),
          edita && !vendido && boton("Editar", "secundario", () => editarForro(x)), edita && vendido && boton("Volver a poner", "secundario", async () => { await guardar({ forros: volverForros([{ i: { forro: x.id }, cant: 1 - x.cantidad }]) }); refrescar(); }),
          edita && boton("Borrar", "secundario peligro", () => quitarForros([x.id]))]));
      const tocar = () => { if (elegido()) elegidosForro.delete(x.id); else elegidosForro.add(x.id); caja.classList.toggle("elegido", elegido()); const c = caja.querySelector("input"); if (c) c.checked = elegido(); pintarBarraForros(); };
      return caja;
    };
    const pintar = () => {
      const todos = forrosDisponibles(), vendidos = forrosVendidos(), hay = f.precio ? todos.filter((x) => precioForro(x) === f.precio) : todos;
      for (const id of elegidosForro) if (!buscar("forros", id)) elegidosForro.delete(id);
      const grupos = forrosPorModelo(hay), abierto = f.ver === "hay" && !f.texto && grupos.find(([c]) => c === f.grupo)?.[1];
      if (!abierto) f.grupo = "";
      const marcas = forrosPorMarca(grupos);
      if (!marcas.has(f.marca)) f.marca = f.serie = "";
      const deMarca = f.marca && !f.texto ? forrosDe(forrosPorSerie(f.marca, marcas.get(f.marca)).get(f.serie) || marcas.get(f.marca)) : hay;
      const lista = f.ver !== "hay" ? vendidos : abierto ? abierto.forros : deMarca;
      rellenar(acciones, edita && sesion && boton("+ Agregar fotos", "", () => agregarForros((abierto ? abierto.modelos : f.texto && grupos.find(([, g]) => g.modelos.some((m) => claveModelo(m) === claveModelo(f.texto)))?.[1].modelos || []).join(", "))),
        edita && db.forros.length > 0 && boton(f.elegir ? "Terminar" : "Elegir varios", "secundario", () => { f.elegir = !f.elegir; elegidosForro.clear(); pintar(); }));
      resumen.replaceChildren(dato("Forros disponibles", String(unidadesForros(hay))), dato("Diseños con foto", String(hay.length)), dato("Modelos", String(new Set(hay.flatMap((x) => separarComas(x.modelos).map(claveModelo))).size)));
      conteo.hidden = f.ver !== "hay" || !!f.texto || !!abierto || !!f.marca || !!f.precio || !todos.length;
      rellenar(conteo, h("summary", null, "Contar por precio contra el inventario"), tablaConteo((precio) => ir({ precio })),
        h("p", { clase: "nota" }, "Toca un precio para ver sus forros. \"Sin foto\": estan en el inventario y les falta la foto. \"De mas\": hay mas en la biblioteca que en el inventario, cuentalos."));
      nota.textContent = !sesion ? "La biblioteca guarda las fotos en la nube: entra con la cuenta de la tienda para usarla."
        : f.ver === "hay" ? "Al vender uno desde su foto, sale de aqui y del catalogo. Si se vendio sin tocar la foto, borralo." : "Vendidos en los ultimos " + DIAS_VENDIDO + " dias. Despues se borran solos.";
      const porModelo = !f.texto && !abierto && f.ver === "hay" && !f.elegir;
      const hallado = f.texto && f.ver === "hay" && !f.elegir ? hallarForros(lista, f.texto) : null, abrir = (grupo) => ir({ grupo, texto: "", antes: f.texto });
      pintarRuta(ruta, [["Todas las marcas", TODAS_MARCAS], f.precio && ["Forros de " + moneda(f.precio), { ...TODAS_MARCAS, precio: f.precio }],
        abierto && f.antes ? ["Busqueda: " + f.antes, { texto: f.antes, grupo: "", antes: "" }] : f.marca && !f.texto && [f.marca, { grupo: "" }], abierto ? [abierto.nombre] : f.texto && [f.texto]].filter(Boolean), ir);
      const chips = !!hallado?.fotos.length && hallado.parecidos.length > 0;
      parecidos.hidden = !chips;
      rellenar(parecidos, chips && chipsParecidos(hallado.parecidos, abrir));
      const sirven = f.ver !== "hay" || f.elegir ? [] : abierto ? forrosCompartidos(hay, abierto) : forrosCompatibles(hay, f.texto);
      tituloOtros.textContent = abierto ? TITULO_COMPARTIDOS : TITULO_COMPATIBLES;
      otros.hidden = tituloOtros.hidden = sirven.length === 0;
      listaPorPartes(otros, sirven, ([x, de]) => tarjeta(x, "Es de " + de), "", 12);
      const enFilas = hallado && !hallado.fotos.length;
      caja.className = enFilas ? "lista" : "cat-rejilla";
      if (porModelo) pintarMarcas(caja, grupos, f, ir, "Todavia no hay forros. Toca Agregar fotos para empezar.");
      else if (enFilas) listaPorPartes(caja, hallado.parecidos, (g) => filaModelo(g, abrir), "No hay forros con ese modelo o codigo.");
      else listaPorPartes(caja, hallado ? hallado.fotos : f.texto ? buscarForros(lista, f.texto) : abierto ? ordenarForros(lista) : [...lista].sort((a, b) => (b.agotado || b.creado || "").localeCompare(a.agotado || a.creado || "")), (x) => tarjeta(x), f.texto ? "No hay forros con ese modelo o codigo." : f.ver === "hay" ? "Todavia no hay forros." : "Ningun forro vendido en estos dias.", 30);
      pintarBarraForros();
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value.trim(); f.grupo = f.antes = ""; elegidosForro.clear(); pintar(); }));
    agregar(cont, acciones, resumen, h("div", { clase: "buscar" }, texto), pestanas([["hay", "Disponibles"], ["vendidos", "Vendidos"]], f.ver, (x) => ir({ ...TODAS_MARCAS, ver: x, texto: f.texto })), conteo, nota, ruta, barra, parecidos, caja, tituloOtros, otros);
    pintar();
    limpiarForros();
    return pintar;
  },
};

// ----- Agregar, editar y borrar -----
const listaArticulosForro = (elegido) => lista("articulo", [["", "Escoge cual es"], ...articulosForro().map((a) => [a.id, nombreCompleto(a) + ", " + moneda(a.precio) + " (hay " + a.cantidad + ")"])], elegido || "", { required: true });
async function subirFotoForro(id, imagen) {
  await llamarNube("/storage/v1/object/forros/" + id + ".jpg", { cuerpo: await (await fetch(imagen)).blob(), tipo: "image/jpeg", token: await tokenActual(), espera: 60000, cache: "max-age=31536000" });
}
function agregarForros(modelo) {
  if (articulosForro().length === 0) return avisar("Primero crea en Inventario los forros generales por precio, por ejemplo Forro de 200, en la categoria Cover.");
  const fotos = []; // { id, imagen, cantidad }
  const vista = h("div", { clase: "fotos" }), cuenta = h("p", { clase: "nota", role: "status" });
  let subiendo = false;
  const cuantos = (x) => Math.max(1, Math.round(numero(x.cantidad))), suman = () => fotos.reduce((s, x) => s + cuantos(x), 0);
  const contar = () => {
    cuenta.textContent = fotos.length ? plural(fotos.length, "foto lista", "fotos listas") + " para subir, " + plural(suman(), "forro", "forros") + " en total. Si tienes varios iguales, escribe cuantos debajo de su foto." : "Escoge las fotos de todos los forros de este modelo que tengan el mismo precio.";
  };
  const pintar = () => {
    contar();
    vista.replaceChildren(...fotos.map((x, n) => h("div", { clase: "foto-cuantos" }, h("button", { type: "button", clase: "quitar-foto", "aria-label": "Quitar esta foto", onclick: () => { if (subiendo) return; fotos.splice(fotos.indexOf(x), 1); pintar(); } }, h("img", { src: x.imagen, alt: "" }), h("b", null, "\u00d7")),
      h("label", null, "Cuantos hay", h("input", { type: "number", inputmode: "numeric", min: 1, step: 1, required: true, value: x.cantidad, "aria-label": "Cuantos hay de la foto " + (n + 1), onfocus: (ev) => ev.target.select(), oninput: (ev) => { x.cantidad = ev.target.value; contar(); } })))));
  };
  const modelos = campoModelos(modelo || "", "Pon varios si el mismo forro les sirve: saldran juntos en la biblioteca.", elegirModelo);
  formulario({
    titulo: "Agregar fotos de forros", guardar: "Subir fotos", ancho: "media",
    campos: [modelos.nodo, campo("Cual forro del inventario es", listaArticulosForro(), "De ahi sale el precio. La cantidad del inventario no cambia."),
      botonesFoto(async (archivo) => { const imagen = await reducirImagen(archivo, 700, 0.75); fotos.push({ id: nuevoId(), imagen, cantidad: 1 }); pintar(); }, true), cuenta, vista,
      campo("Nota (opcional)", entrada("nota", "", { maxlength: 80, placeholder: "Con soporte, transparente..." }), "El cliente la ve en el catalogo.")],
    async alGuardar(d) {
      const a = buscar("articulos", d.articulo);
      if (modelos.vacio()) { await avisar("Escribe el modelo del telefono."); return false; }
      if (!a) { await avisar("Escoge cual forro del inventario es."); return false; }
      if (!fotos.length) { await avisar("Escoge al menos una foto."); return false; }
      subiendo = true;
      const total = fotos.length, unidades = suman();
      let motivo = "";
      try {
        while (fotos.length && !motivo) { // de 6 en 6: lo que ya subio queda guardado aunque se corte el internet
          const parte = fotos.slice(0, 6);
          cuenta.textContent = "Subiendo " + (total - fotos.length + 1) + " de " + total + ". No cierres esta ventana.";
          const r = await Promise.allSettled(parte.map((x) => subirFotoForro(x.id, x.imagen)));
          motivo = r.find((x) => x.status === "rejected")?.reason?.message || "";
          const bien = parte.filter((_, n) => r[n].status === "fulfilled");
          if (!bien.length) break;
          const desde = siguiente("forros", "numero");
          await guardar({ forros: bien.map((x, n) => ({ id: x.id, numero: desde + n, ...conSerie(), modelos: d.modelos, articulo: a.id, precio: a.precio, cantidad: cuantos(x), nota: d.nota, creado: ahoraISO(), usuario: usuarioNombre() })) });
          for (const x of bien) fotos.splice(fotos.indexOf(x), 1);
        }
      } finally { subiendo = false; pintar(); refrescar(); }
      if (fotos.length) { await avisar("Subieron " + (total - fotos.length) + " de " + total + ". " + motivo + "\nLas que faltan siguen aqui: toca Subir fotos otra vez."); return false; }
      mostrarAviso(plural(unidades, "forro agregado", "forros agregados"));
    },
  });
  pintar();
}
function editarForro(f) {
  f = buscar("forros", f.id);
  if (!f) return;
  const modelos = campoModelos(f.modelos, "", elegirModelo);
  formulario({
    titulo: "Forro codigo " + codigoForro(f), ancho: "chica",
    campos: [h("div", { clase: "forro-editar" }, marcoForro(f)), modelos.nodo, campo("Cual forro del inventario es", listaArticulosForro(f.articulo), "De ahi sale el precio."),
      campo("Cuantos iguales hay", entradaEntero("cantidad", f.cantidad, { min: 1, required: true })), campo("Nota (opcional)", entrada("nota", f.nota, { maxlength: 80 }))],
    async alGuardar(d) {
      const actual = buscar("forros", f.id), a = buscar("articulos", d.articulo);
      if (!actual) { await avisar("Este forro ya se borro en otro equipo."); return; }
      if (modelos.vacio()) { await avisar("Escribe el modelo del telefono."); return false; }
      // se guarda la diferencia: si mientras tanto se vendio uno, no se pierde
      await guardar({ forros: [{ ...actual, modelos: d.modelos, articulo: d.articulo, precio: a?.precio ?? actual.precio, nota: d.nota, cantidad: actual.cantidad + Math.max(1, Math.round(numero(d.cantidad))) - f.cantidad }] });
      refrescar();
    },
  });
}
async function quitarForros(ids) {
  if (!(await confirmar("Borrar " + plural(ids.length, "forro", "forros") + " de la biblioteca?\nLa foto se borra para siempre. La cantidad del inventario no cambia.", "Borrar", true))) return;
  await borrarForros(ids);
  elegidosForro.clear();
  refrescar();
  mostrarAviso(plural(ids.length, "forro borrado", "forros borrados"));
}
// Las fotos que falten por borrar de la nube (sin internet) quedan anotadas y se intenta otra vez al abrir la biblioteca
const fotosPorBorrar = () => leerLista("vm_forros_borrar");
async function borrarForros(ids) {
  await guardar({}, { forros: ids });
  localStorage.setItem("vm_forros_borrar", JSON.stringify([...new Set([...fotosPorBorrar(), ...ids])]));
  borrarFotosForros();
}
async function borrarFotosForros() {
  const ids = fotosPorBorrar().slice(0, 200);
  if (!sesion || !ids.length) return;
  try {
    await llamarNube("/storage/v1/object/forros", { metodo: "DELETE", cuerpo: { prefixes: ids.map((id) => id + ".jpg") }, token: await tokenActual() });
    localStorage.setItem("vm_forros_borrar", JSON.stringify(fotosPorBorrar().filter((id) => !ids.includes(id))));
  } catch (e) { console.warn("Fotos de forros por borrar:", e.message); }
}
let forrosLimpios = false;
async function limpiarForros() { // una vez por sesion, y solo quien tiene permiso
  if (forrosLimpios || !sesion || !puede("editar")) return;
  forrosLimpios = true;
  const viejos = forrosVendidos().filter((f) => f.agotado && diasDesde(f.agotado) > DIAS_VENDIDO).map((f) => f.id);
  if (viejos.length) { await borrarForros(viejos); refrescar(); } else borrarFotosForros();
}
