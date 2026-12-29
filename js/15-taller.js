// ===== 15. TALLER: control de calidad, diagnosticos rapidos, otros talleres, donantes, garantias y pedidos especiales =====

// ----- Control de calidad: una lista de pruebas segun el servicio (se cambia en Ajustes) -----
function pruebasCalidad(o) {
  const de = (servicio) => cfg.calidad.find((c) => c.servicio === servicio) || cfg.calidad.find((c) => c.servicio === "Otros");
  return [...new Set(trabajosOrden(o).flatMap((t) => de(t.servicio)?.pruebas || []))];
}
const calidadCompleta = (o) => pruebasCalidad(o).every((p) => o.calidad?.pruebas?.[p]);
function hacerCalidad(o, luego) {
  const pruebas = pruebasCalidad(o);
  if (pruebas.length === 0) return avisar("No hay pruebas para este servicio. Agregalas en Ajustes, Garantias y taller.");
  formulario({
    titulo: "Control de calidad de " + folio(o), guardar: "Guardar pruebas",
    campos: [h("p", { clase: "nota" }, "Prueba el equipo y marca como quedo cada cosa."),
      h("div", { clase: "pruebas" }, pruebas.map((p, n) => h("label", { clase: "prueba" }, h("span", null, p), lista("cal" + n, [["", "Elige"], ...RESULTADOS.slice(1)], o.calidad?.pruebas?.[p] || "", { required: true })))),
      boton("Todo bien", "secundario", (ev) => { for (const s of ev.currentTarget.closest("form").querySelectorAll("select")) if (!s.value) s.value = "ok"; })],
    async alGuardar(d) {
      const valores = Object.fromEntries(pruebas.map((p, n) => [p, d["cal" + n]]));
      const malas = pruebas.filter((p) => valores[p] === "mal");
      await guardar({ ordenes: [conHistorial(buscar("ordenes", o.id), "Control de calidad: " + (malas.length ? "fallo " + malas.join(", ") : "todo bien"), { calidad: { pruebas: valores, fecha: ahoraISO(), usuario: usuarioNombre() } })] });
      refrescar();
      if (luego) setTimeout(luego);
    },
  });
}

// ----- Diagnosticos rapidos: pasos de medicion y piezas sospechosas por marca y falla -----
// Los que trae la app tienen id fijo: al editarlos o quitarlos se guarda uno con el mismo id
const PLANTILLAS_BASE = [
  { id: "base-iphone-carga", marca: "Apple", falla: "No carga", servicio: "Puerto de carga", pasos: ["Probar con otro cable y otro cargador", "Limpiar el puerto y revisar pines con lupa", "Medir el voltaje que entra por USB (cerca de 5 V)", "Ver el consumo con un medidor USB", "Medir el voltaje de la bateria (normal entre 3.7 y 4.3 V)", "Probar con otro flex de carga", "Probar con otra bateria", "Si sigue igual, revisar en la placa el circuito de carga"], piezas: ["Flex de carga", "Bateria", "IC de carga"] },
  { id: "base-android-carga", marca: "Android", falla: "No carga", servicio: "Puerto de carga", pasos: ["Probar con otro cable y otro cargador", "Limpiar el puerto y ver si tiene juego", "Ver el consumo con un medidor USB", "Medir el voltaje que llega a la placa", "Medir el voltaje de la bateria", "Probar con otra placa o flex de carga", "Probar con otra bateria"], piezas: ["Pin o placa de carga", "Flex principal", "Bateria", "IC de carga"] },
  { id: "base-android-reinicio", marca: "Android", falla: "Se reinicia solo", servicio: "Software", pasos: ["Quitar SIM y memoria, y probar", "Entrar en modo seguro para descartar una aplicacion", "Revisar que el boton de encendido no este pegado", "Medir la bateria y probar con otra", "Probar con fuente y ver el consumo", "Revisar señales de humedad en la placa", "Avisar al cliente y reinstalar el software (borra los datos)"], piezas: ["Bateria", "Flex de encendido", "Memoria o placa"] },
  { id: "base-iphone-reinicio", marca: "Apple", falla: "Se reinicia solo", servicio: "Placa", pasos: ["Ver cada cuantos minutos se reinicia", "Leer el registro de fallas en Ajustes, Privacidad, Analisis", "Probar con otra bateria", "Desconectar el flex de carga y probar", "Desconectar camaras y sensores uno por uno", "Restaurar el software (avisar que se pueden perder los datos)"], piezas: ["Flex de carga", "Bateria", "Flex de encendido", "Sensor o camara"] },
  { id: "base-no-enciende", marca: "", falla: "No enciende", servicio: "Placa", pasos: ["Cargar 30 minutos con un cargador bueno", "Forzar el reinicio", "Ver si vibra o suena: puede ser solo la pantalla", "Medir el voltaje de la bateria", "Probar con fuente: ver el consumo antes y despues de encender", "Buscar un corto en la linea de la bateria", "Buscar la pieza que calienta"], piezas: ["Bateria", "Pantalla", "Flex de encendido", "IC de energia"] },
  { id: "base-sin-imagen", marca: "", falla: "Enciende sin imagen", servicio: "Cambio de pantalla", pasos: ["Llamarlo para ver si suena o vibra", "Desconectar y conectar otra vez la pantalla", "Revisar el conector de la pantalla con lupa", "Probar con otra pantalla", "Medir las lineas de la pantalla en la placa"], piezas: ["Pantalla", "Conector FPC", "Filtros de la pantalla"] },
  { id: "base-sin-senal", marca: "", falla: "Sin señal", servicio: "Placa", pasos: ["Probar con otra SIM", "Ver con *#06# si aparece el IMEI", "Consultar si tiene reporte o bloqueo de red", "Restablecer los ajustes de red", "Revisar los cables y contactos de antena", "Revisar golpes o humedad en la zona de señal"], piezas: ["Antena", "Lector de SIM", "Flex principal", "IC de señal"] },
  { id: "base-mojado", marca: "", falla: "Se mojo", servicio: "Placa", pasos: ["No cargarlo ni encenderlo", "Desarmar y desconectar la bateria", "Limpiar la placa con alcohol isopropilico", "Revisar oxido en los conectores", "Medir si hay corto en la linea de la bateria", "Secar bien y probar con fuente", "Avisar al cliente que puede fallar despues"], piezas: ["Bateria", "Flex de carga", "Pantalla", "Conectores FPC"] },
  { id: "base-audio", marca: "", falla: "No se escucha o no lo oyen", servicio: "Otros", pasos: ["Limpiar las rejillas", "Grabar una nota de voz y escucharla", "Probar la llamada en altavoz", "Probar con audifonos", "Quitar cover y protector y repetir", "Probar con otra bocina o microfono"], piezas: ["Bocina", "Auricular", "Microfono o flex de carga"] },
];
const plantillasDiag = () => [...PLANTILLAS_BASE.map((p) => buscar("plantillas", p.id) || p), ...db.plantillas.filter((p) => !PLANTILLAS_BASE.some((b) => b.id === p.id))].filter((p) => !p.oculta)
  .sort((a, b) => a.falla.localeCompare(b.falla, "es") || (a.marca || "").localeCompare(b.marca || "", "es"));
