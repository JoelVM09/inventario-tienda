// ===== 9. COMPATIBILIDAD (covers, protectores y piezas) y NOTAS =====

const TIPOS_COMPAT = ["Cover", "Protector", "Pieza", "Otro"];
// "Samsung Galaxy A15" y "Samsung A15" son lo mismo, igual que "Motorola G24" y "Moto G24" o "Xiaomi Redmi 13C" y "Redmi 13C"
const claveModelo = (t) => simple(t).replace(/[^a-z0-9+]+/g, " ").trim()
  .replace(/\b(samsung )?galaxy /g, "samsung ").replace(/\bmotorola( moto)?\b/g, "moto").replace(/\bxiaomi (?=redmi|poco)/g, "");
// "A15" basta para encontrar "Samsung A15" (pero no "Samsung A15 Pro")
const esModelo = (modelo, clave) => {
  const m = claveModelo(modelo);
  return m === clave || (/[a-z]/.test(clave) && /\d/.test(clave) && m.endsWith(" " + clave));
};
// El articulo sirve para ese modelo? Usa el campo "Modelos compatibles"; si esta vacio, mira el nombre.
// Cuida que "iPhone 11" no encuentre "iPhone 11 Pro Max".
function sirvePara(a, modelo) {
  const m = claveModelo(modelo);
  if (!m) return false;
  if (a.modelos) return separarComas(a.modelos).some((x) => esModelo(x, m));
  const seguro = m.replace(/[+]/g, "\\+");
  return new RegExp("(^| )" + seguro + "(?! (pro|max|plus|mini|ultra|lite|fe|note|se|air|prime|neo|edge|power|hd|turbo)( |$))( |$)").test(claveModelo(a.nombre + " " + a.variante));
}
function tipoArticulo(a) {
  if (a.inventario === "piezas") return "Pieza";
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

const filtroCompat = { texto: "", tipo: "todos" };
VISTAS.compat = {
  titulo: "Compatibilidad", ico: "compat",
  dibujar(cont) {
    const f = filtroCompat;
    const texto = h("input", { type: "search", value: f.texto, list: "modelos-compat", placeholder: "Escribe el modelo: iPhone 11, A54, Redmi 12", "aria-label": "Modelo del telefono" });
    const modelos = h("datalist", { id: "modelos-compat" });
    const caja = h("div");
    const pintar = () => {
      modelos.replaceChildren(...[...new Set([...db.compat.flatMap((c) => c.modelos), ...db.articulos.flatMap((a) => separarComas(a.modelos))])].sort((a, b) => a.localeCompare(b, "es", { numeric: true })).map((m) => h("option", { value: m })));
      const clave = claveModelo(f.texto);
      const descartados = f.tipo === "descartado";
      const vivos = db.compat.filter((c) => !!c.descartado === descartados && (descartados || f.tipo === "todos" || c.tipo === f.tipo));
      const con = (k) => vivos.filter((c) => !k || c.modelos.some((m) => claveModelo(m).includes(k)));
      let grupos = con(clave);
      // "A15 5G" tambien encuentra "Samsung A15", que aplica a 4G y 5G
      const corta = clave.replace(/ [45]g$/, "");
      if (grupos.length === 0 && corta !== clave) grupos = con(corta).filter((c) => c.modelos.some((m) => esModelo(m, corta)));
      // con el modelo exacto, los grupos que solo se parecen van al final
      const exacto = (c) => c.modelos.some((m) => esModelo(m, clave) || esModelo(m, corta));
      grupos.sort((a, b) => exacto(b) - exacto(a) || !!b.verificado - !!a.verificado || a.modelos[0].localeCompare(b.modelos[0], "es", { numeric: true }) || a.tipo.localeCompare(b.tipo));

      const tienes = [];
      if (clave && !descartados) for (const a of db.articulos) {
        const tipo = tipoArticulo(a);
        if (f.tipo !== "todos" && tipo !== f.tipo) continue;
        if (sirvePara(a, clave)) { tienes.push([a, "Hecho para este modelo"]); continue; }
        const otro = (c) => c.modelos.find((m) => !esModelo(m, clave) && sirvePara(a, m));
        const sirven = db.compat.filter((c) => !c.descartado && c.tipo === tipo && c.modelos.some((m) => esModelo(m, clave)) && otro(c));
        const g = sirven.find((c) => c.verificado) || sirven[0];
        if (g) tienes.push([a, (g.verificado ? "Sirve por ser compatible con " : "Podria servir, es de ") + otro(g) + (g.verificado ? "" : " (sin verificar)")]);
      }
      tienes.sort((x, y) => (y[0].cantidad > 0) - (x[0].cantidad > 0) || porNombre(x[0], y[0]));
      const listaTienes = h("div", { clase: "lista" });
      const listaGrupos = h("div", { clase: "rejilla" });
      caja.replaceChildren(...(clave && !descartados ? [h("h2", null, "En tu inventario"), listaTienes] : []), h("h2", null, descartados ? "Probados y no sirven" : "Modelos que comparten"), listaGrupos);
      listaPorPartes(listaTienes, tienes, ([a, por]) => h("div", { clase: "renglon" }, foto(a, "mini"),
        h("span", null, nombreCompleto(a), h("small", null, por + (a.ubicacion ? ". Esta en " + a.ubicacion : ""))), h("strong", null, moneda(a.precio)),
        a.cantidad === 0 ? pastilla("Agotado", "rojo") : puede("caja") ? boton("Agregar (" + a.cantidad + ")", "secundario", () => agregarAlCarrito(a)) : pastilla("Quedan " + a.cantidad, "verde")),
      "No tienes articulos registrados para ese modelo. Escribe los modelos en cada articulo para que aparezcan aqui.");
      listaPorPartes(listaGrupos, grupos, (c) => h("article", { clase: "ficha" },
        h("div", { clase: "ficha-cabeza" }, h("strong", null, c.tipo), pastilla(c.descartado ? "No sirve" : c.verificado ? "Verificado" : "Sin verificar", c.descartado ? "rojo" : c.verificado ? "verde" : "ambar")),
        h("p", { clase: "pastillas" }, c.modelos.map((m) => pastilla(m, clave && (esModelo(m, clave) || esModelo(m, corta)) ? "azul" : ""))),
        c.fuentes && !c.verificado && !c.descartado && h("small", null, c.fuentes > 1 ? "Lo dicen dos fuentes o mas." : "Lo dice una sola fuente."), c.nota && h("small", null, c.nota),
        h("div", { clase: "acciones" }, c.descartado && boton("Volver a sugerir", "secundario", async () => { await guardar({ compat: [{ ...c, descartado: false }] }); pintar(); }),
          !c.verificado && !c.descartado && boton("Lo probe y sirve", "secundario", async () => { await guardar({ compat: [{ ...c, verificado: true }] }); pintar(); }),
          !c.verificado && !c.descartado && boton("No sirve", "secundario peligro", async () => { await noSirve(c); pintar(); }), boton("Editar", "secundario", () => editarCompat(c)))),
      descartados && !clave ? "Aqui quedan los que probaste y no sirvieron." : db.compat.length === 0 ? "Todavia no hay grupos. Carga la lista sugerida o crea uno con los modelos que comparten cover o protector." : "Ningun grupo coincide.");
      const n = compatPorCargar().length;
      cargar.hidden = n === 0;
      cargar.textContent = "Cargar lista sugerida (" + n + ")";
    };
    const cargar = boton("", "secundario", async () => {
      const nuevos = compatPorCargar();
      if (!(await confirmar("Agrega " + plural(nuevos.length, "grupo", "grupos") + " de covers y protectores para iPhone, Samsung, Xiaomi, Motorola, Tecno e Infinix.\nEntran como Sin verificar: pruebalos con el producto en la mano y marca si sirven o no.\nLo que ya tienes no se cambia.", "Cargar"))) return;
      await guardar({ compat: compatPorCargar() });
      mostrarAviso("Lista cargada");
      pintar();
    });
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "buscar" }, texto, modelos), pestanas([["todos", "Todo"], ...TIPOS_COMPAT.slice(0, 3).map((t) => [t, t]), ["descartado", "No sirve"]], f.tipo, (v) => { f.tipo = v; pintar(); }),
      h("div", { clase: "acciones-vista" }, boton("+ Agregar compatibilidad", "", () => editarCompat(null, f.texto)),
        cargar), caja);
    pintar();
    return pintar;
  },
};

