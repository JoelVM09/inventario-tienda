// ===== 20. COTIZAR PANTALLAS: se pone el modelo y los precios, y sale el mensaje listo para WhatsApp =====
// Se guarda en "cotizaciones" con tipo "pantalla" y sus opciones: [{ calidad, sin, con }]. No tiene total, porque el cliente elige una sola.
// El texto de cada mensaje se cambia en Ajustes, Cotizacion de pantallas.

const pesosRD = (n) => "RD$" + n.toLocaleString("es-DO", { maximumFractionDigits: 2 }); // 3500 -> RD$3,500
const esIphone = (modelo) => /iphone/.test(simple(modelo));
const calidadesDe = (sistema) => (sistema === "iphone" ? cfg.pantallas.calidades : [""]);
// Cada precio que se puede elegir: { texto, precio, dias }
const preciosPantalla = (c) => c.opciones.flatMap((o) => [["sin garantia", o.sin, 0], ["con garantia de " + plural(c.dias, "dia", "dias"), o.con, c.dias]].filter(([, n]) => n > 0).map(([t, precio, dias]) => ({ calidad: o.calidad, texto: (o.calidad ? o.calidad + ", " : "") + t, precio, dias })));
function mensajePantalla(c) {
  const bloques = c.opciones.filter((o) => o.sin > 0 || o.con > 0).map((o) => [o.calidad && "\u{1F539} " + o.calidad, o.sin > 0 && "Sin garantía: " + pesosRD(o.sin), o.con > 0 && "Con garantía: " + pesosRD(o.con)].filter(Boolean).join("\n")).join("\n\n");
  const unica = c.opciones[0] || {}, datos = { modelo: c.modelo.toUpperCase(), dias: c.dias, opciones: bloques, negocio: cfg.negocio.nombre, ...(unica.sin > 0 && { sin: pesosRD(unica.sin) }), ...(unica.con > 0 && { con: pesosRD(unica.con) }) };
  // El renglon de un precio que no se puso no sale
  return cfg.pantallas[c.sistema === "iphone" ? "iphone" : "android"].split("\n").filter((r) => !(/\{sin\}/.test(r) && !datos.sin) && !(/\{con\}/.test(r) && !datos.con)).map((r) => llenarPlantilla(r, datos)).join("\n");
}
// La ultima vez que se cotizo ese modelo, para no escribir los precios otra vez
const ultimaPantalla = (modelo, sistema, menos) => db.cotizaciones.filter((c) => c.tipo === "pantalla" && c.id !== menos && c.sistema === sistema && claveModelo(c.modelo) === claveModelo(modelo)).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))[0];

