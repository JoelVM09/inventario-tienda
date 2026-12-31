// ===== 9. COMPATIBILIDAD (covers, protectores y piezas) y NOTAS =====

// Dos secciones: lo que se pone por fuera del telefono y las piezas que van por dentro
const SECCIONES_COMPAT = {
  accesorios: { nombre: "Accesorios", tipos: ["Cover", "Protector", "Otro"] },
  piezas: { nombre: "Piezas", tipos: ["Pantalla", "Bateria", "Flex", "Flex de audio", "Flex de encendido", "Flex pin", "Flex Main", "Flex pantalla", "Otra pieza"] },
};
// "Pieza" es el tipo unico que habia antes de separar las piezas por clase
const seccionCompat = (tipo) => (SECCIONES_COMPAT.accesorios.tipos.includes(tipo) ? "accesorios" : "piezas"); // un tipo escrito por la tienda siempre es una pieza
// Los tipos que la tienda agrega ("Camara trasera") no se guardan aparte: son los que usan sus grupos
let propios = [], propiosDe = null;
function tiposPropios() {
  if (propiosDe !== db.compat) {
    propiosDe = db.compat;
    const m = new Map();
    for (const c of db.compat) if (!c.borrado && c.tipo !== "Pieza" && seccionCompat(c.tipo) === "piezas" && !SECCIONES_COMPAT.piezas.tipos.includes(c.tipo)) m.set(simple(c.tipo), c.tipo);
    propios = [...m.values()].sort((a, b) => b.length - a.length); // el mas largo primero: "Camara trasera" antes que "Camara"
  }
  return propios;
}
const tiposPieza = () => { const [otra, ...base] = [...SECCIONES_COMPAT.piezas.tipos].reverse(); return [...base.reverse(), ...[...tiposPropios()].sort((a, b) => a.localeCompare(b, "es")), otra]; };
const tiposDe = (seccion) => (seccion === "piezas" ? tiposPieza() : SECCIONES_COMPAT.accesorios.tipos);
// Buscar "Flex" trae todos los flex; "Otra pieza" trae tambien el tipo unico de antes
const esTipo = (tipo, elegido) => elegido === "todos" || tipo === elegido || (elegido === "Flex" && /^flex /i.test(tipo)) || (elegido === "Otra pieza" && tipo === "Pieza");
// Cual flex es, si lo dice con claridad. Si nombra dos ("encendido y volumen") queda como Flex
const PISTAS_FLEX = [["Flex de encendido", /encend|power/], ["Flex de audio", /audio|volum/], ["Flex Main", /\bmain\b|principal|placa/], ["Flex pantalla", /pantalla|display|lcd|oled/], ["Flex pin", /\bpin\b|carga|puerto|conector/]];
function cualFlex(categoria, nombre) {
  for (const x of [categoria, nombre]) { const son = PISTAS_FLEX.filter(([, r]) => r.test(x)); if (son.length) return son.length === 1 ? son[0][0] : "Flex"; }
  return "Flex";
}
function tipoArticulo(a) {
  if (!seVende(a)) return "";
  if (a.inventario === "piezas") {
    const clase = (x) => (/bater/.test(x) ? "Bateria" : /flex|puerto|conector|centro de carga|pin de carga/.test(x) ? "Flex" : /pantalla|display|lcd|oled|tactil|modulo/.test(x) ? "Pantalla" : "");
    const categoria = simple(a.categoria), nombre = simple(a.nombre), es = clase(categoria) || clase(nombre) || "Otra pieza"; // la categoria manda: "Flex de pantalla" es un flex
    if (es !== "Flex" && es !== "Otra pieza") return es;
    const propio = tiposPropios().find((t) => simple(t).split(/\s+/).filter((p) => p.length > 2).every((p) => (categoria + " " + nombre).includes(p)));
    return propio || (es === "Flex" ? cualFlex(categoria, nombre) : es);
  }
  const t = simple(a.categoria + " " + a.nombre);
  return /protector|cristal|vidrio|mica|templado|ceramic/.test(t) ? "Protector" : /cover|funda|forro|case|carcasa/.test(t) ? "Cover" : "Otro";
}

// Grupos de la lista sugerida que todavia no estan en la app. El id es fijo: dos equipos pueden cargarla sin duplicar nada.
function compatPorCargar() {
  const nuevos = [];
  for (const [tipo, grupos] of Object.entries(COMPAT_SUGERIDA)) for (const [texto, fuentes, nota] of grupos) {
    const modelos = separarComas(texto);
    const id = "sug-" + claveModelo(tipo + " " + modelos[0] + " " + modelos[1]).replace(/\+/g, "mas").replace(/ /g, "-");
    if (buscar("compat", id) || db.compat.some((c) => c.tipo === tipo && modelos.every((m) => c.modelos.some((x) => claveModelo(x) === claveModelo(m))))) continue;
    nuevos.push({ id, tipo, modelos, nota: nota || "", verificado: false, fuentes });
  }
  return nuevos;
}
// Lo probaron y no sirve: se quita un modelo o se descarta el grupo entero (se guarda como descartado para que no vuelva a salir)
async function noSirve(c) {
  let quitar = "";
  if (c.modelos.length > 2) {
    const cual = lista("cual", [["", "Ninguno: descartar todo el grupo"], ...c.modelos.map((m) => [m, "Solo quitar " + m])], c.modelos[0]);
    quitar = await preguntar("No sirve", campo("Cual modelo no comparte con los demas?", cual), [["Guardar", "", () => cual.value], ["Cancelar", "secundario", null]]);
    if (quitar === null) return;
  }
  const actual = buscar("compat", c.id);
  if (!actual) return;
  await guardar({ compat: [quitar ? { ...actual, modelos: actual.modelos.filter((m) => m !== quitar) } : { ...actual, descartado: true, verificado: false }] });
  mostrarAviso(quitar ? quitar + " se quito de este grupo" : "Descartado. Lo encuentras en la pestaña No sirve");
}