function editarCompat(c, modelo = "") {
  const f = formulario({
    titulo: c ? "Editar compatibilidad" : "Agregar compatibilidad",
    campos: [campo("Que comparten", lista("tipo", TIPOS_COMPAT, c?.tipo || "Protector")), campo("Modelos", area("modelos", c ? c.modelos.join(", ") : modelo, { required: true, placeholder: "Samsung A15, Samsung A25" }), "Separados por coma."),
      campo("Nota", entrada("nota", c?.nota, { placeholder: "El hueco de la camara queda un poco grande" })), marca("verificado", "Ya lo probe y sirve", c ? c.verificado : true)],
    // una sugerencia no se elimina, se descarta: si no, volveria a salir al cargar la lista
    extra: c && !c.id.startsWith("sug-") && boton("Eliminar", "secundario peligro", async () => { if (await confirmar("Eliminar este grupo?", "Eliminar", true)) { await guardar({}, { compat: [c.id] }); refrescar(); f.cerrar(); } }),
    async alGuardar(d) {
      const modelos = separarComas(d.modelos);
      if (modelos.length < 2) { await avisar("Escribe al menos dos modelos, separados por coma."); return false; }
      await guardar({ compat: [{ ...(c || { id: nuevoId() }), ...d, modelos, ...(c?.descartado && d.verificado && { descartado: false }) }] });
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
    texto.addEventListener("input", esperar(pintar));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Nueva nota", "", async () => {
      const n = { id: nuevoId(), titulo: "", html: "", editada: ahoraISO() };
      await guardar({ notas: [n] });
      location.hash = "#/notas/" + n.id;
    })), h("div", { clase: "buscar" }, texto), caja);
    pintar();
    return pintar;
  },
};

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
  hoja.addEventListener("paste", (ev) => { ev.preventDefault(); document.execCommand("insertText", false, ev.clipboardData.getData("text/plain")); });
  const formato = (texto, nombre, orden, valor) => h("button", { type: "button", clase: "secundario", title: nombre, "aria-label": nombre, onmousedown: (ev) => ev.preventDefault(), onclick: () => { hoja.focus(); document.execCommand(orden, false, valor); } }, texto);
  agregar(cont, h("a", { clase: "volver", href: "#/notas" }, "\u2190 Notas"),
    h("div", { clase: "nota-editor" }, titulo,
      h("div", { clase: "nota-barra", role: "toolbar", "aria-label": "Formato" }, formato("N", "Negrita", "bold"), formato("C", "Cursiva", "italic"), formato("S", "Subrayado", "underline"),
        formato("Titulo", "Titulo", "formatBlock", "H3"), formato("Texto", "Texto normal", "formatBlock", "P"), formato("\u2022 Lista", "Lista", "insertUnorderedList"), formato("1. Lista", "Lista numerada", "insertOrderedList"), estado), hoja),
    h("div", { clase: "acciones-vista" },
      boton(n.fijada ? "Quitar de fijadas" : "Fijar arriba", "secundario", async (ev) => { const b = ev.currentTarget; const a = buscar("notas", id); await guardar({ notas: [{ ...a, fijada: !a.fijada }] }); b.textContent = a.fijada ? "Fijar arriba" : "Quitar de fijadas"; }),
      boton("Imprimir", "secundario", () => imprimir(h("div", { clase: "hoja" }, h("h2", null, titulo.value), h("div", null, limpiarHTML(hoja.innerHTML)))), "imprimir"),
      boton("Descargar para Word", "secundario", () => { const t = h("h1", null, titulo.value || "Nota"); descargarArchivo("\uFEFF<html><head><meta charset='utf-8'></head><body>" + t.outerHTML + limpio() + "</body></html>", (titulo.value || "nota").replace(/[^\p{L}\p{N} _-]/gu, "") + ".doc", "application/msword"); }),
      boton("Eliminar nota", "secundario peligro", async () => { if (await confirmar("Eliminar esta nota?\nNo se puede deshacer.", "Eliminar", true)) { pendiente = false; await guardar({}, { notas: [id] }); location.hash = "#/notas"; } })));
  // al salir de la nota se guarda lo que falte; no se redibuja sola para no mover el cursor
  const fn = () => {};
  fn.alSalir = salvar;
  return fn;
}