const nombrePlantilla = (p) => p.falla + (p.marca ? " (" + p.marca + ")" : "");
// Las que mas se parecen a la marca y la falla del equipo van primero
function plantillasPara(o) {
  const marcaDe = simple(o.marca), palabras = new Set(palabrasFalla(o.falla).concat(simple(o.falla).split(/\s+/)));
  const puntos = (p) => (p.marca && simple(p.marca) === marcaDe ? 3 : p.marca === "Android" && marcaDe && marcaDe !== "apple" ? 2 : p.marca ? -2 : 0) +
    simple(p.falla).split(/\s+/).filter((x) => x.length > 3 && palabras.has(x)).length * 2 + (trabajosOrden(o).some((t) => t.servicio === p.servicio) ? 1 : 0);
  return plantillasDiag().map((p) => [p, puntos(p)]).sort((a, b) => b[1] - a[1]).map(([p]) => p);
}

function verPlantillas() {
  const caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja, plantillasDiag(), (p) => h("div", { clase: "renglon" }, h("span", null, nombrePlantilla(p), h("small", null, p.pasos.length + " pasos. Revisar: " + p.piezas.join(", "))), boton("Editar", "secundario", () => editarPlantilla(p, pintar))), "Sin diagnosticos.");
  pintar();
  ventana({ titulo: "Diagnosticos rapidos", ancho: "media", cuerpo: [h("p", { clase: "nota" }, "Pasos ya escritos para las fallas mas comunes. Se usan dentro de cada orden, en Diagnostico."), boton("+ Nuevo diagnostico", "", () => editarPlantilla(null, pintar)), caja] });
}
function editarPlantilla(p, alCambiar) {
  const f = formulario({
    titulo: p ? "Editar diagnostico" : "Nuevo diagnostico",
    campos: [dos(campo("Falla", entrada("falla", p?.falla, { required: true, placeholder: "No carga" })), campo("Marca", entrada("marca", p?.marca, { placeholder: "Vacio: cualquiera" }))),
      campo("Servicio", lista("servicio", [...new Set([...cfg.servicios, p?.servicio].filter(Boolean))], p?.servicio)), campo("Pasos, uno por linea", area("pasos", p?.pasos.join("\n"), { required: true, rows: 8 })), campo("Piezas sospechosas", entrada("piezas", p?.piezas.join(", "), { maxlength: 300 }), "Separadas por coma.")],
    extra: p && boton("Quitar", "secundario peligro", async () => {
      if (!(await confirmar('Quitar "' + nombrePlantilla(p) + '"?', "Quitar", true))) return;
      if (PLANTILLAS_BASE.some((b) => b.id === p.id)) await guardar({ plantillas: [{ ...p, oculta: true }] }); else await guardar({}, { plantillas: [p.id] });
      f.cerrar(); alCambiar();
    }),
    async alGuardar(d) {
      await guardar({ plantillas: [{ ...(p || { id: nuevoId() }), falla: d.falla, marca: d.marca, servicio: d.servicio, pasos: d.pasos.split("\n").map((x) => x.trim()).filter(Boolean), piezas: separarComas(d.piezas) }] });
      alCambiar();
    },
  });
}