// Quita un grupo. Uno de la lista sugerida queda escondido con una marca: si se borrara, volveria al cargar la lista otra vez.
const sinGrupo = (c) => (c.id.startsWith("sug-") ? { cambios: { compat: [{ ...c, borrado: true, descartado: true, verificado: false }] }, borrar: {} } : { cambios: {}, borrar: { compat: [c.id] } });
async function eliminarCompat(c) {
  const actual = buscar("compat", c.id);
  if (!actual || !(await confirmar("Eliminar este grupo de " + actual.tipo.toLowerCase() + "?\n" + actual.modelos.join(", ") + (actual.id.startsWith("sug-") ? "\nNo vuelve a salir aunque cargues la lista sugerida." : ""), "Eliminar", true))) return false;
  const { cambios, borrar } = sinGrupo(actual);
  await guardar(cambios, borrar);
  refrescar();
  mostrarAviso("Grupo eliminado");
  return true;
}

// ----- Grupos repetidos: del mismo tipo y con algun modelo en comun -----
function gruposRepetidos(seccion) {
  const r = [];
  for (const tipo of new Set(db.compat.map((c) => c.tipo))) {
    if (seccionCompat(tipo) !== seccion) continue;
    let juntos = [];
    for (const c of db.compat) {
      if (c.tipo !== tipo || c.descartado) continue;
      const nuevo = { claves: new Set(c.modelos.map(claveModelo)), grupos: [c] };
      const tocan = juntos.filter((j) => [...nuevo.claves].some((k) => j.claves.has(k)));
      for (const j of tocan) { j.claves.forEach((k) => nuevo.claves.add(k)); nuevo.grupos.push(...j.grupos); }
      juntos = [...juntos.filter((j) => !tocan.includes(j)), nuevo];
    }
    r.push(...juntos.filter((j) => j.grupos.length > 1).map((j) => j.grupos.sort((a, b) => b.modelos.length - a.modelos.length)));
  }
  return r;
}
const juntarModelos = (grupos) => { const m = new Map(); for (const c of grupos) for (const x of c.modelos) if (!m.has(claveModelo(x))) m.set(claveModelo(x), x); return [...m.values()]; };
async function unirGrupos(grupos) {
  const [base, ...resto] = [...grupos].sort((a, b) => b.modelos.length - a.modelos.length);
  const todos = grupos.every((c) => c.verificado), articulos = [...new Set(grupos.flatMap((c) => c.articulos || []))], fuentes = grupos.map((c) => c.fuentes).filter(Boolean);
  const unido = { ...base, modelos: juntarModelos([base, ...resto]), verificado: todos, nota: [...new Set(grupos.map((c) => c.nota).filter(Boolean))].join(" "), ...(articulos.length && { articulos }), ...(fuentes.length && { fuentes: Math.min(...fuentes) }) };
  const quitar = resto.map(sinGrupo);
  const borrar = quitar.flatMap((q) => q.borrar.compat || []);
  await guardar({ compat: [unido, ...quitar.flatMap((q) => q.cambios.compat || [])] }, borrar.length ? { compat: borrar } : {});
}
function verRepetidosCompat(seccion) {
  const caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja, gruposRepetidos(seccion), (grupos) => {
    const casillas = grupos.map((c) => marca("g", c.modelos.join(", ") + (c.verificado ? " (verificado)" : ""), true));
    const quedaria = h("small"), elegidos = () => grupos.filter((_, n) => casillas[n].querySelector("input").checked);
    const unir = boton("Unir los marcados", "", async () => {
      const g = elegidos();
      if (!(await confirmar("Queda un solo grupo de " + grupos[0].tipo.toLowerCase() + ": " + juntarModelos(g).join(", ") + ".\nLa app dira que el mismo sirve para todos." + (g.some((c) => c.verificado) && !g.every((c) => c.verificado) ? "\nQueda como Sin verificar, porque no todos se habian probado." : ""), "Unir"))) return;
      await unirGrupos(g.map((c) => buscar("compat", c.id)).filter(Boolean));
      refrescar(); pintar();
      mostrarAviso("Grupos unidos");
    });
    const ver = () => { const g = elegidos(); unir.disabled = g.length < 2; quedaria.textContent = g.length < 2 ? "Marca al menos dos." : "Quedaria: " + juntarModelos(g).join(", "); };
    casillas.forEach((c) => c.addEventListener("change", ver));
    ver();
    return h("article", { clase: "ficha" }, h("strong", null, grupos[0].tipo), casillas, quedaria, h("div", { clase: "acciones" }, unir));
  }, "No hay grupos repetidos.", 10);
  ventana({ titulo: "Grupos repetidos", ancho: "media", cuerpo: [h("p", { clase: "nota" }, "Estos grupos tienen algun modelo en comun. Quita la marca del que sepas que no es igual: que dos compartan un modelo no siempre significa que todos se sirvan entre si."), caja] });
  pintar();
}

