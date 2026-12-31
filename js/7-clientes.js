// ===== 7. CLIENTES (CRM): ficha, historial, clasificacion y seguimiento =====

const CLASES = { vip: ["VIP", "morado"], frecuente: ["Frecuente", "verde"], nuevo: ["Nuevo", "azul"], inactivo: ["Inactivo", "gris"], sin: ["Sin compras", "gris"] };

// Junta ventas y reparaciones de cada cliente en un solo recorrido.
// Las ventas de antes de existir los clientes se unen por el nombre escrito.
function actividadClientes() {
  const mapa = new Map(db.clientes.map((c) => [c.id, { ventas: [], ordenes: [], gastado: 0, debe: 0, ultima: "" }]));
  const porTexto = new Map(db.clientes.map((c) => [simple(c.nombre).trim(), c.id]));
  const de = (r) => mapa.get(r.clienteId) || (r.cliente && !r.clienteId ? mapa.get(porTexto.get(simple(r.cliente).trim())) : null);
  const visita = (x, fecha) => { if (fecha > x.ultima) x.ultima = fecha; };
  for (const v of db.ventas) {
    const x = !v.anulada && de(v);
    if (x) { x.ventas.push(v); x.gastado = r2(x.gastado + netoVenta(v)); x.debe = r2(x.debe + saldoVenta(v)); visita(x, v.fecha); }
  }
  for (const o of db.ordenes) {
    const x = de(o);
    if (x) { x.ordenes.push(o); if (o.estado === "entregado") { x.gastado = r2(x.gastado + o.precio); x.debe = r2(x.debe + saldoOrden(o)); } visita(x, o.fecha); }
  }
  for (const x of mapa.values()) {
    const visitas = x.ventas.length + x.ordenes.length;
    x.visitas = visitas;
    x.clase = visitas === 0 ? "sin" : diasDesde(x.ultima) > cfg.clientes.inactivo ? "inactivo" : visitas >= cfg.clientes.vip ? "vip" : visitas >= cfg.clientes.frecuente ? "frecuente" : "nuevo";
  }
  return mapa;
}
const seguimientosHoy = () => db.clientes.filter((c) => c.seguimiento?.fecha && c.seguimiento.fecha <= fechaLocal());

const filtroClientes = { texto: "", clase: "todas" };
VISTAS.clientes = {
  titulo: "Clientes", ico: "clientes", permiso: "clientes",
  dibujar(cont, id) {
    if (id) return dibujarCliente(cont, id);
    const f = filtroClientes;
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por nombre, telefono o etiqueta", "aria-label": "Buscar cliente" });
    const chips = h("div", { clase: "chips deslizar" });
    const caja = h("div", { clase: "rejilla" });
    const zonaViejos = h("div");
    const pintar = () => {
      const act = actividadClientes(), conPuntos = cfg.puntos.activo, puntos = conPuntos ? todosLosPuntos() : new Map(), tiene = (c) => puntos.get(c.id)?.total || 0;
      const porPuntos = f.clase === "puntos" || f.clase === "usar";
      const chip = (clase, nombre, color, n) => h("button", { type: "button", clase: "chip " + color, "aria-pressed": String(f.clase === clase), onclick: () => { f.clase = clase; pintar(); } }, h("strong", null, String(n)), h("span", null, nombre));
      const debe = db.clientes.filter((c) => act.get(c.id).debe > 0).length;
      chips.replaceChildren(chip("todas", "Clientes", "", db.clientes.length), ...Object.entries(CLASES).map(([k, [n, color]]) => chip(k, n, color, db.clientes.filter((c) => act.get(c.id).clase === k).length)),
        chip("debe", "Con deuda", "ambar", debe), chip("seguimiento", "Por contactar", "rojo", seguimientosHoy().length),
        ...(conPuntos ? [chip("puntos", "Con puntos", "azul", db.clientes.filter((c) => tiene(c) > 0).length), chip("usar", "Pueden usar puntos", "verde", db.clientes.filter((c) => alcanzanPuntos(tiene(c))).length)] : []));
      const hoy = new Set(seguimientosHoy().map((c) => c.id));
      const elegidos = db.clientes.filter((c) => (f.clase === "todas" || act.get(c.id).clase === f.clase || (f.clase === "debe" && act.get(c.id).debe > 0) || (f.clase === "seguimiento" && hoy.has(c.id)) || (f.clase === "puntos" && tiene(c) > 0) || (f.clase === "usar" && alcanzanPuntos(tiene(c)))) &&
        coincide(f.texto, c.nombre, c.telefono || "", c.etiquetas || "", c.cedula || "")).sort((a, b) => (porPuntos ? tiene(b) - tiene(a) : 0) || act.get(b.id).gastado - act.get(a.id).gastado || porNombre(a, b));
      listaPorPartes(caja, elegidos, (c) => {
        const x = act.get(c.id);
        return h("a", { clase: "ficha", href: "#/clientes/" + c.id },
          h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, c.nombre), h("small", null, c.telefono || "Sin telefono")), pastilla(...CLASES[x.clase])),
          h("small", null, plural(x.visitas, "visita", "visitas") + ", " + moneda(x.gastado) + (x.ultima ? ". Ultima: " + formatoDia(x.ultima) : "")),
          (x.debe > 0 || c.etiquetas || conPuntos) && h("p", { clase: "pastillas" }, conPuntos && pastillaPuntos(tiene(c)), x.debe > 0 && pastilla("Debe " + moneda(x.debe), "ambar"), separarComas(c.etiquetas).map((e) => pastilla(e))));
      }, db.clientes.length === 0 ? "Todavia no hay clientes." : "Ningun cliente coincide.");
      const nombres = new Map(db.ventas.filter((v) => v.cliente && !buscarCliente(v.cliente)).map((v) => [simple(v.cliente).trim(), v.cliente.trim()]));
      zonaViejos.replaceChildren(...(nombres.size === 0 ? [] : [h("p", { clase: "nota-aviso" }, icono("clientes"), "Hay " + plural(nombres.size, "nombre", "nombres") + " en tus ventas que no estan en Clientes.",
        boton("Crear sus fichas", "enlace", async () => {
          await guardar({ clientes: [...nombres.values()].map((nombre) => ({ id: nuevoId(), nombre, telefono: "", creado: ahoraISO() })) });
          refrescar();
        }))]));
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Nuevo cliente", "", () => editarCliente()),
      puede("costos") && boton("Excel", "secundario", () => {
        const act = actividadClientes(), puntos = todosLosPuntos();
        descargarExcel([{ nombre: "Clientes", filas: [["Nombre", "Telefono", "Correo", "Direccion", "Clasificacion", "Visitas", "Gastado", "Debe", "Ultima visita", "Etiquetas", ...(cfg.puntos.activo ? ["Puntos"] : [])],
          ...[...db.clientes].sort(porNombre).map((c) => { const x = act.get(c.id); return [c.nombre, c.telefono, c.correo, c.direccion, CLASES[x.clase][0], x.visitas, x.gastado, x.debe, x.ultima ? fechaLocal(x.ultima) : "", c.etiquetas, ...(cfg.puntos.activo ? [puntos.get(c.id).total] : [])]; })] }], "clientes");
      })), zonaViejos, h("div", { clase: "buscar" }, texto), chips, caja);
    pintar();
    return pintar;
  },
};

