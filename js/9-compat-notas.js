// ===== 9. COMPATIBILIDAD (covers, protectores y piezas) y NOTAS =====

const TIPOS_COMPAT = ["Cover", "Protector", "Pieza", "Otro"];
// Lista inicial con equivalencias conocidas de iPhone. Es un punto de partida: verifica con el producto en la mano.
const COMPAT_INICIAL = [
  ["Protector", ["iPhone 7", "iPhone 8", "iPhone SE 2020", "iPhone SE 2022"]], ["Protector", ["iPhone 7 Plus", "iPhone 8 Plus"]],
  ["Protector", ["iPhone X", "iPhone XS", "iPhone 11 Pro"]], ["Protector", ["iPhone XR", "iPhone 11"]], ["Protector", ["iPhone XS Max", "iPhone 11 Pro Max"]],
  ["Protector", ["iPhone 12", "iPhone 12 Pro"]], ["Protector", ["iPhone 13", "iPhone 13 Pro", "iPhone 14"]], ["Protector", ["iPhone 13 Pro Max", "iPhone 14 Plus"]],
  ["Cover", ["iPhone 7", "iPhone 8", "iPhone SE 2020", "iPhone SE 2022"]], ["Cover", ["iPhone 7 Plus", "iPhone 8 Plus"]], ["Cover", ["iPhone X", "iPhone XS"]], ["Cover", ["iPhone 12", "iPhone 12 Pro"]],
];