// ----- Las piezas del inventario ya dicen para que modelos sirven: con eso se arma su grupo solo, sin guardar nada -----
function gruposDePiezas() {
  const m = new Map();
  for (const a of db.articulos) {
    const modelos = a.inventario === "piezas" ? separarComas(a.modelos) : [];
    if (modelos.length < 2) continue;
    const tipo = tipoArticulo(a), claves = modelos.map(claveModelo);
    if (db.compat.some((c) => !c.descartado && esTipo(tipo, c.tipo) && c.articulos?.includes(a.id) && claves.every((k) => c.modelos.some((x) => claveModelo(x) === k)))) continue; // ya esta en un grupo escrito a mano
    const k = tipo + "|" + [...claves].sort().join("|");
    if (m.has(k)) m.get(k).articulos.push(a.id); else m.set(k, { id: "pieza-" + a.id, tipo, modelos, nota: "", articulos: [a.id], deInventario: true });
  }
  return [...m.values()];
}

const filtroCompat = { texto: "", seccion: "accesorios", tipo: "todos" };
// Articulos de una seccion que sirven para el modelo buscado: [articulo, motivo, si ya esta comprobado]
function articulosPara(clave, corta, seccion, tipoElegido) {
  const r = [];
  const grupos = db.compat.filter((c) => !c.descartado && seccionCompat(c.tipo) === seccion && c.modelos.some((m) => esModelo(m, clave) || esModelo(m, corta)));
  for (const a of db.articulos) {
    const tipo = tipoArticulo(a);
    if (!tipo || seccionCompat(tipo) !== seccion || !esTipo(tipo, tipoElegido)) continue;
    if (sirvePara(a, clave)) { r.push([a, "Hecha para este modelo", true]); continue; }
    const enlaces = grupos.filter((c) => c.articulos?.includes(a.id));
    const enlace = enlaces.find((c) => c.verificado) || enlaces[0];
    if (enlace) { r.push([a, enlace.verificado ? "Compatible, ya probada" : "Podria servir, la agregaste a este grupo (sin verificar)", !!enlace.verificado]); continue; }
    // Un flex u otra pieza suelta puede ser cualquier cosa: solo cuenta si la agregaron al grupo
    if (tipo === "Flex" || tipo === "Otra pieza") continue;
    const otro = (c) => c.modelos.find((m) => !esModelo(m, clave) && !esModelo(m, corta) && sirvePara(a, m));
    const sirven = grupos.filter((c) => (c.tipo === tipo || (c.tipo === "Pieza" && (tipo === "Pantalla" || tipo === "Bateria"))) && otro(c));
    const g = sirven.find((c) => c.verificado) || sirven[0];
    if (g) r.push([a, (g.verificado ? "Sirve por ser compatible con " : "Podria servir, es de ") + otro(g) + (g.verificado ? "" : " (sin verificar)"), !!g.verificado]);
  }
  return r.sort((x, y) => (y[0].cantidad > 0) - (x[0].cantidad > 0) || porNombre(x[0], y[0]));
}
const renglonCompat = (a, detalle) => h("div", { clase: "renglon" }, foto(a, "mini"),
  h("span", null, nombreCompleto(a), h("small", null, detalle + (a.ubicacion ? ". Esta en " + a.ubicacion : ""))), h("strong", null, moneda(a.precio)),
  a.cantidad <= 0 ? pastilla("Agotado", "rojo") : puede("caja") ? boton("Agregar (" + a.cantidad + ")", "secundario", () => agregarAlCarrito(a)) : pastilla("Quedan " + a.cantidad, "verde"));

