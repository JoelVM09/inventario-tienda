// ===== CATALOGO PARA CLIENTES (catalogo.html): ver lo que hay y mandar el pedido por WhatsApp =====
// Pagina aparte: no carga la app ni sus datos. Pide a la nube lo unico que es publico, y solo si el dueño lo activo.

const cfg = { prefijo: "1" }; // telefonoWA lo necesita para el codigo de pais
const CLAVE_PEDIDO = "vm_pedido";
let datosCat = null;
let pedido = new Map(); // id -> cantidad
try { pedido = new Map(JSON.parse(sessionStorage.getItem(CLAVE_PEDIDO)) || []); } catch {}
const direccion = new URLSearchParams(location.search);
const filtroCat = { modelo: direccion.get("m") || "", categoria: "", ver: direccion.get("ver") === "forros" ? "forros" : "todo", marca: "", cual: "" }; // marca y cual: donde vas en la biblioteca de forros
const fotosCat = new Map(); // id -> imagen

async function pedirNube(nombre, cuerpo) {
  const r = await fetch(NUBE.url + "/rest/v1/rpc/" + nombre, { method: "POST", headers: { apikey: NUBE.clave, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("respuesta " + r.status);
  return r.json();
}

// Las fotos se piden de 12 en 12, cuando estan por aparecer en pantalla
const porPedir = new Set();
const pedirFotos = esperar(async () => {
  const ids = [...porPedir].slice(0, 12);
  if (ids.length === 0) return;
  ids.forEach((id) => porPedir.delete(id));
  try {
    for (const [id, imagen] of Object.entries(await pedirNube("catalogo_fotos", { p_ids: ids }))) {
      if (typeof imagen !== "string" || !imagen.startsWith("data:image/")) continue;
      fotosCat.set(id, imagen);
      for (const marco of document.querySelectorAll(".cat-foto")) if (marco.dataset.id === id) marco.replaceChildren(h("img", { src: imagen, alt: "" }));
    }
  } catch { /* sin foto se ve igual */ }
  if (porPedir.size) pedirFotos();
}, 60);
const vigia = new IntersectionObserver((vistos) => { for (const v of vistos) if (v.isIntersecting) { vigia.unobserve(v.target); porPedir.add(v.target.dataset.id); pedirFotos(); } }, { rootMargin: "300px" });

// Los forros de la biblioteca: uno por foto, con su codigo para que la tienda sepa cual es
const deBiblioteca = (f) => ({ id: "foto-" + f.id, nombre: "Forro codigo " + f.codigo, variante: f.nota || "", categoria: "Cover", modelos: f.modelos || "", precio: f.precio, foto: true, url: NUBE.url + "/storage/v1/object/public/forros/" + encodeURIComponent(f.id) + ".jpg" });
const todoCat = () => [...datosCat.articulos, ...datosCat.forros];
// Con biblioteca, los forros generales ("Forro de 200", sin modelo) no salen entre los diseños
const coversCat = () => todoCat().filter((a) => tipoCat(a) === "Cover" && (a.url || a.modelos || !datosCat.forros.length));
const nombreCat = (a) => a.nombre + (a.variante ? " (" + a.variante + ")" : "");
const conPrecio = (a) => datosCat.precios && typeof a.precio === "number" && a.precio > 0;
const tipoCat = (a) => { const t = simple(a.categoria + " " + a.nombre); return /protector|cristal|vidrio|mica|templado|ceramic/.test(t) ? "Protector" : /cover|funda|forro|case|carcasa/.test(t) ? "Cover" : ""; };
// Sirve para ese telefono: porque es de ese modelo, o porque la tienda ya probo que comparte cover o protector con otro
function paraModelo(a, modelo) {
  const clave = claveModelo(modelo);
  if (sirvePara(a, clave)) return "si";
  const tipo = tipoCat(a), corta = clave.replace(/ [45]g$/, "");
  if (corta !== clave && tipo && sirvePara(a, corta)) return "si";
  const otro = tipo && datosCat.compat.filter((c) => c.tipo === tipo && c.modelos.some((m) => esModelo(m, clave) || esModelo(m, corta))).flatMap((c) => c.modelos).find((m) => !esModelo(m, clave) && sirvePara(a, m));
  return otro ? "Es de " + otro + " y tambien sirve" : "";
}

function cambiarPedido(id, cantidad) {
  if (cantidad > 0) pedido.set(id, Math.min(99, cantidad)); else pedido.delete(id);
  sessionStorage.setItem(CLAVE_PEDIDO, JSON.stringify([...pedido]));
  pintarBarra();
}
const lineasPedido = () => [...pedido].map(([id, n]) => [todoCat().find((a) => a.id === id), n]).filter(([a]) => a);
function botonesCantidad(a, alCambiar) {
  const caja = h("div", { clase: "contador" });
  const pintar = () => {
    const n = pedido.get(a.id) || 0;
    const poner = (x) => () => { cambiarPedido(a.id, x); pintar(); if (alCambiar) alCambiar(); };
    caja.replaceChildren(...(n === 0 ? [boton("Lo quiero", "", poner(1))] : [h("button", { type: "button", clase: "secundario", "aria-label": "Quitar uno", onclick: poner(n - 1) }, "-"), h("span", null, String(n)), !a.url && h("button", { type: "button", clase: "secundario", "aria-label": "Agregar uno", onclick: poner(n + 1) }, "+")].filter(Boolean)));
  };
  pintar();
  return caja;
}
function pintarBarra() {
  const barra = document.getElementById("barra"), lineas = lineasPedido(), n = lineas.reduce((s, [, x]) => s + x, 0);
  barra.hidden = n === 0;
  rellenar(barra, h("span", null, plural(n, "articulo", "articulos"), datosCat.precios && h("b", null, moneda(sumar(lineas, ([a, x]) => (a.precio || 0) * x)))), boton("Ver mi pedido", "rojo", verPedido));
}
function verPedido() {
  const caja = h("div", { clase: "lista" }), total = h("p", { clase: "total" });
  const nombre = entrada("nombre", "", { required: true, maxlength: 60, autocomplete: "name" }), nota = entrada("nota", "", { maxlength: 200, placeholder: "Color, para recoger o enviar..." });
  const pintar = () => {
    const lineas = lineasPedido();
    if (lineas.length === 0) return v.cerrar();
    caja.replaceChildren(...lineas.map(([a, n]) => h("div", { clase: "renglon" }, h("span", null, nombreCat(a), conPrecio(a) && h("small", null, moneda(a.precio) + " c/u")), botonesCantidad(a, () => { pintar(); pintarLista(); }))));
    rellenar(total, datosCat.precios && ["Total", h("strong", null, moneda(sumar(lineas, ([a, x]) => (a.precio || 0) * x)))]);
  };
  const form = h("form", null, caja, total, campo("Tu nombre", nombre), campo("Nota", nota), h("p", { clase: "nota" }, "Se abre WhatsApp con el pedido escrito. La tienda te confirma precio y disponibilidad."), h("button", { type: "submit", clase: "verde grande" }, icono("whatsapp"), "Enviar pedido por WhatsApp"));
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const lineas = lineasPedido();
    abrirWhatsApp(datosCat.negocio.telefono, ["Hola, soy " + nombre.value.trim() + ". Quiero pedir:", ...lineas.map(([a, n]) => "- " + n + " x " + nombreCat(a) + (a.url ? ", para " + a.modelos : "") + (conPrecio(a) ? ", " + moneda(a.precio) + " c/u" : "") + (a.url ? "\n  " + a.url : "")),
      datosCat.precios && "Total: " + moneda(sumar(lineas, ([a, x]) => (a.precio || 0) * x)), filtroCat.modelo && "Mi telefono: " + filtroCat.modelo, nota.value.trim() && "Nota: " + nota.value.trim()].filter(Boolean).join("\n"));
  });
  const v = ventana({ titulo: "Mi pedido", cuerpo: form });
  pintar();
}

// ----- Biblioteca de forros: marca, modelo y diseños -----
const MARCAS = [["iPhone", /^(apple )?iphone/], ["Samsung", /^samsung|^[asmjf]\d{1,2}[a-z]*( |$)/], ["Xiaomi, Redmi y Poco", /^(xiaomi|redmi|poco|mi )/], ["Motorola", /^moto/], ["Tecno", /^(tecno|spark|camon|pova|phantom)/], ["Infinix", /^infinix/], ["Huawei", /^huawei/], ["Honor", /^honor/],
  ["LG", /^lg/], ["ZTE", /^zte/], ["Oppo", /^oppo/], ["Realme", /^realme/], ["Vivo", /^vivo/], ["Google Pixel", /^(google|pixel)/], ["OnePlus", /^one ?plus/], ["Nokia", /^nokia/], ["TCL", /^tcl/], ["Alcatel", /^alcatel/]];
const OTRAS = "Otros forros";
const marcaDe = (modelo) => MARCAS.find(([, r]) => r.test(claveModelo(modelo)))?.[0] || OTRAS;
// marca -> modelo -> forros. El modelo sale de "Modelos compatibles"; si esta vacio, se busca en el nombre del articulo
function biblioteca(conocidos) {
  const marcas = new Map();
  for (const a of coversCat()) {
    const suyos = separarComas(a.modelos), modelos = suyos.length ? suyos : conocidos.filter((m) => sirvePara(a, m));
    for (const m of modelos.length ? modelos : [OTRAS]) {
      const marca = m === OTRAS ? OTRAS : marcaDe(m), clave = claveModelo(m);
      if (!marcas.has(marca)) marcas.set(marca, new Map());
      const g = marcas.get(marca);
      if (!g.has(clave)) g.set(clave, { nombre: m, forros: [] });
      if (!g.get(clave).forros.includes(a)) g.get(clave).forros.push(a);
    }
  }
  return new Map([...marcas].sort(([a], [b]) => (a === OTRAS) - (b === OTRAS) || MARCAS.findIndex(([n]) => n === a) - MARCAS.findIndex(([n]) => n === b)));
}
function marcoFoto(a) {
  if (a.url) return h("div", { clase: "cat-foto", onclick: () => verFoto(a.url, nombreCat(a)) }, h("img", { src: a.url, alt: "", loading: "lazy", decoding: "async", onerror: (ev) => ev.target.replaceWith(icono("inventario")) }));
  const marco = h("div", { clase: "cat-foto", data: { id: a.id }, onclick: () => fotosCat.has(a.id) && verFoto(fotosCat.get(a.id), nombreCat(a)) }, fotosCat.has(a.id) ? h("img", { src: fotosCat.get(a.id), alt: "" }) : icono("inventario"));
  if (a.foto && !fotosCat.has(a.id)) vigia.observe(marco);
  return marco;
}
const tarjetaCat = ([a, por]) => h("article", { clase: "cat-articulo" }, marcoFoto(a), h("div", null, h("strong", null, nombreCat(a)), a.condicion === "usado" && pastilla("Usado", "ambar"), a.modelos && h("small", null, "Para " + separarComas(a.modelos).slice(0, 4).join(", ") + (separarComas(a.modelos).length > 4 ? " y mas" : "")), por !== "si" && h("small", { clase: "cat-sirve" }, por)),
  h("div", { clase: "cat-pie" }, h("b", null, conPrecio(a) ? moneda(a.precio) : "Consultar"), botonesCantidad(a)));
const disenos = (n) => plural(n, "diseño", "diseños");

let pintarLista = () => {};
function pintarCatalogo() {
  const n = datosCat.negocio;
  document.title = n.nombre + ", catalogo";
  rellenar(document.getElementById("cabeza"), h("img", { src: n.logo || "logo.jpeg", alt: "" }), h("div", null, h("h1", null, n.nombre), h("p", null, datosCat.mensaje || n.lema || ""), n.direccion && h("small", null, n.direccion)));
  const modelos = [...new Set([...todoCat().flatMap((a) => separarComas(a.modelos)), ...datosCat.compat.flatMap((c) => c.modelos)])].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const texto = h("input", { type: "search", value: filtroCat.modelo, list: "modelos-cat", placeholder: "Tu telefono: iPhone 13, Samsung A54", "aria-label": "Modelo de tu telefono" });
  const chips = h("div", { clase: "chips deslizar cat-chips" }), caja = h("div", { clase: "cat-rejilla" }), titulo = h("p", { clase: "nota", role: "status" });
  const libros = biblioteca(modelos), ruta = h("nav", { clase: "cat-ruta", "aria-label": "Forros" });
  if (!libros.size) filtroCat.ver = "todo";
  const ira = (marca, cual) => { Object.assign(filtroCat, { marca, cual }); pintarLista(); window.scrollTo(0, 0); };
  // Sin escribir un modelo se entra por marca y modelo; al escribirlo salen directo sus diseños
  const pintarForros = () => {
    const { marca, cual } = filtroCat, grupo = libros.get(marca), elegido = grupo?.get(cual);
    vigia.disconnect();
    titulo.textContent = "";
    rellenar(ruta, h("button", { type: "button", clase: "enlace", onclick: () => ira("", "") }, "Marcas"), grupo && [" / ", h("button", { type: "button", clase: "enlace", onclick: () => ira(marca, "") }, marca)], elegido && marca !== OTRAS && [" / ", h("b", null, elegido.nombre)]);
    ruta.hidden = !grupo;
    const opcion = (nombre, detalle, muestra, fn) => h("button", { type: "button", clase: "cat-articulo cat-opcion", onclick: fn }, marcoFoto(muestra), h("span", null, h("strong", null, nombre), h("small", null, detalle)));
    const conFoto = (l) => l.find((a) => a.foto) || l[0];
    if (!grupo) return listaPorPartes(caja, [...libros], ([nombre, g]) => { const todos = [...new Set([...g.values()].flatMap((x) => x.forros))]; return opcion(nombre, nombre === OTRAS ? disenos(todos.length) : plural(g.size, "modelo", "modelos") + ", " + disenos(todos.length), conFoto(todos), () => ira(nombre, nombre === OTRAS ? [...g.keys()][0] : "")); }, "No hay forros disponibles ahora mismo.");
    if (!elegido) return listaPorPartes(caja, [...grupo].sort(([, a], [, b]) => a.nombre.localeCompare(b.nombre, "es", { numeric: true })), ([clave, g]) => opcion(g.nombre, disenos(g.forros.length), conFoto(g.forros), () => ira(marca, clave)), "No hay forros de esta marca ahora mismo.");
    // Primero los de ese modelo y despues los de otro que la tienda ya probo que tambien le sirven
    const otros = marca === OTRAS ? [] : coversCat().filter((a) => !elegido.forros.includes(a)).map((a) => [a, paraModelo(a, elegido.nombre)]).filter(([, x]) => x);
    titulo.textContent = marca === OTRAS ? disenos(elegido.forros.length) : disenos(elegido.forros.length) + " para " + elegido.nombre + (otros.length ? ", y " + otros.length + " de otro modelo que tambien le " + (otros.length === 1 ? "sirve" : "sirven") : "");
    listaPorPartes(caja, [...elegido.forros.map((a) => [a, "si"]), ...otros], tarjetaCat, "No hay forros de ese modelo ahora mismo.", 30);
  };
  pintarLista = () => {
    const forros = filtroCat.ver === "forros";
    chips.hidden = forros;
    ruta.hidden = true;
    if (forros && !filtroCat.modelo) return pintarForros();
    const clave = claveModelo(filtroCat.modelo);
    const todos = forros ? coversCat() : clave ? todoCat() : datosCat.articulos; // en Todo, las fotos salen al escribir un modelo
    let filas = todos.map((a) => [a, clave ? paraModelo(a, clave) : "si"]).filter(([, x]) => x);
    let porNombreSolo = false;
    if (clave && filas.length === 0) { porNombreSolo = true; filas = todos.filter((a) => coincide(filtroCat.modelo, a.nombre, a.variante || "", a.categoria || "", tipoCat(a) && nombraModelo(clave) ? "" : a.modelos || "")).map((a) => [a, "si"]); } // "cargador", "audifono"
    if (forros) filtroCat.categoria = "";
    const cats = [...new Set(filas.map(([a]) => a.categoria || "Otros"))].sort((a, b) => a.localeCompare(b, "es"));
    if (filtroCat.categoria && !cats.includes(filtroCat.categoria)) filtroCat.categoria = "";
    chips.replaceChildren(...["", ...cats].map((c) => h("button", { type: "button", clase: "chip", "aria-pressed": String(filtroCat.categoria === c), onclick: () => { filtroCat.categoria = c; pintarLista(); } }, h("span", null, c || "Todo"))));
    filas = filas.filter(([a]) => !filtroCat.categoria || (a.categoria || "Otros") === filtroCat.categoria).sort(([, x], [, y]) => (x !== "si") - (y !== "si"));
    titulo.textContent = clave && filas.length ? (porNombreSolo ? "Resultados de " : "Disponible para ") + filtroCat.modelo + ": " + filas.length : "";
    vigia.disconnect();
    listaPorPartes(caja, filas, tarjetaCat, clave ? "No tenemos " + (forros ? "forros" : "nada") + " para ese modelo ahora mismo. Escribenos y te avisamos cuando llegue." : "No hay articulos disponibles ahora mismo.", 30);
    if (clave && filas.length === 0 && n.telefono) caja.append(boton("Preguntar por WhatsApp", "verde", () => abrirWhatsApp(n.telefono, "Hola, busco " + (forros ? "un forro" : "algo") + " para " + filtroCat.modelo + ". Me avisan cuando llegue?"), "whatsapp"));
  };
  texto.addEventListener("input", esperar(() => { filtroCat.modelo = texto.value.trim(); pintarLista(); }));
  rellenar(document.getElementById("contenido"), h("div", { clase: "cat-buscar" }, texto, h("datalist", { id: "modelos-cat" }, modelos.map((m) => h("option", { value: m })))),
    libros.size > 0 && pestanas([["todo", "Todo"], ["forros", "Forros por modelo"]], filtroCat.ver, (v) => { Object.assign(filtroCat, { ver: v, marca: "", cual: "" }); pintarLista(); }), chips, ruta, titulo, caja);
  pintarLista();
  pintarBarra();
}

async function iniciarCatalogo() {
  const contenido = document.getElementById("contenido");
  try {
    const d = await pedirNube("catalogo", {});
    if (!d.activo) return rellenar(contenido, h("p", { clase: "vacio" }, "El catalogo no esta disponible en este momento."));
    datosCat = { ...d, forros: (d.forros || []).map(deBiblioteca) };
    cfg.prefijo = d.prefijo || "1";
    pintarCatalogo();
  } catch {
    rellenar(contenido, h("p", { clase: "vacio" }, "No se pudo cargar el catalogo. Revisa tu internet."), boton("Intentar otra vez", "", () => location.reload()));
  }
}
iniciarCatalogo();