const claveModelo = (t) => simple(t).replace(/[^a-z0-9+]+/g, " ").trim();
// El articulo sirve para ese modelo? Usa el campo "Modelos compatibles"; si esta vacio, mira el nombre.
// Cuida que "iPhone 11" no encuentre "iPhone 11 Pro Max".
function sirvePara(a, modelo) {
  const m = claveModelo(modelo);
  if (!m) return false;
  if (a.modelos) return separarComas(a.modelos).some((x) => claveModelo(x) === m);
  const seguro = m.replace(/[+]/g, "\\+");
  return new RegExp("(^| )" + seguro + "(?! (pro|max|plus|mini|ultra|lite|fe|note|se|air|prime|neo|edge)( |$))( |$)").test(claveModelo(a.nombre + " " + a.variante));
}
function tipoArticulo(a) {
  if (a.inventario === "piezas") return "Pieza";
  const t = simple(a.categoria + " " + a.nombre);
  return /protector|cristal|vidrio|mica|templado|ceramic/.test(t) ? "Protector" : /cover|funda|forro|case|carcasa/.test(t) ? "Cover" : "Otro";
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
      const grupos = db.compat.filter((c) => (f.tipo === "todos" || c.tipo === f.tipo) && (!clave || c.modelos.some((m) => claveModelo(m).includes(clave))));
      // con el modelo exacto, los grupos que solo se parecen van al final
      const exacto = (c) => c.modelos.some((m) => claveModelo(m) === clave);
      grupos.sort((a, b) => exacto(b) - exacto(a) || a.modelos[0].localeCompare(b.modelos[0], "es", { numeric: true }) || a.tipo.localeCompare(b.tipo));

      const tienes = [];
      if (clave) for (const a of db.articulos) {
        const tipo = tipoArticulo(a);
        if (f.tipo !== "todos" && tipo !== f.tipo) continue;
        if (sirvePara(a, clave)) { tienes.push([a, "Hecho para este modelo"]); continue; }
        const g = db.compat.find((c) => c.tipo === tipo && exacto(c) && c.modelos.some((m) => claveModelo(m) !== clave && sirvePara(a, m)));
        if (g) tienes.push([a, "Sirve por ser compatible con " + g.modelos.find((m) => claveModelo(m) !== clave && sirvePara(a, m)) + (g.verificado ? "" : " (sin verificar)")]);
      }
      tienes.sort((x, y) => (y[0].cantidad > 0) - (x[0].cantidad > 0) || porNombre(x[0], y[0]));
      const listaTienes = h("div", { clase: "lista" });
      const listaGrupos = h("div", { clase: "rejilla" });
      caja.replaceChildren(...(clave ? [h("h2", null, "En tu inventario"), listaTienes] : []), h("h2", null, "Modelos que comparten"), listaGrupos);
      listaPorPartes(listaTienes, tienes, ([a, por]) => h("div", { clase: "renglon" }, foto(a, "mini"),
        h("span", null, nombreCompleto(a), h("small", null, por + (a.ubicacion ? ". Esta en " + a.ubicacion : ""))), h("strong", null, moneda(a.precio)),
        a.cantidad === 0 ? pastilla("Agotado", "rojo") : puede("caja") ? boton("Agregar (" + a.cantidad + ")", "secundario", () => agregarAlCarrito(a)) : pastilla("Quedan " + a.cantidad, "verde")),
      "No tienes articulos registrados para ese modelo. Escribe los modelos en cada articulo para que aparezcan aqui.");
      listaPorPartes(listaGrupos, grupos, (c) => h("article", { clase: "ficha" },
        h("div", { clase: "ficha-cabeza" }, h("strong", null, c.tipo), pastilla(c.verificado ? "Verificado" : "Sin verificar", c.verificado ? "verde" : "ambar")),
        h("p", { clase: "pastillas" }, c.modelos.map((m) => pastilla(m, clave && claveModelo(m) === clave ? "azul" : ""))), c.nota && h("small", null, c.nota),
        h("div", { clase: "acciones" }, !c.verificado && boton("Lo probe y sirve", "secundario", async () => { await guardar({ compat: [{ ...c, verificado: true }] }); pintar(); }), boton("Editar", "secundario", () => editarCompat(c)))),
      db.compat.length === 0 ? "Todavia no hay grupos. Crea uno con los modelos que comparten cover o protector." : "Ningun grupo coincide.");
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "buscar" }, texto, modelos), pestanas([["todos", "Todo"], ...TIPOS_COMPAT.slice(0, 3).map((t) => [t, t])], f.tipo, (v) => { f.tipo = v; pintar(); }),
      h("div", { clase: "acciones-vista" }, boton("+ Agregar compatibilidad", "", () => editarCompat(null, f.texto)),
        !db.compat.some((c) => c.inicial) && boton("Cargar lista inicial de iPhone", "secundario", async (ev) => {
          const b = ev.currentTarget;
          if (!(await confirmar("Agrega " + COMPAT_INICIAL.length + " grupos conocidos de iPhone, marcados Sin verificar.\nPruebalos con el producto en la mano antes de confiar en ellos.", "Cargar"))) return;
          await guardar({ compat: COMPAT_INICIAL.map(([tipo, modelos2]) => ({ id: nuevoId(), tipo, modelos: modelos2, nota: "", verificado: false, inicial: true })) });
          b.remove(); pintar();
        })), caja);
    pintar();
    return pintar;
  },
};

function editarCompat(c, modelo = "") {
  const f = formulario({
    titulo: c ? "Editar compatibilidad" : "Agregar compatibilidad",
    campos: [campo("Que comparten", lista("tipo", TIPOS_COMPAT, c?.tipo || "Protector")), campo("Modelos", area("modelos", c ? c.modelos.join(", ") : modelo, { required: true, placeholder: "Samsung A15, Samsung A25" }), "Separados por coma."),
      campo("Nota", entrada("nota", c?.nota, { placeholder: "El hueco de la camara queda un poco grande" })), marca("verificado", "Ya lo probe y sirve", c ? c.verificado : true)],
    extra: c && boton("Eliminar", "secundario peligro", async () => { if (await confirmar("Eliminar este grupo?", "Eliminar", true)) { await guardar({}, { compat: [c.id] }); refrescar(); f.cerrar(); } }),
    async alGuardar(d) {
      const modelos = separarComas(d.modelos);
      if (modelos.length < 2) { await avisar("Escribe al menos dos modelos, separados por coma."); return false; }
      await guardar({ compat: [{ ...(c || { id: nuevoId() }), ...d, modelos }] });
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