VISTAS.compat = {
  titulo: "Compatibilidad", ico: "compat",
  dibujar(cont) {
    const f = filtroCompat;
    const texto = h("input", { type: "search", value: f.texto, list: "modelos-compat", placeholder: "Escribe el modelo: iPhone 11, A54, Redmi 12", "aria-label": "Modelo del telefono" });
    const modelos = h("datalist", { id: "modelos-compat" });
    const caja = h("div", { clase: "apilado" });
    const clases = h("div");
    let clasesPuestas = "";
    const pintarClases = () => {
      const tipos = tiposDe(f.seccion).filter((t) => t !== "Otro");
      if (!["todos", "descartado", ...tipos].includes(f.tipo)) f.tipo = "todos"; // se borro el ultimo grupo de un tipo propio
      if (clasesPuestas === (clasesPuestas = [f.seccion, f.tipo, ...tipos].join("|"))) return;
      clases.replaceChildren(pestanas([["todos", "Todo"], ...tipos.map((t) => [t, t]), ["descartado", "No sirve"]], f.tipo, (v) => { f.tipo = v; pintar(); }));
    };
    // Paginas, como en Inventario: al cambiar un filtro se vuelve a la primera; al guardar algo se queda en la misma
    const paginas = { tienes: { pagina: 0 }, grupos: { pagina: 0 }, piezas: { pagina: 0 } };
    let vistos = "";
    const pintar = () => {
      pintarClases();
      const filtros = JSON.stringify(f);
      if (filtros !== vistos) { vistos = filtros; for (const p of Object.values(paginas)) p.pagina = 0; }
      const enPiezas = f.seccion === "piezas";
      modelos.replaceChildren(...[...new Set([...db.compat.flatMap((c) => c.modelos), ...db.articulos.flatMap((a) => separarComas(a.modelos))])].sort((a, b) => a.localeCompare(b, "es", { numeric: true })).map((m) => h("option", { value: m })));
      const clave = claveModelo(f.texto);
      const descartados = f.tipo === "descartado";
      const deTipo = (c) => descartados || esTipo(c.tipo, f.tipo);
      const vivos = [...db.compat, ...(enPiezas ? gruposDePiezas() : [])].filter((c) => !c.borrado && seccionCompat(c.tipo) === f.seccion && !!c.descartado === descartados && deTipo(c));
      const con = (k) => vivos.filter((c) => !k || c.modelos.some((m) => claveModelo(m).includes(k)));
      let grupos = con(clave);
      // "A15 5G" tambien encuentra "Samsung A15", que en covers y protectores aplica a 4G y 5G. Por dentro son distintos: en piezas no
      const corta = enPiezas ? clave : clave.replace(/ [45]g$/, "");
      if (grupos.length === 0 && corta !== clave) grupos = con(corta).filter((c) => c.modelos.some((m) => esModelo(m, corta)));
      // con el modelo exacto, los grupos que solo se parecen van al final
      const exacto = (c) => c.modelos.some((m) => esModelo(m, clave) || esModelo(m, corta));
      const seguro = (c) => !!(c.verificado || c.deInventario);
      grupos.sort((a, b) => exacto(b) - exacto(a) || seguro(b) - seguro(a) || a.modelos[0].localeCompare(b.modelos[0], "es", { numeric: true }) || a.tipo.localeCompare(b.tipo));

      const listaTienes = h("div", { clase: "lista con-paginas" });
      const listaGrupos = h("div", { clase: "rejilla con-paginas" });
      const listaPiezas = h("div", { clase: "lista con-paginas" });
      rellenar(caja, clave && !descartados && [h("h2", null, "En tu inventario"), listaTienes],
        h("h2", null, descartados ? "Probados y no sirven" : enPiezas ? "Piezas compatibles entre modelos" : "Modelos que comparten"), listaGrupos,
        enPiezas && !clave && !descartados && [h("h2", null, "Tus piezas para un solo modelo"), listaPiezas]);
      if (clave && !descartados) listaPorPaginas(listaTienes, articulosPara(clave, corta, f.seccion, f.tipo), ([a, por]) => renglonCompat(a, por),
        "No tienes articulos registrados para ese modelo. Escribe los modelos en cada articulo para que aparezcan aqui.", paginas.tienes);
      if (enPiezas && !clave && !descartados) listaPorPaginas(listaPiezas, db.articulos.filter((a) => a.inventario === "piezas" && separarComas(a.modelos).length === 1 && esTipo(tipoArticulo(a), f.tipo)).sort(porNombre),
        (a) => renglonCompat(a, a.modelos), "Escribe los modelos en Inventario, Piezas, al editar cada una. Las que sirven para varios salen arriba, en su grupo.", paginas.piezas);
      listaPorPaginas(listaGrupos, grupos, (c) => h("article", { clase: "ficha" },
        h("div", { clase: "ficha-cabeza" }, h("strong", null, c.tipo), c.deInventario ? pastilla("Segun tu inventario", "azul") : pastilla(c.descartado ? "No sirve" : c.verificado ? "Verificado" : "Sin verificar", c.descartado ? "rojo" : c.verificado ? "verde" : "ambar")),
        h("p", { clase: "pastillas" }, c.modelos.map((m) => pastilla(m, clave && (esModelo(m, clave) || esModelo(m, corta)) ? "azul" : ""))),
        c.fuentes && !c.verificado && !c.descartado && h("small", null, c.fuentes > 1 ? "Lo dicen dos fuentes o mas." : "Lo dice una sola fuente."), c.nota && h("small", null, c.nota),
        enPiezas && !c.descartado && (c.articulos || []).map((id) => buscar("articulos", id)).filter(Boolean).map((a) => renglonCompat(a, a.categoria)),
        c.deInventario ? c.articulos.length === 1 && puede("editar") && h("div", { clase: "acciones" }, boton("Editar la pieza", "secundario", () => editarArticulo(buscar("articulos", c.articulos[0]))))
        : h("div", { clase: "acciones" }, c.descartado && boton("Volver a sugerir", "secundario", async () => { await guardar({ compat: [{ ...c, descartado: false }] }); pintar(); }),
          !c.verificado && !c.descartado && boton("Lo probe y sirve", "secundario", async () => { await guardar({ compat: [{ ...c, verificado: true }] }); pintar(); }),
          !c.verificado && !c.descartado && boton("No sirve", "secundario peligro", async () => { await noSirve(c); pintar(); }), boton("Editar", "secundario", () => editarCompat(c)), boton("Eliminar", "secundario peligro", () => eliminarCompat(c)))),
      descartados && !clave ? "Aqui quedan los que probaste y no sirvieron." : clave ? "Ningun grupo coincide."
        : enPiezas ? "Todavia no hay grupos de piezas. Agrega uno con los modelos que usan la misma pantalla, bateria u otra pieza."
          : "Todavia no hay grupos. Carga la lista sugerida o crea uno con los modelos que comparten cover o protector.", paginas.grupos);
      const n = enPiezas ? 0 : compatPorCargar().length;
      cargar.hidden = n === 0;
      cargar.textContent = "Cargar lista sugerida (" + n + ")";
      const repetidos = gruposRepetidos(f.seccion).length;
      unir.hidden = repetidos === 0;
      unir.textContent = "Unir repetidos (" + repetidos + ")";
    };
    const unir = boton("", "secundario", () => verRepetidosCompat(f.seccion));
    const cargar = boton("", "secundario", async () => {
      const nuevos = compatPorCargar();
      if (!(await confirmar("Agrega " + plural(nuevos.length, "grupo", "grupos") + " de covers y protectores para iPhone, Samsung, Xiaomi, Motorola, Tecno e Infinix.\nEntran como Sin verificar: pruebalos con el producto en la mano y marca si sirven o no.\nLo que ya tienes no se cambia.", "Cargar"))) return;
      await guardar({ compat: compatPorCargar() });
      mostrarAviso("Lista cargada");
      pintar();
    });
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, pestanas(Object.entries(SECCIONES_COMPAT).map(([id, s]) => [id, s.nombre]), f.seccion, (v) => { f.seccion = v; f.tipo = "todos"; pintar(); }),
      h("div", { clase: "buscar" }, texto, modelos), clases,
      h("div", { clase: "acciones-vista" }, boton("+ Agregar compatibilidad", "", () => editarCompat(null, f.texto)), cargar, unir), caja);
    pintar();
    return pintar;
  },
};