function zonaDiagnostico(o) {
  const abierta = enTaller(o), dx = o.diagnostico;
  if (!abierta && !dx) return null;
  const poner = async (diagnostico, texto) => { const act = buscar("ordenes", o.id); await guardar({ ordenes: [texto ? conHistorial(act, texto, { diagnostico }) : { ...act, diagnostico }] }); refrescar(); };
  const usar = async () => {
    const todas = plantillasPara(o), cual = lista("cual", todas.map((p) => [p.id, nombrePlantilla(p)]), todas[0]?.id);
    const id = await preguntar("Diagnostico rapido", campo("Que le pasa?", cual, "Primero salen los que mas se parecen a este equipo."), [["Usar", "", () => cual.value], ["Cancelar", "secundario", null]]);
    const p = id && todas.find((x) => x.id === id);
    if (p) poner({ nombre: nombrePlantilla(p), pasos: p.pasos.map((texto) => ({ texto, hecho: false, nota: "" })), piezas: p.piezas, conclusion: dx?.conclusion || "" }, "Diagnostico rapido: " + nombrePlantilla(p));
  };
  return h("section", { clase: "ficha" }, h("h3", null, "Diagnostico"),
    !dx && h("p", { clase: "nota" }, "Carga los pasos de medicion y las piezas sospechosas para esta falla."),
    dx && [h("strong", null, dx.nombre), dx.piezas.length > 0 && h("p", { clase: "pastillas" }, "Piezas sospechosas: ", dx.piezas.map((p) => pastilla(p, "ambar"))),
      h("div", { clase: "pasos-dx" }, dx.pasos.map((p, n) => h("div", null, marca("paso" + n, p.texto, p.hecho, { disabled: !abierta, onchange: (ev) => poner({ ...dx, pasos: dx.pasos.map((x, i) => (i === n ? { ...x, hecho: ev.target.checked } : x)) }) }),
        abierta ? h("input", { type: "text", value: p.nota, maxlength: 80, placeholder: "Resultado", "aria-label": "Resultado: " + p.texto, onchange: (ev) => poner({ ...dx, pasos: dx.pasos.map((x, i) => (i === n ? { ...x, nota: ev.target.value.trim(), hecho: true } : x)) }) }) : p.nota && h("small", null, p.nota)))),
      dx.conclusion && h("p", { clase: "comentario" }, dx.conclusion)],
    abierta && h("div", { clase: "acciones" }, boton(dx ? "Usar otro" : "Usar diagnostico rapido", "secundario", usar),
      dx && boton("Escribir conclusion", "secundario", async () => { const t = await pedir("Conclusion", "Que tiene el equipo", dx.conclusion, { maxlength: 300 }); if (t !== null) poner({ ...dx, conclusion: t }, t && "Diagnostico: " + t); })));
}