function cotizarPantalla(c) {
  let sistema = c?.sistema || "iphone", elegido = !!c, escritos = !!c;
  const modelo = entrada("modelo", c?.modelo, { required: true, maxlength: 60, list: "modelos-pantalla", placeholder: "iPhone 13, Samsung A54" });
  const conocidos = [...new Set([...db.cotizaciones.filter((x) => x.tipo === "pantalla").map((x) => x.modelo), ...db.compat.flatMap((x) => x.modelos), ...db.articulos.flatMap((a) => separarComas(a.modelos))])].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const cliente = entrada("cliente", c?.cliente, { maxlength: 80, list: "clientes-cot", placeholder: "Opcional" }), telefono = entrada("telefono", c?.telefono, { type: "tel", maxlength: 30, placeholder: "Opcional" });
  cliente.addEventListener("change", () => { const x = buscarCliente(cliente.value); if (x?.telefono) telefono.value = x.telefono; });
  const cual = h("div"), precios = h("div", { clase: "campo" }), antes = h("p", { clase: "nota" });
  const pintar = (opciones = []) => {
    cual.replaceChildren(pestanas([["iphone", "iPhone"], ["android", "Android"]], sistema, (v) => { sistema = v; elegido = true; escritos = false; llenar(); }));
    const de = (calidad) => opciones.find((o) => o.calidad === calidad) || {};
    const nombres = [...new Set([...calidadesDe(sistema), ...opciones.map((o) => o.calidad)])];
    precios.replaceChildren(...nombres.map((q, n) => h("fieldset", { data: { calidad: q } }, h("legend", null, q || "Precio con la pantalla puesta"), dos(campo("Sin garantia", entradaDinero("sin" + n, de(q).sin || "")), campo("Con garantia de " + plural(c?.dias ?? cfg.pantallas.dias, "dia", "dias"), entradaDinero("con" + n, de(q).con || ""))))));
  };
  // Al escribir el modelo se decide la plantilla y se traen los precios de la ultima vez, si no se habia escrito ninguno
  const llenar = () => {
    if (!elegido && modelo.value.trim()) sistema = esIphone(modelo.value) ? "iphone" : "android";
    const u = !escritos && modelo.value.trim() && ultimaPantalla(modelo.value, sistema, c?.id);
    antes.textContent = u ? "Son los precios de la ultima vez, el " + formatoDia(u.fecha) + ". Revisalos." : "";
    pintar(u ? u.opciones : escritos ? leer() : []);
  };
  const leer = () => [...precios.children].map((f) => { const [sin, con] = [...f.querySelectorAll("input")].map((e) => r2(numero(e.value))); return { calidad: f.dataset.calidad, sin, con }; });
  precios.addEventListener("input", () => { escritos = true; antes.textContent = ""; });
  modelo.addEventListener("change", llenar);
  formulario({
    titulo: c ? "Editar cotizacion de pantalla" : "Cotizar pantalla", guardar: "Guardar y ver el mensaje", ancho: "media",
    campos: [campo("Modelo", modelo), h("datalist", { id: "modelos-pantalla" }, conocidos.map((m) => h("option", { value: m }))), cual, antes, precios, h("p", { clase: "nota" }, "Deja vacio el precio que no ofreces: ese renglon no sale en el mensaje."),
      dos(campo("Cliente", cliente), campo("Telefono", telefono)), h("datalist", { id: "clientes-cot" }, db.clientes.map((x) => h("option", { value: x.nombre }))), camposVence(c ? Math.max(1, Math.round((Date.parse(c.vence) - Date.parse(fechaLocal())) / DIA)) : 7)],
    async alGuardar(d) {
      const opciones = leer().filter((o) => o.sin > 0 || o.con > 0);
      if (opciones.length === 0) { await avisar("Pon al menos un precio."); return false; }
      const nueva = { ...(c ? { ...buscar("cotizaciones", c.id), estado: "pendiente" } : nuevaCotizacion({ tipo: "pantalla", lineas: [], dias: cfg.pantallas.dias })), sistema, marca: "", modelo: d.modelo, opciones, cliente: d.cliente, clienteId: (d.cliente && buscarCliente(d.cliente)?.id) || "", telefono: d.telefono, nota: d.nota || c?.nota || "", vence: venceEn(d) };
      await guardar({ cotizaciones: [nueva] });
      refrescar();
      verPantalla(nueva);
    },
  });
  if (c) pintar(c.opciones); else llenar();
}
function verPantalla(c) {
  const texto = mensajePantalla(c);
  verRecibo("Cotizacion " + numeroCotizacion(c), h("div", { clase: "hoja mensaje" }, texto), c.telefono, texto,
    boton("Copiar el mensaje", "secundario", async () => { try { await navigator.clipboard.writeText(texto); mostrarAviso("Copiado"); } catch { mostrarAviso("No se pudo copiar. Manten el texto presionado para copiarlo."); } }));
}
// El cliente elige una opcion: esa pasa a la orden, con su precio y su garantia (0 si es sin garantia)
async function confirmarPantalla(c) {
  if (estadoCotizacion(c) === "vencida" && !(await confirmar("Ojo: la cotizacion ya vencio.", "Seguir"))) return;
  const opciones = preciosPantalla(c);
  const cual = await preguntar("Cual eligio?", h("p", { clase: "texto" }, "Pantalla de " + c.modelo + (c.cliente ? " para " + c.cliente : "")), opciones.map((o, n) => [o.texto + ": " + moneda(o.precio), "secundario", n + 1]));
  if (!cual) return;
  const o = opciones[cual - 1], servicio = cfg.servicios.find((s) => /pantalla/.test(simple(s))) || "Cambio de pantalla";
  editarOrden(null, { cliente: c.cliente, telefono: c.telefono, marca: c.marca || (c.sistema === "iphone" ? "Apple" : ""), modelo: c.modelo, trabajos: [{ servicio, falla: "Pantalla" + (o.calidad ? " " + o.calidad : "") + (o.dias ? "" : ", sin garantia"), precio: o.precio, garantiaDias: o.dias }], aprobado: true, cotizacionId: c.id });
}