const TIPO_NUEVO = "+";
function editarCompat(c, modelo = "") {
  const seccion = c ? seccionCompat(c.tipo) : filtroCompat.seccion;
  const enPiezas = seccion === "piezas";
  const tipos = [...tiposDe(seccion), ...(c?.tipo === "Pieza" ? ["Pieza"] : [])];
  const inicial = c?.tipo || (tipos.includes(filtroCompat.tipo) ? filtroCompat.tipo : enPiezas ? "Pantalla" : "Protector");
  const modelos = campoModelos(c ? c.modelos.join(", ") : modelo, enPiezas ? "Los telefonos que usan la misma pieza." : "Los telefonos que comparten el mismo cover o protector.");
  const tipo = lista("tipo", [...tipos.map((t) => [t, t]), ...(enPiezas ? [[TIPO_NUEVO, "+ Agregar otro tipo..."]] : [])], inicial);
  const nuevo = entrada("tipoNuevo", "", { maxlength: 40, placeholder: "Camara trasera, Tapa, Flex de volumen", list: "tipos-pieza" });
  const otroTipo = h("div", { clase: "campo" }, campo("Como se llama ese tipo de pieza", nuevo, "Queda en la lista para las proximas."), h("datalist", { id: "tipos-pieza" }, cfg.categorias.piezas.filter((x) => !tipos.some((t) => simple(t) === simple(x)) && !/^otr/.test(simple(x))).map((x) => h("option", { value: x }))));
  const verNuevo = () => { otroTipo.hidden = tipo.value !== TIPO_NUEVO; };
  tipo.addEventListener("change", () => { verNuevo(); if (!otroTipo.hidden) nuevo.focus(); });
  verNuevo();
  let enlazadas = (c?.articulos || []).filter((id) => buscar("articulos", id));
  const caja = h("div", { clase: "lista" });
  const tocado = () => caja.dispatchEvent(new Event("input", { bubbles: true }));
  const pintar = () => caja.replaceChildren(...enlazadas.map((id) => {
    const a = buscar("articulos", id);
    return h("div", { clase: "renglon" }, foto(a, "mini"), h("span", null, nombreCompleto(a), h("small", null, "Quedan " + a.cantidad)),
      boton("Quitar", "secundario", () => { enlazadas = enlazadas.filter((x) => x !== id); pintar(); tocado(); }));
  }));
  pintar();
  const f = formulario({
    titulo: c ? "Editar compatibilidad" : enPiezas ? "Agregar piezas compatibles" : "Agregar compatibilidad",
    campos: [campo(enPiezas ? "Que pieza" : "Que comparten", tipo), otroTipo, modelos.nodo,
      enPiezas && h("div", { clase: "campo" }, h("span", null, "Piezas de tu inventario"), caja, boton("+ Agregar pieza compatible", "secundario", async () => {
        const a = await elegirArticulo({ titulo: "Que pieza sirve", inventario: "piezas", filtro: (x) => x.inventario === "piezas" && !enlazadas.includes(x.id) });
        if (!a) return;
        enlazadas.push(a.id);
        if (modelos.vacio()) modelos.poner(separarComas(a.modelos));
        pintar(); tocado();
      }), h("small", null, "Opcional. Al buscar cualquiera de esos modelos, saldran estas piezas.")),
      campo("Nota", entrada("nota", c?.nota, { placeholder: enPiezas ? "Hay que cambiarle el marco" : "El hueco de la camara queda un poco grande" })), marca("verificado", "Ya lo probe y sirve", c ? c.verificado : true)],
    extra: c && boton("Eliminar", "secundario peligro", async () => { if (await eliminarCompat(c)) f.cerrar(); }),
    async alGuardar({ tipoNuevo, ...d }) {
      if (d.tipo === TIPO_NUEVO) {
        const texto = tipoNuevo.replace(/\s+/g, " ").trim();
        if (!texto) { await avisar("Escribe como se llama ese tipo de pieza."); return false; }
        if (SECCIONES_COMPAT.accesorios.tipos.some((t) => simple(t) === simple(texto)) || simple(texto) === "todos") { await avisar(texto + " va en la seccion Accesorios."); return false; }
        d.tipo = tipos.find((t) => simple(t) === simple(texto)) || texto[0].toUpperCase() + texto.slice(1);
      }
      const lista = separarComas(d.modelos);
      if (lista.length < 2 && !(lista.length === 1 && enlazadas.length)) { await avisar(enPiezas ? "Agrega al menos dos modelos, o un modelo y una pieza de tu inventario." : "Agrega al menos dos modelos."); return false; }
      await guardar({ compat: [{ ...(c || { id: nuevoId() }), ...d, modelos: lista, ...(enPiezas && { articulos: enlazadas }), ...(c?.descartado && d.verificado && { descartado: false }) }] });
      refrescar();
    },
  });
}