// ----- Trabajos que hace otro taller -----
const ESTADOS_EXTERNO = { fuera: ["En el otro taller", "morado"], volvio: ["Volvio", "verde"], cancelado: ["No se hizo", "gris"] };
function zonaExternos(o) {
  const lista = o.externos || [], abierta = enTaller(o);
  if (lista.length === 0 && !abierta) return null;
  const cambiar = async (x, cambios, texto, extra = {}) => { const act = buscar("ordenes", o.id); await guardar({ ordenes: [conHistorial(act, texto, { externos: act.externos.map((y) => (y.id === x.id ? { ...y, ...cambios } : y)) })], ...extra }); refrescar(); };
  return h("section", { clase: "ficha" }, h("h3", null, "Enviado a otro taller"),
    lista.length === 0 && h("p", { clase: "nota" }, "Si mandas el equipo a otro tecnico (glass, desbloqueo, placa), anotalo aqui para no perderle la pista."),
    lista.map((x) => h("div", { clase: "externo" }, h("div", { clase: "ficha-cabeza" }, h("strong", null, x.trabajo), pastilla(...ESTADOS_EXTERNO[x.estado])),
      h("small", null, x.tecnico + (x.telefono ? ", " + x.telefono : "") + ". Salio " + formatoDia(x.salida) + (x.estado === "fuera" ? " (hace " + plural(Math.max(0, diasDesde(x.salida + "T12:00:00")), "dia", "dias") + ")" : x.regreso ? ", volvio " + formatoDia(x.regreso) : "")),
      h("p", null, "Cobra " + moneda(x.costo) + " ", x.estado !== "cancelado" && pastilla(x.pagado ? "Pagado" : "Sin pagar", x.pagado ? "verde" : "ambar")),
      h("div", { clase: "acciones" },
        x.estado === "fuera" && boton("Ya volvio", "", () => cambiar(x, { estado: "volvio", regreso: fechaLocal() }, "Volvio de " + x.tecnico + ": " + x.trabajo)),
        x.estado === "fuera" && x.telefono && boton("Preguntar", "verde", () => abrirWhatsApp(x.telefono, "Hola, le escribimos de " + cfg.negocio.nombre + ". Como va el " + equipoTexto(o) + " (" + folio(o) + ")? Trabajo: " + x.trabajo + "."), "whatsapp"),
        x.estado !== "cancelado" && !x.pagado && x.costo > 0 && boton("Pagar", "secundario", async () => {
          const como = await elegirMetodo("Pagar " + moneda(x.costo) + " a " + x.tecnico, "Sale del dinero de reparaciones.");
          if (como) cambiar(x, { pagado: ahoraISO() }, "Pagado a " + x.tecnico + ": " + moneda(x.costo), { dinero: [anotarDinero("externo", -x.costo, como, x.tecnico + ", " + x.trabajo + " de " + folio(o), { ref: o.id })] });
        }),
        abierta && boton("Editar", "secundario", () => editarExterno(o, x)),
        x.estado === "fuera" && !x.pagado && boton("No se hizo", "secundario peligro", () => cambiar(x, { estado: "cancelado", regreso: fechaLocal() }, "No se hizo en " + x.tecnico + ": " + x.trabajo))))),
    abierta && boton("+ Enviar a otro taller", "secundario", () => editarExterno(o)));
}
function editarExterno(o, x) {
  const conocidos = new Map(db.ordenes.flatMap((y) => y.externos || []).map((y) => [y.tecnico, y.telefono]));
  const tel = entrada("telefono", x?.telefono, { type: "tel", maxlength: 30 });
  const quien = entrada("tecnico", x?.tecnico, { required: true, list: "talleres", maxlength: 60 });
  quien.addEventListener("change", () => { if (!tel.value && conocidos.get(quien.value)) tel.value = conocidos.get(quien.value); });
  formulario({
    titulo: x ? "Editar envio" : "Enviar " + equipoTexto(o) + " a otro taller", guardar: x ? "Guardar" : "Registrar envio",
    campos: [campo("Que le van a hacer", entrada("trabajo", x?.trabajo, { required: true, placeholder: "Cambio de glass, desbloqueo, placa" })), dos(campo("Tecnico o taller", quien), campo("Telefono", tel)), h("datalist", { id: "talleres" }, [...conocidos.keys()].map((n) => h("option", { value: n }))),
      dos(campo("Fecha de salida", entrada("salida", x?.salida || fechaLocal(), { type: "date", required: true })), campo("Cuanto te cobra", entradaDinero("costo", x?.costo ?? "", { required: true, disabled: !!x?.pagado }), "Cuenta como costo de la reparacion.")), campo("Nota", entrada("nota", x?.nota, { placeholder: "Con SIM, sin bandeja..." }))],
    async alGuardar(d) {
      const act = buscar("ordenes", o.id), y = { ...(x || { id: nuevoId(), estado: "fuera" }), trabajo: d.trabajo, tecnico: d.tecnico, telefono: d.telefono, salida: d.salida, costo: x?.pagado ? x.costo : r2(numero(d.costo)), nota: d.nota };
      await guardar({ ordenes: [conHistorial(act, (x ? "Envio editado: " : "Enviado a ") + y.tecnico + ", " + y.trabajo + " por " + moneda(y.costo), { externos: x ? act.externos.map((z) => (z.id === x.id ? { ...z, ...y } : z)) : [...(act.externos || []), y] })] });
      refrescar();
    },
  });
}

// ----- Equipos donantes: telefonos y placas muertas de donde se sacan piezas -----
const PARTES_DONANTE = ["Pantalla", "Bateria", "Camara trasera", "Camara frontal", "Bocina", "Auricular", "Microfono", "Pin de carga", "Botones", "Antenas", "Vibrador", "Tapa o marco", "Conectores FPC", "Blindajes", "IC de carga", "IC de energia", "IC de audio", "IC de señal", "Lector de SIM"];
const ESTADOS_PARTE = { disponible: ["Disponible", "verde"], sacada: ["Ya se saco", "gris"], mala: ["No sirve", "rojo"] };
const quedanPartes = (d) => d.partes.filter((p) => p.estado === "disponible");
const filtroDonantes = { texto: "", ver: "con" };

