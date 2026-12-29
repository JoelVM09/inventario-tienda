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
const forroCoincide = (f, texto) => simple(texto).trim() === simple(codigoForro(f)) || coincide(texto, f.modelos, f.nota || "", codigoForro(f));
const articulosForro = () => db.articulos.filter((a) => a.inventario === "telefonos" && !a.porImei && tipoArticulo(a) === "Cover").sort((a, b) => a.precio - b.precio || porNombre(a, b));
const fotoForro = (f, clase) => h("img", { clase, src: direccionForro(f), alt: "Forro codigo " + codigoForro(f), loading: "lazy", decoding: "async", onerror: (ev) => ev.target.replaceWith(h("div", { clase: (clase || "") + " sin-foto" }, icono("inventario"))) });
const marcoForro = (f, alTocar) => h("div", { clase: "cat-foto", onclick: alTocar || (() => verFoto(direccionForro(f), "Forro codigo " + codigoForro(f))) }, fotoForro(f));

// modelo -> sus fotos
function forrosPorModelo(lista) {
  const m = new Map();
  for (const f of lista) for (const nombre of separarComas(f.modelos)) {
    const clave = claveModelo(nombre);
    if (!m.has(clave)) m.set(clave, { nombre, forros: [] });
    if (!m.get(clave).forros.includes(f)) m.get(clave).forros.push(f);
  }
  return [...m].sort(([, a], [, b]) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
}
const rangoPrecios = (lista) => { const p = lista.map(precioForro), a = Math.min(...p), b = Math.max(...p); return a === b ? moneda(a) : moneda(a) + " a " + moneda(b); };
const filaModelo = ([clave, g], alTocar) => h("button", { type: "button", clase: "fila-elegir", onclick: () => alTocar(clave) }, fotoForro(g.forros[0], "mini"),
  h("span", null, h("strong", null, g.nombre), h("small", null, plural(g.forros.length, "forro", "forros") + ", " + rangoPrecios(g.forros))), icono("flecha"));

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
let modeloCaja = "";
function escogerForro() {
  const texto = h("input", { type: "search", value: modeloCaja, placeholder: "Modelo o codigo: iPhone 11 Pro Max, 45", "aria-label": "Modelo o codigo del forro" }), caja = h("div");
  const pintar = () => {
    modeloCaja = texto.value.trim();
    const libres = forrosDisponibles().filter((f) => f.cantidad > forroEnCarrito(f.id));
    caja.className = modeloCaja ? "cat-rejilla" : "lista";
    if (!modeloCaja) return listaPorPartes(caja, forrosPorModelo(libres), (x) => filaModelo(x, () => { texto.value = x[1].nombre; pintar(); }), "No hay forros en la biblioteca.");
    listaPorPartes(caja, buscarForros(libres, modeloCaja), (f) => h("button", { type: "button", clase: "cat-articulo cat-opcion", "aria-label": "Vender forro " + detalleForro(f), onclick: () => { if (venderForro(f)) v.cerrar(); } },
      marcoForro(f, () => {}), h("span", null, h("strong", null, moneda(precioForro(f))), h("small", null, "Codigo " + codigoForro(f) + (f.cantidad > 1 ? ", quedan " + f.cantidad : "")))), "No hay forros con ese modelo o codigo.", 24);
  };
  texto.addEventListener("input", esperar(pintar));
  const v = ventana({ titulo: "Escoger forro por foto", ancho: "grande", cuerpo: h("div", { clase: "apilado" }, texto, caja) });
  pintar();
}
// Si lo escrito es un modelo de la biblioteca salen solo los suyos: "iPhone 11" no trae los de "iPhone 11 Pro Max"
function buscarForros(lista, texto) {
  const clave = claveModelo(texto), exactos = lista.filter((f) => separarComas(f.modelos).some((m) => esModelo(m, clave)));
  return (exactos.length ? exactos : lista.filter((f) => forroCoincide(nombraModelo(texto) ? { ...f, modelos: "" } : f, texto))).sort((a, b) => precioForro(a) - precioForro(b) || a.numero - b.numero);
}

// ----- La pantalla -----
const filtroForros = { ver: "hay", texto: "", elegir: false };
const elegidosForro = new Set();
VISTAS.forros = {
  titulo: "Biblioteca de forros", ico: "camara", permiso: "inventario",
  dibujar(cont) {
    const f = filtroForros, edita = puede("editar");
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por modelo o codigo", "aria-label": "Buscar forro" });
    const acciones = h("div", { clase: "acciones-vista" }), resumen = h("div", { clase: "datos" }), nota = h("p", { clase: "nota" }), ruta = h("nav", { clase: "cat-ruta", "aria-label": "Modelo" }), caja = h("div"), barra = h("div", { clase: "acciones" });
    const buscarTexto = (t) => { f.texto = texto.value = t; elegidosForro.clear(); pintar(); };
    const pintarBarraForros = () => {
      barra.hidden = !f.elegir;
      if (f.elegir) rellenar(barra, h("b", null, plural(elegidosForro.size, "elegido", "elegidos")), elegidosForro.size > 0 && boton("Borrar los elegidos", "secundario peligro", () => quitarForros([...elegidosForro])));
    };
    const tarjeta = (x) => {
      const a = buscar("articulos", x.articulo), vendido = x.cantidad <= 0;
      const elegido = () => elegidosForro.has(x.id);
      const caja = h("article", { clase: "cat-articulo" + (elegido() ? " elegido" : "") }, marcoForro(x, f.elegir && (() => tocar())), h("div", null, h("strong", null, "Codigo " + codigoForro(x)), h("small", null, separarComas(x.modelos).join(", ")), x.nota && h("small", null, x.nota),
        !a && pastilla("Sin articulo", "rojo"), x.cantidad > 1 && pastilla("Quedan " + x.cantidad, "azul"), vendido && x.agotado && h("small", null, "Vendido el " + formatoDia(x.agotado))),
      h("div", { clase: "cat-pie" }, h("b", null, moneda(precioForro(x))),
        f.elegir ? marca("elegir", "Elegir", elegido(), { onchange: () => tocar() }) : [!vendido && puede("caja") && boton("Vender", "", () => venderForro(x)),
          edita && !vendido && boton("Editar", "secundario", () => editarForro(x)), edita && vendido && boton("Volver a poner", "secundario", async () => { await guardar({ forros: volverForros([{ i: { forro: x.id }, cant: 1 - x.cantidad }]) }); refrescar(); }),
          edita && boton("Borrar", "secundario peligro", () => quitarForros([x.id]))]));
      const tocar = () => { if (elegido()) elegidosForro.delete(x.id); else elegidosForro.add(x.id); caja.classList.toggle("elegido", elegido()); const c = caja.querySelector("input"); if (c) c.checked = elegido(); pintarBarraForros(); };
      return caja;
    };
    const pintar = () => {
      const hay = forrosDisponibles(), vendidos = forrosVendidos(), lista = f.ver === "hay" ? hay : vendidos;
      for (const id of elegidosForro) if (!buscar("forros", id)) elegidosForro.delete(id);
      const grupos = forrosPorModelo(hay);
      rellenar(acciones, edita && sesion && boton("+ Agregar fotos", "", () => agregarForros(f.texto && grupos.find(([c]) => c === claveModelo(f.texto))?.[1].nombre)),
        edita && db.forros.length > 0 && boton(f.elegir ? "Terminar" : "Elegir varios", "secundario", () => { f.elegir = !f.elegir; elegidosForro.clear(); pintar(); }));
      resumen.replaceChildren(dato("Forros con foto", String(sumar(hay, (x) => x.cantidad))), dato("Modelos", String(grupos.length)));
      nota.textContent = !sesion ? "La biblioteca guarda las fotos en la nube: entra con la cuenta de la tienda para usarla."
        : f.ver === "hay" ? "Al vender uno desde su foto, sale de aqui y del catalogo. Si se vendio sin tocar la foto, borralo." : "Vendidos en los ultimos " + DIAS_VENDIDO + " dias. Despues se borran solos.";
      const porModelo = !f.texto && f.ver === "hay" && !f.elegir;
      ruta.hidden = !f.texto;
      rellenar(ruta, boton("Todos los modelos", "enlace", () => buscarTexto("")), " / ", h("b", null, f.texto));
      caja.className = porModelo && lista.length ? "lista" : "cat-rejilla";
      if (porModelo) listaPorPartes(caja, grupos, (g) => filaModelo(g, () => buscarTexto(g[1].nombre)), "Todavia no hay forros. Toca Agregar fotos para empezar.");
      else listaPorPartes(caja, f.texto ? buscarForros(lista, f.texto) : [...lista].sort((a, b) => (b.agotado || b.creado || "").localeCompare(a.agotado || a.creado || "")), tarjeta, f.texto ? "No hay forros con ese modelo o codigo." : f.ver === "hay" ? "Todavia no hay forros." : "Ningun forro vendido en estos dias.", 30);
      pintarBarraForros();
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value.trim(); elegidosForro.clear(); pintar(); }));
    agregar(cont, acciones, resumen, h("div", { clase: "buscar" }, texto), pestanas([["hay", "Disponibles"], ["vendidos", "Vendidos"]], f.ver, (x) => { f.ver = x; elegidosForro.clear(); pintar(); }), nota, ruta, barra, caja);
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
  const fotos = []; // { id, imagen }
  const vista = h("div", { clase: "fotos" }), cuenta = h("p", { clase: "nota", role: "status" });
  let subiendo = false;
  const pintar = () => {
    cuenta.textContent = fotos.length ? plural(fotos.length, "foto lista", "fotos listas") + " para subir." : "Escoge las fotos de todos los forros de este modelo que tengan el mismo precio.";
    vista.replaceChildren(...fotos.map((x) => h("button", { type: "button", clase: "quitar-foto", "aria-label": "Quitar esta foto", onclick: () => { if (subiendo) return; fotos.splice(fotos.indexOf(x), 1); pintar(); } }, h("img", { src: x.imagen, alt: "" }), h("b", null, "\u00d7"))));
  };
  const modelos = campoModelos(modelo || "", "Normalmente uno solo. Pon varios si el mismo forro les sirve.");
  formulario({
    titulo: "Agregar fotos de forros", guardar: "Subir fotos", ancho: "media",
    campos: [modelos.nodo, campo("Cual forro del inventario es", listaArticulosForro(), "De ahi sale el precio. La cantidad del inventario no cambia."),
      botonesFoto(async (archivo) => { const imagen = await reducirImagen(archivo, 700, 0.75); fotos.push({ id: nuevoId(), imagen }); pintar(); }, true), cuenta, vista,
      campo("Nota (opcional)", entrada("nota", "", { maxlength: 80, placeholder: "Con soporte, transparente..." }), "El cliente la ve en el catalogo.")],
    async alGuardar(d) {
      const a = buscar("articulos", d.articulo);
      if (modelos.vacio()) { await avisar("Escribe el modelo del telefono."); return false; }
      if (!a) { await avisar("Escoge cual forro del inventario es."); return false; }
      if (!fotos.length) { await avisar("Escoge al menos una foto."); return false; }
      subiendo = true;
      const total = fotos.length;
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
          await guardar({ forros: bien.map((x, n) => ({ id: x.id, numero: desde + n, ...conSerie(), modelos: d.modelos, articulo: a.id, precio: a.precio, cantidad: 1, nota: d.nota, creado: ahoraISO(), usuario: usuarioNombre() })) });
          for (const x of bien) fotos.splice(fotos.indexOf(x), 1);
        }
      } finally { subiendo = false; pintar(); refrescar(); }
      if (fotos.length) { await avisar("Subieron " + (total - fotos.length) + " de " + total + ". " + motivo + "\nLas que faltan siguen aqui: toca Subir fotos otra vez."); return false; }
      mostrarAviso(plural(total, "forro agregado", "forros agregados"));
    },
  });
  pintar();
}
function editarForro(f) {
  f = buscar("forros", f.id);
  if (!f) return;
  const modelos = campoModelos(f.modelos);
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