// ===== NOTAS =====
// Deja pasar solo formato basico: una nota nunca puede traer codigo, ni siquiera desde un respaldo ajeno
function limpiarHTML(html) {
  const permitidas = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "P", "DIV", "BR", "UL", "OL", "LI", "H2", "H3", "BLOCKQUOTE"]);
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  const copiar = (origen, destino) => {
    for (const n of origen.childNodes) {
      if (n.nodeType === 3) destino.append(n.textContent);
      else if (n.nodeType === 1 && !["SCRIPT", "STYLE", "TEMPLATE"].includes(n.tagName)) {
        const e = permitidas.has(n.tagName) ? document.createElement(n.tagName) : null; // sin atributos
        if (e) destino.append(e);
        copiar(n, e || destino);
      }
    }
  };
  const limpio = document.createDocumentFragment();
  copiar(doc.body, limpio);
  return limpio;
}

VISTAS.notas = {
  titulo: "Notas", ico: "notas",
  dibujar(cont, id) {
    if (id) return dibujarNota(cont, id);
    const texto = h("input", { type: "search", placeholder: "Buscar en las notas", "aria-label": "Buscar nota" });
    const caja = h("div", { clase: "rejilla" });
    const enTexto = (n) => { const d = h("div"); d.append(limpiarHTML(n.html)); return [...d.children].map((e) => e.textContent).join(" ") || d.textContent; };
    const pintar = () => listaPorPartes(caja, db.notas.map((n) => [n, enTexto(n)]).filter(([n, t]) => coincide(texto.value, n.titulo, t)).sort(([a], [b]) => !!b.fijada - !!a.fijada || Date.parse(b.editada) - Date.parse(a.editada)),
      ([n, t]) => h("a", { clase: "ficha nota-ficha", href: "#/notas/" + n.id }, h("div", { clase: "ficha-cabeza" }, h("strong", null, n.titulo || "Sin titulo"), n.fijada && pastilla("Fijada", "azul")), h("p", null, t.slice(0, 160)), h("small", null, formatoFecha(n.editada))),
      "Todavia no hay notas.");
    texto.addEventListener("input", esperar(() => { palabraNota = texto.value.trim(); pintar(); }));
    palabraNota = "";
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Nueva nota", "", async () => {
      palabraNota = "";
      const n = { id: nuevoId(), titulo: "", html: "", editada: ahoraISO() };
      await guardar({ notas: [n] });
      location.hash = "#/notas/" + n.id;
    })), h("div", { clase: "buscar" }, texto), caja);
    pintar();
    return pintar;
  },
};

// Donde aparece una palabra dentro de la nota, sin fijarse en mayusculas ni acentos.
// Devuelve rangos y no toca el texto, asi el resaltado nunca se guarda en la nota.
function encontrarEn(hoja, palabra) {
  const buscada = simple(palabra).trim();
  if (!buscada) return [];
  let letras = "", bloque = null;
  const lugar = []; // de cada letra: [nodo, posicion]
  const recorrido = document.createTreeWalker(hoja, NodeFilter.SHOW_TEXT);
  for (let n; (n = recorrido.nextNode());) {
    const suyo = n.parentElement.closest("p, div, li, h2, h3, blockquote");
    if (suyo !== bloque) { letras += "\n"; lugar.push(null); bloque = suyo; } // no une palabras de dos parrafos
    for (let i = 0; i < n.data.length; i++) for (const l of simple(n.data[i]).replace(/\s/g, " ")) { letras += l; lugar.push([n, i]); }
  }
  const rangos = [];
  for (let i = letras.indexOf(buscada); i >= 0; i = letras.indexOf(buscada, i + buscada.length)) {
    const [a, b] = [lugar[i], lugar[i + buscada.length - 1]];
    const r = document.createRange();
    r.setStart(a[0], a[1]);
    r.setEnd(b[0], b[1] + 1);
    rangos.push(r);
  }
  return rangos;
}