VISTAS.donantes = {
  titulo: "Donantes", ico: "placa", permiso: ["reparaciones", "editar"],
  dibujar(cont) {
    const f = filtroDonantes;
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por equipo o pieza: A32, IC de carga", "aria-label": "Buscar donante" });
    const caja = h("div", { clase: "rejilla" });
    const pintar = () => listaPorPartes(caja, db.donantes.filter((d) => !d.prueba && (f.ver === "todos" || (quedanPartes(d).length > 0) === (f.ver === "con")) && coincide(f.texto, d.nombre, d.modelos || "", ...quedanPartes(d).map((p) => p.nombre))).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), (d) =>
      h("article", { clase: "ficha" }, h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, d.nombre), h("small", null, [d.codigo, d.lugar && "Esta en " + d.lugar, formatoDia(d.fecha), puede("costos") && d.costo > 0 && "Costo " + moneda(d.costo)].filter(Boolean).join(". "))), pastilla(quedanPartes(d).length + " de " + d.partes.length, quedanPartes(d).length ? "verde" : "gris")),
        d.nota && h("p", { clase: "comentario" }, d.nota),
        h("div", { clase: "partes" }, d.partes.map((p) => h("button", { type: "button", clase: "parte " + ESTADOS_PARTE[p.estado][1], title: p.detalle || "", onclick: () => tocarParte(d, p) }, p.nombre + (p.estado === "disponible" ? "" : " (" + ESTADOS_PARTE[p.estado][0].toLowerCase() + ")")))),
        h("div", { clase: "acciones" }, boton("Historial", "secundario", () => historialDonante(d)), boton("Editar", "secundario", () => editarDonante(d)))),
      !db.donantes.some((d) => !d.prueba) ? "Todavia no hay donantes. Registra un telefono o placa muerta y marca que piezas trae." : "Ningun donante coincide.");
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Nuevo donante", "", () => editarDonante())), pestanas([["con", "Con piezas"], ["sin", "Sin piezas"], ["todos", "Todos"]], f.ver, (v) => { f.ver = v; pintar(); }),
      h("div", { clase: "buscar" }, texto), h("p", { clase: "nota" }, "Toca una pieza para anotar que la sacaste, usarla en una reparacion o pasarla al inventario."), caja);
    pintar();
    return pintar;
  },
};

function editarDonante(d) {
  const veCosto = !d || puede("costos") || puede("compras");
  const f = formulario({
    titulo: d ? "Editar donante" : "Nuevo donante", ancho: "media",
    campos: [dos(campo("Equipo o placa", entrada("nombre", d?.nombre, { required: true, placeholder: "Samsung A32, placa iPhone 11" })), campo("IMEI o codigo", entrada("codigo", d?.codigo, { maxlength: 40 }))),
      dos(campo("Donde esta guardado", entrada("lugar", d?.lugar, { placeholder: "Caja 3" })), veCosto && campo("Cuanto costo", entradaDinero("costo", d?.costo ?? ""))),
      !d && marca("gasto", "Anotar la compra como gasto del taller", true), !d && campo("Se pago con", lista("metodo", metodos())),
      h("fieldset", null, h("legend", null, d ? "Agregar piezas" : "Que piezas trae buenas"), h("div", { clase: "marcas" }, PARTES_DONANTE.filter((p) => !d?.partes.some((x) => x.nombre === p)).map((p) => marca("parte" + PARTES_DONANTE.indexOf(p), p, false))),
        campo("Otras", entrada("otras", "", { placeholder: "IC de WiFi, sensor de huella" }), "Separadas por coma.")),
      campo("Nota", entrada("nota", d?.nota, { placeholder: "Mojado, sin pantalla" }))],
    extra: d && puede("editar") && boton("Eliminar", "secundario peligro", async () => { if (await confirmar('Eliminar "' + d.nombre + '" y su historial de piezas?', "Eliminar", true)) { await guardar({}, { donantes: [d.id] }); refrescar(); f.cerrar(); } }),
    async alGuardar(x) {
      const nuevas = [...PARTES_DONANTE.filter((_, n) => x["parte" + n]), ...separarComas(x.otras)].map((nombre) => ({ id: nuevoId() + Math.random().toString(36).slice(2, 5), nombre, estado: "disponible" }));
      const actual = d && buscar("donantes", d.id), partes = [...(actual?.partes || []), ...nuevas];
      if (partes.length === 0) { await avisar("Marca al menos una pieza que se le pueda sacar."); return false; }
      const costo = r2(numero(x.costo));
      await guardar({ donantes: [{ ...(actual || { id: nuevoId(), fecha: ahoraISO() }), nombre: x.nombre, codigo: x.codigo, lugar: x.lugar, nota: x.nota, ...(veCosto && { costo }), partes }],
        ...(!d && x.gasto && costo > 0 && { dinero: [anotarDinero("gasto", -costo, x.metodo, "Donante: " + x.nombre, { categoria: "Donantes", area: "reparaciones" })] }) });
      refrescar();
    },
  });
}
const conParte = (d, parteId, cambios) => ({ ...d, partes: d.partes.map((p) => (p.id === parteId ? { ...p, ...cambios } : p)) });
const historialDonante = (d) => { const s = d.partes.filter((p) => p.estado !== "disponible"); return ventana({ titulo: "Piezas que ya salieron de " + d.nombre, ancho: "chica", cuerpo: s.length ? h("ol", { clase: "historial" }, s.map((p) => h("li", null, p.nombre + ": " + (p.detalle || ESTADOS_PARTE[p.estado][0]), h("small", null, [p.fecha && formatoFecha(p.fecha), p.usuario].filter(Boolean).join(", "))))) : h("p", { clase: "vacio" }, "Todavia no se le ha sacado nada.") }); };