// Abre la ficha para crear o editar. Devuelve el cliente guardado, o null si se cancela.
function editarCliente(c, inicial = {}) {
  return new Promise((resolver) => {
    let guardado = null;
    const a = { ...inicial, ...(c || {}) };
    const f = formulario({
      titulo: c ? "Editar cliente" : "Nuevo cliente", alCerrar: () => resolver(guardado),
      campos: [
        campo("Nombre", entrada("nombre", a.nombre, { required: true, maxlength: 80 })),
        dos(campo("Telefono (WhatsApp)", entrada("telefono", a.telefono, { type: "tel", maxlength: 30 })), campo("Cedula o RNC", entrada("cedula", a.cedula, { maxlength: 30 }))),
        campo("Correo", entrada("correo", a.correo, { type: "email" })), campo("Direccion", entrada("direccion", a.direccion, { maxlength: 200 })),
        campo("Etiquetas", entrada("etiquetas", a.etiquetas, { placeholder: "mayorista, tecnico" }), "Separadas por coma."), campo("Notas", area("notas", a.notas)),
        cfg.referidos.activo && campo("Quien lo recomendo", entrada("recomendo", a.referidoPor ? buscar("clientes", a.referidoPor)?.nombre : "", { list: "clientes-recomiendan" }), "Gana " + cfg.referidos.puntos + " puntos cuando este cliente haga su primera compra."),
        cfg.referidos.activo && h("datalist", { id: "clientes-recomiendan" }, db.clientes.filter((x) => x.id !== c?.id).map((x) => h("option", { value: x.nombre }))),
      ],
      extra: c && boton("Eliminar cliente", "secundario peligro", async () => {
        if (!(await confirmar('Eliminar a "' + c.nombre + '"?\nSus ventas y reparaciones no se borran.', "Eliminar", true))) return;
        await guardar({}, { clientes: [c.id] });
        f.cerrar();
        location.hash = "#/clientes";
      }),
      async alGuardar(d) {
        const igual = db.clientes.find((x) => x.id !== c?.id && simple(x.nombre) === simple(d.nombre));
        if (igual) { await avisar("Ya existe un cliente con ese nombre. Agrega un apellido o apodo para distinguirlos."); return false; }
        const { recomendo, ...datos } = d, actual = c && buscar("clientes", c.id);
        if (recomendo !== undefined) {
          const quien = recomendo && buscarCliente(recomendo);
          if (recomendo && (!quien || quien.id === c?.id)) { await avisar("No hay ningun otro cliente que se llame " + recomendo + "."); return false; }
          Object.assign(datos, quien ? { referidoPor: quien.id, referidoPremio: actual?.referidoPor === quien.id ? actual.referidoPremio : cfg.referidos.puntos } : { referidoPor: "", referidoPremio: 0 });
        }
        guardado = { ...(actual || { id: nuevoId(), creado: ahoraISO() }), ...datos };
        await guardar({ clientes: [guardado] });
        refrescar();
      },
    });
  });
}