// Deshacer y rehacer propios: los del navegador mezclan lo escrito en la nota con lo escrito en el buscador
function historialNota(hoja, alCambiar) {
  const cursor = () => {
    const s = getSelection();
    if (!s.rangeCount || !hoja.contains(s.focusNode)) return hoja.textContent.length;
    const r = document.createRange();
    r.selectNodeContents(hoja);
    r.setEnd(s.focusNode, s.focusOffset);
    return r.toString().length;
  };
  const ahora = () => ({ html: hoja.innerHTML, cursor: cursor() });
  const atras = [], adelante = [];
  let actual = ahora(), ultima = 0, tipo = "";
  const botones = {};
  const revisar = () => { botones.atras.disabled = atras.length === 0; botones.adelante.disabled = adelante.length === 0; };
  const ir = (desde, hacia) => {
    if (desde.length === 0) return;
    hacia.push(actual);
    actual = desde.pop();
    hoja.replaceChildren(limpiarHTML(actual.html));
    hoja.focus();
    const recorrido = document.createTreeWalker(hoja, NodeFilter.SHOW_TEXT);
    let falta = actual.cursor, n;
    while ((n = recorrido.nextNode()) && falta > n.data.length) falta -= n.data.length;
    if (n) getSelection().collapse(n, falta); else getSelection().selectAllChildren(hoja), getSelection().collapseToEnd();
    ultima = 0;
    revisar();
    alCambiar();
  };
  const deshacer = () => ir(atras, adelante), rehacer = () => ir(adelante, atras);
  hoja.addEventListener("input", (ev) => {
    // lo que se escribe seguido se deshace junto, palabra por palabra
    const clase = /^insert(Text|CompositionText)$/.test(ev.inputType) ? "escribir" : /^delete/.test(ev.inputType) ? "borrar" : "";
    if (!clase || clase !== tipo || Date.now() - ultima > 900 || /^\s/.test(ev.data || "")) { atras.push(actual); if (atras.length > 200) atras.shift(); }
    tipo = clase; ultima = Date.now();
    actual = ahora();
    adelante.length = 0;
    revisar();
  });
  hoja.addEventListener("beforeinput", (ev) => { if (ev.inputType === "historyUndo") { ev.preventDefault(); deshacer(); } else if (ev.inputType === "historyRedo") { ev.preventDefault(); rehacer(); } });
  hoja.addEventListener("keydown", (ev) => {
    const t = ev.key.toLowerCase();
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || (t !== "z" && t !== "y")) return;
    ev.preventDefault();
    if (t === "y" || ev.shiftKey) rehacer(); else deshacer();
  });
  const uno = (texto, nombre, fn) => h("button", { type: "button", clase: "secundario", title: nombre, "aria-label": nombre, onmousedown: (ev) => ev.preventDefault(), onclick: fn }, texto);
  botones.atras = uno("\u21b6 Deshacer", "Deshacer", deshacer);
  botones.adelante = uno("\u21b7 Rehacer", "Rehacer", rehacer);
  revisar();
  return [botones.atras, botones.adelante];
}