async function tocarParte(d, p) {
  d = buscar("donantes", d.id);
  const mover = async (estado, detalle, extra = {}) => { await guardar({ donantes: [conParte(d, p.id, { estado, detalle, fecha: ahoraISO(), usuario: usuarioNombre() })], ...extra }); refrescar(); };
  if (p.estado !== "disponible") {
    if (p.ordenId || p.articuloId) return avisar(p.nombre + ": " + p.detalle + "." + (p.ordenId ? " Para devolverla, quitala de esa orden." : ""));
    return (await confirmar(p.nombre + ": " + (p.detalle || ESTADOS_PARTE[p.estado][0]) + ".\nVolver a marcarla como disponible?", "Disponible")) && mover("disponible", "");
  }
  const que = await preguntar(p.nombre + " de " + d.nombre, h("p", { clase: "texto" }, "Que paso con esta pieza?"), [...(puede("reparaciones") ? [["Usarla en una reparacion", "", "orden"]] : []), ...(puede("editar") ? [["Pasarla al inventario de piezas", "secundario", "inventario"]] : []), ["No se si sirve: dejarla por probar", "secundario", "probar"],
    ["Solo anotar que se saco", "secundario", "sacada"], ["No sirve", "secundario peligro", "mala"], ["Cancelar", "secundario", null]]);
  if (que === "sacada" || que === "mala") { const t = await pedir(que === "mala" ? "No sirve" : "Se saco", "Nota", "", { maxlength: 120 }); if (t !== null) mover(que, t); }
  if (que === "inventario") parteAlInventario(d, p);
  if (que === "probar") editarPrueba(null, { origen: "donante", nombre: p.nombre + " " + d.nombre, costo: 0, nota: "Donante " + d.nombre, lugar: d.lugar || "" },
    () => { const x = buscar("donantes", d.id); return x?.partes.find((y) => y.id === p.id)?.estado === "disponible" ? conParte(x, p.id, { estado: "sacada", detalle: "Paso a Piezas por probar", fecha: ahoraISO(), usuario: usuarioNombre() }) : null; });
  if (que === "orden") {
    const abiertas = db.ordenes.filter(enTaller).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
    if (abiertas.length === 0) return avisar("No hay equipos en el taller.");
    const cual = lista("cual", abiertas.map((o) => [o.id, folio(o) + " " + equipoTexto(o) + ", " + o.cliente]));
    const id = await preguntar("En que reparacion?", campo("Orden", cual), [["Usar", "", () => cual.value], ["Cancelar", "secundario", null]]);
    if (id) ponerDeDonante(buscar("ordenes", id), d, p);
  }
}
// Entra al inventario sin costo: el donante ya se anoto como gasto
function parteAlInventario(d, p) {
  const existe = lista("articulo", [["", "Crear una pieza nueva"], ...db.articulos.filter((a) => a.inventario === "piezas" && !a.porImei).sort(porNombre).map((a) => [a.id, nombreCompleto(a) + " (" + a.cantidad + ")"])]);
  const nueva = h("div", { clase: "campo" }, campo("Nombre", entrada("nombre", p.nombre + " " + d.nombre, { maxlength: 80 })), dos(campo("Categoria", lista("categoria", cfg.categorias.piezas, cfg.categorias.piezas.includes("Otros") ? "Otros" : undefined)), campo(nombrePrecio("piezas"), entradaDinero("precio", ""))));
  existe.addEventListener("change", () => { nueva.hidden = !!existe.value; });
  formulario({
    titulo: p.nombre + " al inventario", ancho: "chica", campos: [campo("Donde se suma", existe), nueva, h("p", { clase: "nota" }, "Entra con costo $0.00, porque la compra del donante ya cuenta como gasto.")],
    async alGuardar(x) {
      let a = x.articulo && buscar("articulos", x.articulo), cambios;
      if (a) { const m = moverStock([{ id: a.id, cantidad: 1, costo: a.cantidad > 0 ? r2((a.costo * a.cantidad) / (a.cantidad + 1)) : 0 }], "De donante " + d.nombre); cambios = { articulos: m.articulos, movimientos: m.movimientos }; }
      else {
        if (!x.nombre) { await avisar("Escribe el nombre de la pieza."); return false; }
        a = normalizar({ id: nuevoId(), sku: nuevoSku(), nombre: x.nombre, inventario: "piezas", categoria: x.categoria, precio: r2(numero(x.precio)), costo: 0, cantidad: 1, condicion: "recuperada", origen: "Donante " + d.nombre });
        if (articuloIgual(a)) { await avisar('"' + a.nombre + '" ya existe como pieza recuperada. Eligela arriba, en Donde se suma.'); return false; }
        cambios = { articulos: [a], movimientos: [{ id: nuevoId(), fecha: ahoraISO(), articuloId: a.id, nombre: nombreCompleto(a), cambio: 1, queda: 1, motivo: "De donante " + d.nombre, usuario: usuarioNombre() }] };
      }
      await guardar({ ...cambios, donantes: [conParte(buscar("donantes", d.id), p.id, { estado: "sacada", detalle: "Paso al inventario: " + nombreCompleto(a), articuloId: a.id, fecha: ahoraISO(), usuario: usuarioNombre() })] });
      refrescar();
    },
  });
}
async function usarDonante(o) {
  const opciones = db.donantes.filter((d) => !d.prueba).flatMap((d) => quedanPartes(d).map((p) => ({ d, p }))).sort((a, b) => (simple(b.d.nombre).includes(simple(o.modelo)) ? 1 : 0) - (simple(a.d.nombre).includes(simple(o.modelo)) ? 1 : 0) || a.d.nombre.localeCompare(b.d.nombre, "es"));
  if (opciones.length === 0) return avisar("No hay donantes con piezas disponibles. Registralos en Donantes.");
  const texto = h("input", { type: "search", placeholder: "Buscar pieza o equipo", "aria-label": "Buscar pieza" }), caja = h("div", { clase: "lista" });
  const pintar = () => listaPorPartes(caja, opciones.filter(({ d, p }) => coincide(texto.value, d.nombre, p.nombre)), ({ d, p }) => h("button", { type: "button", clase: "fila-elegir", onclick: () => { v.cerrar(); ponerDeDonante(o, d, p); } }, h("span", null, h("strong", null, p.nombre), h("small", null, d.nombre + (d.lugar ? ", " + d.lugar : "")))), "Ninguna pieza coincide.", 25);
  texto.addEventListener("input", esperar(pintar));
  const v = ventana({ titulo: "Pieza de un donante", cuerpo: [texto, caja] });
  pintar();
}
async function ponerDeDonante(o, d, p) {
  const orden = buscar("ordenes", o.id), donante = buscar("donantes", d.id);
  if (donante?.partes.find((x) => x.id === p.id)?.estado !== "disponible") return avisar("Esa pieza ya no esta disponible.");
  await guardar({ donantes: [conParte(donante, p.id, { estado: "sacada", detalle: "Usada en " + folio(orden), ordenId: orden.id, fecha: ahoraISO(), usuario: usuarioNombre() })],
    ordenes: [conHistorial(orden, "Pieza usada: " + p.nombre + " del donante " + d.nombre, { piezas: [...orden.piezas, { id: "", nombre: p.nombre + " (donante " + d.nombre + ")", cantidad: 1, costo: 0, donanteId: d.id, parteId: p.id }] })] });
  refrescar();
  mostrarAviso("Pieza puesta en " + folio(orden));
}
// Las piezas de una orden que salieron de donantes vuelven a quedar disponibles
function devolverADonantes(piezas, estado = "disponible") {
  const nuevos = new Map();
  for (const p of piezas) { const d = p.donanteId && (nuevos.get(p.donanteId) || buscar("donantes", p.donanteId)); if (d) nuevos.set(d.id, conParte(d, p.parteId, { estado, detalle: estado === "mala" ? "Se saco y no sirvio" : "", ordenId: "", fecha: ahoraISO(), usuario: usuarioNombre() })); }
  return [...nuevos.values()];
}
async function quitarDeDonante(o, n, buena) {
  const p = o.piezas[n];
  await guardar({ donantes: devolverADonantes([p], buena ? "disponible" : "mala"), ordenes: [conHistorial(o, "Pieza quitada: " + p.nombre + (buena ? ", vuelve al donante" : ", no sirvio"), { piezas: o.piezas.filter((_, i) => i !== n) })] });
  refrescar();
}