function dibujarCliente(cont, id) {
  const pintar = () => {
    const c = buscar("clientes", id);
    if (!c) return rellenar(cont, h("p", { clase: "vacio" }, "Este cliente no existe."), h("a", { href: "#/clientes" }, "Volver a clientes"));
    const x = actividadClientes().get(id);
    const listaVentas = h("div", { clase: "lista" });
    const listaOrdenes = h("div", { clase: "lista" });
    listaPorPartes(listaVentas, x.ventas.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), fichaVenta, "Sin compras.", 10);
    listaPorPartes(listaOrdenes, x.ordenes.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), tarjetaOrden, "Sin reparaciones.", 10);
    rellenar(cont, 
      h("a", { clase: "volver", href: "#/clientes" }, "\u2190 Clientes"),
      h("header", { clase: "orden-cabeza" }, h("div", null, h("h2", null, c.nombre), h("p", null, [c.telefono, c.correo, c.direccion].filter(Boolean).join(", ") || "Sin datos de contacto")), pastilla(...CLASES[x.clase])),
      h("div", { clase: "acciones-vista" }, c.telefono && boton("WhatsApp", "verde", () => abrirWhatsApp(c.telefono, "Hola " + c.nombre + ", le escribimos de " + cfg.negocio.nombre + ". "), "whatsapp"),
        c.telefono && h("a", { clase: "boton secundario", href: "tel:" + c.telefono.replace(/[^\d+]/g, "") }, "Llamar"),
        puede("reparaciones") && boton("Recibir equipo", "secundario", () => editarOrden(null, { cliente: c.nombre, telefono: c.telefono })), boton("Editar", "secundario", () => editarCliente(c))),
      h("div", { clase: "datos" }, dato("Gastado", moneda(x.gastado)), dato("Compras", String(x.ventas.length)), dato("Reparaciones", String(x.ordenes.length)), x.debe > 0 && dato("Debe", moneda(x.debe), "ambar")),
      zonaPuntos(c),
      h("section", { clase: "ficha" }, h("h3", null, "Seguimiento"),
        c.seguimiento?.fecha ? h("p", null, pastilla(formatoDia(c.seguimiento.fecha), c.seguimiento.fecha <= fechaLocal() ? "rojo" : "azul"), " " + c.seguimiento.texto) : h("p", { clase: "nota" }, "Sin recordatorios. Programa uno y te avisa en el panel."),
        c.notas && h("p", { clase: "comentario" }, c.notas),
        (c.interacciones || []).length > 0 && h("ol", { clase: "historial" }, [...c.interacciones].reverse().map((i) => h("li", null, i.texto, h("small", null, formatoFecha(i.fecha))))),
        h("div", { clase: "acciones" },
          boton("+ Anotar contacto", "secundario", async () => {
            const t = await pedir("Anotar contacto", "Que hablaron", "", { maxlength: 300 });
            if (t) { const act = buscar("clientes", id); await guardar({ clientes: [{ ...act, interacciones: [...(act.interacciones || []), { fecha: ahoraISO(), texto: t }] }] }); refrescar(); }
          }),
          boton("Programar recordatorio", "secundario", () => formulario({
            titulo: "Recordatorio", ancho: "chica", campos: [campo("Fecha", entrada("fecha", c.seguimiento?.fecha || fechaLocal(), { type: "date", required: true })), campo("Para que", entrada("texto", c.seguimiento?.texto, { required: true, placeholder: "Avisarle que llego su cover" }))],
            async alGuardar(d) { await guardar({ clientes: [{ ...buscar("clientes", id), seguimiento: d }] }); refrescar(); },
          })),
          c.seguimiento?.fecha && boton("Marcar hecho", "secundario", async () => {
            const act = buscar("clientes", id);
            await guardar({ clientes: [{ ...act, seguimiento: null, interacciones: [...(act.interacciones || []), { fecha: ahoraISO(), texto: "Hecho: " + act.seguimiento.texto }] }] });
            refrescar();
          }))),
      puede("reparaciones") && h("h2", null, "Reparaciones"), puede("reparaciones") && listaOrdenes, puede("ventas") && h("h2", null, "Compras"), puede("ventas") && listaVentas);
  };
  pintar();
  return pintar;
}