let palabraNota = ""; // lo que se busco en la lista: al abrir la nota se muestra donde esta
function dibujarNota(cont, id) {
  const n = buscar("notas", id);
  if (!n) { agregar(cont, h("p", { clase: "vacio" }, "Esta nota no existe."), h("a", { href: "#/notas" }, "Volver a notas")); return () => {}; }
  const estado = h("small", null, "Se guarda sola");
  const titulo = h("input", { type: "text", clase: "nota-titulo", value: n.titulo, placeholder: "Titulo", maxlength: 120, "aria-label": "Titulo de la nota" });
  const hoja = h("div", { clase: "nota-hoja", contenteditable: "true", role: "textbox", "aria-multiline": "true", "aria-label": "Texto de la nota" });
  hoja.append(limpiarHTML(n.html));
  const limpio = () => { const d = h("div"); d.append(limpiarHTML(hoja.innerHTML)); return d.innerHTML; };
  let pendiente = false;
  const salvar = async () => {
    const actual = buscar("notas", id);
    if (!pendiente || !actual) return;
    pendiente = false;
    try { await guardar({ notas: [{ ...actual, titulo: titulo.value.trim(), html: limpio(), editada: ahoraISO() }] }); estado.textContent = "Guardada"; }
    catch { pendiente = true; estado.textContent = "No se pudo guardar"; }
  };
  const salvarPronto = esperar(salvar, 600);
  const escribir = () => { pendiente = true; estado.textContent = "Guardando..."; salvarPronto(); };
  titulo.addEventListener("input", escribir);
  hoja.addEventListener("input", escribir);
  const historia = historialNota(hoja, () => { escribir(); marcar(); });

  // ----- Buscar una palabra dentro de la nota -----
  const palabra = h("input", { type: "search", value: palabraNota, placeholder: "Buscar palabra en esta nota", "aria-label": "Buscar palabra en esta nota", autocomplete: "off" });
  const cuenta = h("small", { role: "status" });
  let rangos = [], cual = 0;
  const pintarMarcas = () => {
    if (window.CSS?.highlights) {
      CSS.highlights.set("nota-todas", new Highlight(...rangos));
      CSS.highlights.set("nota-actual", rangos[cual] ? new Highlight(rangos[cual]) : new Highlight());
    }
    cuenta.textContent = !palabra.value.trim() ? "" : rangos.length === 0 ? "No aparece" : (cual + 1) + " de " + rangos.length;
    anterior.disabled = siguienteP.disabled = rangos.length < 2;
  };
  const marcar = () => { rangos = encontrarEn(hoja, palabra.value); cual = Math.min(cual, Math.max(0, rangos.length - 1)); pintarMarcas(); };
  const mostrar = () => {
    const r = rangos[cual];
    if (!r) return;
    if (!window.CSS?.highlights) { getSelection().removeAllRanges(); getSelection().addRange(r); } // navegador viejo: se selecciona
    const c = r.getBoundingClientRect();
    window.scrollBy({ top: c.top - window.innerHeight / 2 });
  };
  const mover = (d) => { if (rangos.length === 0) return; cual = (cual + d + rangos.length) % rangos.length; pintarMarcas(); mostrar(); };
  const anterior = h("button", { type: "button", clase: "secundario", title: "Anterior", "aria-label": "Anterior", onclick: () => mover(-1) }, "\u2191");
  const siguienteP = h("button", { type: "button", clase: "secundario", title: "Siguiente", "aria-label": "Siguiente", onclick: () => mover(1) }, "\u2193");
  palabra.addEventListener("input", esperar(() => { cual = 0; marcar(); mostrar(); }));
  palabra.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); mover(ev.shiftKey ? -1 : 1); } });
  hoja.addEventListener("input", () => { if (palabra.value.trim()) marcar(); });

  hoja.addEventListener("paste", (ev) => { ev.preventDefault(); document.execCommand("insertText", false, ev.clipboardData.getData("text/plain")); });
  const formato = (texto, nombre, orden, valor) => h("button", { type: "button", clase: "secundario", title: nombre, "aria-label": nombre, onmousedown: (ev) => ev.preventDefault(), onclick: () => { hoja.focus(); document.execCommand(orden, false, valor); } }, texto);
  agregar(cont, h("a", { clase: "volver", href: "#/notas" }, "\u2190 Notas"),
    h("div", { clase: "nota-editor" }, titulo,
      h("div", { clase: "nota-barra", role: "toolbar", "aria-label": "Formato" }, h("div", { clase: "nota-buscar" }, palabra, cuenta, anterior, siguienteP), historia, formato("N", "Negrita", "bold"), formato("C", "Cursiva", "italic"), formato("S", "Subrayado", "underline"),
        formato("Titulo", "Titulo", "formatBlock", "H3"), formato("Texto", "Texto normal", "formatBlock", "P"), formato("\u2022 Lista", "Lista", "insertUnorderedList"), formato("1. Lista", "Lista numerada", "insertOrderedList"), estado), hoja),
    h("div", { clase: "acciones-vista" },
      boton(n.fijada ? "Quitar de fijadas" : "Fijar arriba", "secundario", async (ev) => { const b = ev.currentTarget; const a = buscar("notas", id); await guardar({ notas: [{ ...a, fijada: !a.fijada }] }); b.textContent = a.fijada ? "Fijar arriba" : "Quitar de fijadas"; }),
      boton("Imprimir", "secundario", () => imprimir(h("div", { clase: "hoja" }, h("h2", null, titulo.value), h("div", null, limpiarHTML(hoja.innerHTML)))), "imprimir"),
      boton("Descargar para Word", "secundario", () => { const t = h("h1", null, titulo.value || "Nota"); descargarArchivo("\uFEFF<html><head><meta charset='utf-8'></head><body>" + t.outerHTML + limpio() + "</body></html>", (titulo.value || "nota").replace(/[^\p{L}\p{N} _-]/gu, "") + ".doc", "application/msword"); }),
      boton("Eliminar nota", "secundario peligro", async () => { if (await confirmar("Eliminar esta nota?\nNo se puede deshacer.", "Eliminar", true)) { pendiente = false; await guardar({}, { notas: [id] }); location.hash = "#/notas"; } })));
  // al salir de la nota se guarda lo que falte; no se redibuja sola para no mover el cursor
  marcar();
  if (rangos.length) setTimeout(mostrar);
  const fn = () => {};
  fn.alSalir = () => { if (window.CSS?.highlights) { CSS.highlights.delete("nota-todas"); CSS.highlights.delete("nota-actual"); } return salvar(); };
  return fn;
}