// ----- Pedido especial: comprar una pieza para una reparacion concreta -----
async function pedidoEspecial(o) {
  if (db.proveedores.length === 0) { await avisar("Primero agrega un proveedor en Compras."); return editarProveedor(); }
  editarCompra(null, [], { ordenId: o.id });
}

// ----- Garantias: reparaciones, ventas y las que da el proveedor -----
const garantiasOrden = (o) => trabajosOrden(o).filter((t) => t.garantiaDias > 0).map((t) => ({ t, hasta: o.estado === "entregado" && o.fechaEntrega ? sumarDias(o.fechaEntrega, t.garantiaDias) : null }));
// Orden nueva por garantia: sin precio, con los mismos trabajos
const reclamarGarantia = (o) => editarOrden(null, { cliente: o.cliente, telefono: o.telefono, marca: o.marca, modelo: o.modelo, imei: o.imei, color: o.color, tecnico: o.tecnico, garantiaDe: o.id, aprobado: true, urgente: true,
  trabajos: trabajosOrden(o).map((t) => ({ servicio: t.servicio, falla: t.falla, precio: 0, garantiaDias: t.garantiaDias })) });

const filtroGarantias = { cara: "", texto: "", ver: "vigentes" };
function listaGarantias(cara) {
  if (cara === "ordenes") return db.ordenes.filter((o) => o.estado === "entregado").flatMap((o) => garantiasOrden(o).filter((g) => g.hasta).map(({ t, hasta }) => ({ numero: folio(o), quien: o.cliente, que: equipoTexto(o) + ": " + t.servicio, buscar: [o.imei, t.falla, o.telefono].join(" "), desde: o.fechaEntrega, hasta,
    cubre: o.garantiaCubre || cfg.recibo.cubre, editar: () => editarGarantiaOrden(o), ir: "#/reparaciones/" + o.id, reclamar: () => reclamarGarantia(o), piezas: o.piezas.filter((p) => p.lote?.hasta) })));
  if (cara === "ventas") return db.ventas.filter((v) => !v.anulada).flatMap((v) => v.items.filter((i) => i.garantiaDias > 0 && i.cantidad > (i.devueltas || 0)).map((i) => ({ numero: v.numero ? "Factura " + numeroFactura(v) : "Venta", quien: v.cliente || "Sin nombre", que: i.nombre, buscar: (i.imeis || []).join(" "), desde: v.fecha, hasta: garantiaHasta(v, i),
    cubre: cfg.recibo.garantiaVenta, editar: () => editarGarantiaVenta(v), reclamar: puede("ventas") && (() => devolver(v)), ver: () => verReciboVenta(v) })));
  return db.compras.filter((c) => c.estado === "recibida").flatMap((c) => c.items.filter((i) => i.garantiaDias > 0).map((i) => ({ numero: numeroCompra(c), quien: c.proveedor || "Proveedor", que: i.cantidad + " x " + i.nombre, buscar: "", desde: i.garantiaDesde || c.fechaRecibida, hasta: sumarDias(i.garantiaDesde || c.fechaRecibida, i.garantiaDias),
    cubre: "", telefono: buscar("proveedores", c.proveedorId)?.telefono })));
}
VISTAS.garantias = {
  titulo: "Garantias", ico: "escudo", permiso: ["reparaciones", "ventas", "compras"],
  dibujar(cont) {
    const f = filtroGarantias;
    const caras = [puede("reparaciones") && ["ordenes", "Reparaciones"], puede("ventas") && ["ventas", "Ventas"], puede("compras") && ["compras", "Del proveedor"]].filter(Boolean);
    if (!caras.some(([c]) => c === f.cara)) f.cara = caras[0][0];
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por orden, factura, cliente o IMEI", "aria-label": "Buscar garantia" });
    const caja = h("div", { clase: "rejilla" });
    const pintar = () => {
      const ahora = Date.now(), quedan = (g) => Math.ceil((Date.parse(g.hasta) - ahora) / DIA);
      const filas = listaGarantias(f.cara).filter((g) => (f.texto ? true : f.ver === "vigentes" ? quedan(g) > 0 : f.ver === "pronto" ? quedan(g) > 0 && quedan(g) <= 7 : quedan(g) <= 0) && coincide(f.texto, g.numero, g.quien, g.que, g.buscar)).sort((a, b) => (f.ver === "vencidas" ? -1 : 1) * (Date.parse(a.hasta) - Date.parse(b.hasta)));
      listaPorPartes(caja, filas, (g) => h("article", { clase: "ficha" },
        h("div", { clase: "ficha-cabeza" }, h("div", null, g.ir ? h("a", { href: g.ir }, h("strong", null, g.numero)) : h("strong", null, g.numero), h("small", null, g.quien)), pastilla(quedan(g) > 0 ? "Quedan " + plural(quedan(g), "dia", "dias") : "Vencida", quedan(g) <= 0 ? "gris" : quedan(g) <= 7 ? "ambar" : "verde")),
        h("p", null, g.que), h("small", null, "Del " + formatoDia(g.desde) + " al " + formatoDia(g.hasta)), g.cubre && h("small", null, g.cubre),
        (g.piezas || []).map((p) => h("small", null, "Pieza " + p.nombre + ": el proveedor " + p.lote.proveedor + " la cubre " + (Date.parse(p.lote.hasta) >= ahora ? "hasta el " : "solo hasta el ") + formatoDia(p.lote.hasta))),
        h("div", { clase: "acciones" }, g.reclamar && quedan(g) > 0 && boton("Usar la garantia", "secundario", g.reclamar), g.ver && boton("Factura", "secundario", g.ver), g.editar && boton("Cambiar dias", "secundario", g.editar), g.telefono && boton("Reclamar", "verde", () => abrirWhatsApp(g.telefono, "Hola, le escribimos de " + cfg.negocio.nombre + ". Queremos reclamar la garantia de: " + g.que + ", comprado el " + formatoDia(g.desde) + "."), "whatsapp"))),
      f.texto ? "Nada coincide con la busqueda." : "No hay garantias aqui.");
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, pestanas(caras, f.cara, (v) => { f.cara = v; pintar(); }), h("div", { clase: "buscar" }, texto), pestanas([["vigentes", "Vigentes"], ["pronto", "Vencen en 7 dias"], ["vencidas", "Vencidas"]], f.ver, (v) => { f.ver = v; pintar(); }), caja);
    pintar();
    return pintar;
  },
};
