// ===== 6. REPARACIONES: ordenes de ingreso, seguimiento, piezas, pagos y entrega =====

const ACCESORIOS = ["Cover", "Protector", "SIM", "Memoria", "Cargador", "Caja", "Lapiz"];
const PRUEBAS = ["Enciende", "Pantalla", "Tactil", "Camara trasera", "Camara frontal", "Microfono", "Altavoz", "Auricular", "Carga", "Señal", "WiFi", "Bluetooth", "Botones", "Huella o rostro", "Bateria"];
const RESULTADOS = [["", "Sin probar"], ["ok", "Bien"], ["mal", "Falla"], ["na", "No aplica"]];
const filtroOrdenes = { ver: "taller", texto: "", tecnico: "" };

const textoOrden = (o) => [folio(o), o.cliente, o.telefono, equipoTexto(o), o.imei, o.falla, o.tecnico].join(" ");
const diasListo = (o) => (o.estado === "listo" && o.fechaListo ? diasDesde(o.fechaListo) : 0);
const atrasada = (o) => enTaller(o) && o.estado !== "listo" && o.fechaPrometida && o.fechaPrometida < fechaLocal();
const enOtroTaller = (o) => (o.externos || []).some((x) => x.estado === "fuera");
const PLAZOS_ABANDONO = [90, 60, 30]; // dias listo sin que lo retiren
const abandono = (o) => PLAZOS_ABANDONO.find((d) => diasListo(o) >= d) || 0;
// Copia de la orden con una linea mas en su historial
const conHistorial = (o, texto, cambios) => ({ ...o, ...cambios, historial: [...(o.historial || []), { fecha: ahoraISO(), texto, usuario: usuarioNombre() }] });
const datosPlantilla = (o) => ({
  cliente: o.cliente, negocio: cfg.negocio.nombre, equipo: equipoTexto(o), folio: folio(o), saldo: moneda(saldoOrden(o)), dias: String(diasListo(o)), estado: estadoOrden(o.estado)[1],
});

// ----- Equipos que vuelven: se reconocen por el IMEI o la serie -----
const PALABRAS_COMUNES = new Set(["telefono", "equipo", "celular", "cliente", "cuando", "tiene", "despues", "siempre", "nunca", "cambio", "problema", "revisar", "falla", "funciona"]);
const palabrasFalla = (t) => simple(t).split(/[^a-z0-9]+/).filter((p) => p.length >= 5 && !PALABRAS_COMUNES.has(p));
// { anteriores, misma }: "misma" es la orden anterior que entro por el mismo servicio o con la misma falla
function reincidencia(o) {
  if (!o.imei) return null;
  const anteriores = db.ordenes.filter((x) => x.id !== o.id && x.imei === o.imei && (!o.fecha || Date.parse(x.fecha) < Date.parse(o.fecha))).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  if (anteriores.length === 0) return null;
  const servicios = new Set(trabajosOrden(o).map((t) => t.servicio).filter((s) => s && s !== "Otros"));
  const palabras = new Set(trabajosOrden(o).flatMap((t) => palabrasFalla(t.falla)));
  return { anteriores, misma: anteriores.find((x) => x.id === o.garantiaDe || trabajosOrden(x).some((t) => servicios.has(t.servicio) || palabrasFalla(t.falla).some((p) => palabras.has(p)))) };
}
// Orden del taller: urgentes, lo que se esta trabajando, lo recien recibido y, al fondo, lo que ya esta listo.
// Dentro de cada grupo va primero lo que volvio por la misma falla y despues lo mas reciente.
const GRUPOS_TALLER = { 4: "Urgentes", 3: "En reparacion, diagnostico o esperando pieza", 2: "Recibidos", 1: "Listos para entregar" };
const grupoTaller = (o) => (!enTaller(o) ? 0 : o.estado === "listo" ? 1 : o.urgente ? 4 : o.estado === "recibido" ? 2 : 3);
const pesoOrden = (o) => grupoTaller(o) + (enTaller(o) && reincidencia(o)?.misma ? 0.5 : 0);

VISTAS.reparaciones = {
  titulo: "Reparaciones", ico: "reparar", permiso: "reparaciones",
  dibujar(cont, id) {
    if (id) return dibujarOrden(cont, id);
    const f = filtroOrdenes;
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por cliente, orden, equipo o IMEI", "aria-label": "Buscar orden" });
    const estados = h("div", { clase: "estados-filtro", role: "group", "aria-label": "Filtrar por estado" });
    const caja = h("div", { clase: "rejilla" });
    const pasa = (o, ver) => (ver === "taller" ? enTaller(o) : ver === "todas" ? true : ver === "atrasadas" ? atrasada(o) : ver === "olvidadas" ? diasListo(o) >= cfg.retiro.recordar : ver === "urgentes" ? enTaller(o) && !!o.urgente : ver === "externos" ? enOtroTaller(o) : ver.startsWith("dias") ? abandono(o) === Number(ver.slice(4)) : o.estado === ver);
    const pintar = () => {
      const cuantas = (ver) => db.ordenes.filter((o) => pasa(o, ver)).length;
      const chip = (ver, nombre, color) => h("button", { type: "button", clase: "chip " + color, "aria-pressed": String(f.ver === ver), onclick: () => { f.ver = ver; pintar(); } }, h("strong", null, String(cuantas(ver))), h("span", null, nombre));
      // Los estados a la vista, sin deslizar; lo que se busca de vez en cuando, en la lista
      const otros = [["atrasadas", "Atrasadas"], ["olvidadas", "Sin retirar"], ...[...PLAZOS_ABANDONO].reverse().map((d) => ["dias" + d, "Listos hace " + d + " dias o mas"]), ["externos", "En otro taller"], ["cancelado", "Cancelados"], ["todas", "Todas las ordenes"]];
      const enOtros = otros.some(([ver]) => ver === f.ver);
      estados.replaceChildren(chip("taller", "En el taller", ""), chip("urgentes", "Urgentes", "rojo"), ...ESTADOS_ORDEN.filter(([e]) => e !== "cancelado").map(([e, n, c]) => chip(e, n, c)),
        lista("otros", [["", "Mas filtros"], ...otros.map(([ver, n]) => [ver, n + " (" + cuantas(ver) + ")"])], enOtros ? f.ver : "", { clase: enOtros ? "elegido" : "", "aria-label": "Mas filtros", onchange: (ev) => { f.ver = ev.target.value || "taller"; pintar(); } }));
      const ordenes = db.ordenes.filter((o) => (f.texto ? true : pasa(o, f.ver)) && coincide(f.texto, textoOrden(o))).map((o) => [o, pesoOrden(o)]).sort(([a, x], [b, y]) => y - x || Date.parse(b.fecha) - Date.parse(a.fecha)).map(([o]) => o);
      const filas = f.ver !== "taller" || f.texto ? ordenes : ordenes.flatMap((o, n) => (n === 0 || grupoTaller(o) !== grupoTaller(ordenes[n - 1]) ? [{ grupo: GRUPOS_TALLER[grupoTaller(o)] + " (" + ordenes.filter((x) => grupoTaller(x) === grupoTaller(o)).length + ")" }, o] : [o]));
      listaPorPartes(caja, filas, (o) => (o.id ? tarjetaOrden(o) : h("h2", { clase: "titulo-grupo" }, o.grupo)),
        db.ordenes.length === 0 ? "Todavia no hay reparaciones. Usa Recibir equipo para registrar la primera." : "No hay ordenes aqui.");
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Recibir equipo", "rojo", () => editarOrden()), boton("Diagnosticos rapidos", "secundario", verPlantillas)), h("div", { clase: "buscar" }, texto), estados, caja);
    pintar();
    return pintar;
  },
};

function tarjetaOrden(o) {
  const e = estadoOrden(o.estado);
  const vuelve = enTaller(o) && reincidencia(o)?.misma;
  return h("a", { clase: "ficha orden borde-" + (vuelve || (o.urgente && enTaller(o)) ? "rojo" : e[2]), href: "#/reparaciones/" + o.id },
    h("div", { clase: "ficha-cabeza" }, h("strong", null, equipoTexto(o)), pastilla(e[1], e[2])),
    h("small", null, folio(o) + ". " + o.cliente + (o.tecnico ? ". Tecnico: " + o.tecnico : "")),
    h("p", null, o.falla),
    (vuelve || (enTaller(o) && (o.urgente || enOtroTaller(o) || faltaDeposito(o) > 0))) && h("p", { clase: "pastillas" }, o.urgente && enTaller(o) && pastilla("URGENTE", "rojo"), vuelve && pastilla("Volvio por la misma falla (" + folio(vuelve) + ")", "rojo"),
      enOtroTaller(o) && pastilla("En otro taller", "morado"), faltaDeposito(o) > 0 && pastilla("Falta deposito de " + moneda(faltaDeposito(o)), "ambar")),
    h("div", { clase: "ficha-pie" }, h("small", null, "Recibido " + formatoDia(o.fecha)),
      atrasada(o) && pastilla("Prometido para el " + formatoDia(o.fechaPrometida), "rojo"),
      diasListo(o) >= cfg.retiro.recordar && pastilla((abandono(o) ? "Abandonado: " : "") + "sin retirar hace " + diasListo(o) + " dias", abandono(o) || diasListo(o) >= cfg.retiro.limite ? "rojo" : "ambar"),
      saldoOrden(o) > 0 && o.precio > 0 && h("b", null, "Debe " + moneda(saldoOrden(o)))));
}

// ----- Patron de desbloqueo: se marca tocando los 9 puntos en orden -----
function campoPatron(valor) {
  let puntos = valor ? valor.split("-") : [];
  const oculto = h("input", { type: "hidden", name: "patron", value: puntos.join("-") });
  const texto = h("small");
  const cuadro = h("div", { clase: "patron" });
  const pintar = () => {
    oculto.value = puntos.join("-");
    texto.textContent = puntos.length ? "Patron: " + puntos.join(" - ") : "Toca los puntos en el orden del patron.";
    [...cuadro.children].forEach((b, n) => {
      const lugar = puntos.indexOf(String(n + 1));
      b.textContent = lugar >= 0 ? String(lugar + 1) : "";
      b.classList.toggle("marcado", lugar >= 0);
    });
  };
  for (let n = 1; n <= 9; n++) cuadro.append(h("button", { type: "button", "aria-label": "Punto " + n, onclick: () => { if (!puntos.includes(String(n))) puntos.push(String(n)); pintar(); } }));
  pintar();
  return h("div", { clase: "campo" }, h("span", null, "Patron (si usa)"), cuadro, texto, boton("Borrar patron", "secundario", () => { puntos = []; pintar(); }), oculto);
}

const camposPruebas = (nombre, valores = {}) => h("div", { clase: "pruebas" }, PRUEBAS.map((p, n) =>
  h("label", { clase: "prueba" }, h("span", null, p), lista(nombre + n, RESULTADOS, valores[p] || ""))));
const leerPruebas = (d, nombre) => Object.fromEntries(PRUEBAS.map((p, n) => [p, d[nombre + n]]).filter(([, v]) => v));
function verPruebas(titulo, valores) {
  const hechas = Object.entries(valores || {});
  return h("div", null, h("h4", null, titulo), hechas.length === 0 ? h("p", { clase: "nota" }, "Sin hacer") : h("p", { clase: "pastillas" }, hechas.map(([p, v]) =>
    pastilla(p + ": " + RESULTADOS.find((r) => r[0] === v)[1].toLowerCase(), v === "ok" ? "verde" : v === "mal" ? "rojo" : "gris"))));
}

// Revisa el ultimo digito del IMEI (regla de Luhn): detecta si se escribio mal
function imeiCorrecto(t) {
  if (!/^\d{15}$/.test(t)) return false;
  return [...t].reduce((s, c, i) => { const n = Number(c) * (i % 2 ? 2 : 1); return s + (n > 9 ? n - 9 : n); }, 0) % 10 === 0;
}

// Fallas del equipo: cada una con su servicio, su precio y su garantia. El precio de la orden es la suma.
function zonaTrabajos(iniciales, alCambiar = () => {}) {
  const filas = [];
  let cuantas = 0;
  const caja = h("div", { clase: "apilado" });
  const total = () => sumar(filas, (f) => numero(f.precio.value));
  const leer = () => filas.map((f) => ({ servicio: f.servicio.value, falla: f.falla.value.trim(), precio: r2(Math.max(0, numero(f.precio.value))), garantiaDias: Math.max(0, Math.round(numero(f.garantia.value))) }));
  const pintar = () => {
    caja.replaceChildren(...filas.map((f, n) => { f.titulo.textContent = "Falla " + (n + 1); f.cabeza.hidden = filas.length === 1; return f.nodo; }));
    alCambiar(total());
  };
  const poner = (t) => {
    const n = cuantas++ || "";
    const f = {
      servicio: lista("servicio" + n, [...new Set([...cfg.servicios, t.servicio].filter(Boolean))], t.servicio || cfg.servicios[0]), falla: area("falla" + n, t.falla, { required: true, rows: 2 }),
      precio: entradaDinero("precio" + n, t.precio || 0, { required: true }), garantia: entradaEntero("garantiaDias" + n, t.garantiaDias ?? cfg.garantias.reparacion), titulo: h("strong"),
    };
    f.cabeza = h("div", { clase: "ficha-cabeza" }, f.titulo, boton("Quitar", "secundario", () => { filas.splice(filas.indexOf(f), 1); pintar(); caja.dispatchEvent(new Event("input", { bubbles: true })); }));
    f.nodo = h("div", { clase: "trabajo" }, f.cabeza, campo("Falla que reporta el cliente", f.falla), h("div", { clase: "fila-2" }, campo("Servicio", f.servicio), campo("Precio al cliente", f.precio)), campo("Garantia (dias)", f.garantia));
    filas.push(f);
  };
  (iniciales.length ? iniciales : [{}]).forEach(poner);
  caja.addEventListener("input", () => alCambiar(total()));
  pintar();
  return { nodo: h("div", { clase: "campo" }, caja, boton("+ Agregar otra falla", "secundario", () => { poner({}); pintar(); filas[filas.length - 1].falla.focus(); })), leer, total };
}
const resumenTrabajos = (trabajos) => ({ trabajos, servicio: trabajos[0].servicio, falla: trabajos.map((t) => t.falla).filter(Boolean).join("; "), precio: sumar(trabajos, (t) => t.precio), garantiaDias: Math.max(...trabajos.map((t) => t.garantiaDias)) });

// "inicial" trae datos para una orden nueva: del cliente, de una garantia, de una cotizacion o de otro equipo de la misma orden
function editarOrden(o, inicial = {}) {
  const a = { cliente: "", telefono: "", marca: "", modelo: "", imei: "", color: "", estadoFisico: "", accesorios: [], tecnico: "", ...inicial, ...(o || {}) };
  const deposito = entradaDinero("deposito", o ? a.deposito || "" : "");
  const suma = h("p", { clase: "suma-trabajos" }), repetido = h("div");
  const trabajos = zonaTrabajos(o ? trabajosOrden(o) : a.trabajos || [{ servicio: a.servicio, falla: a.falla, precio: a.precio }], (total) => { suma.textContent = "Precio total: " + moneda(total); });
  const imeiCampo = entrada("imei", a.imei, { maxlength: 30 });
  const revisarImei = () => {
    const r = reincidencia({ ...resumenTrabajos(trabajos.leer()), id: o?.id, fecha: o?.fecha, imei: imeiCampo.value.replace(/\s/g, ""), garantiaDe: a.garantiaDe });
    rellenar(repetido, r && h("p", { clase: "nota-aviso" + (r.misma ? " grave" : "") }, icono("alerta"), r.misma ? "Este equipo ya entro por la misma falla: " + folio(r.misma) + ", " + formatoDia(r.misma.fecha) + ". Merece una revision profunda."
      : "Este equipo ya vino antes: " + r.anteriores.map((x) => folio(x) + " (" + x.servicio + ")").join(", ")));
  };
  imeiCampo.addEventListener("change", revisarImei);
  let otroEquipo = false; // guardar y seguir con otro equipo del mismo cliente
  const primera = a.grupo && buscar("ordenes", a.grupo);
  const fotos = []; // fotos nuevas, todavia sin guardar
  const vistas = h("div", { clase: "fotos" });
  const pintarFotos = () => vistas.replaceChildren(...fotos.map((f, n) => h("div", null, h("img", { src: f, alt: "Foto " + (n + 1) }), boton("Quitar", "secundario", () => { fotos.splice(n, 1); pintarFotos(); }))));
  const firma = cuadroFirma();
  const telefono = entrada("telefono", a.telefono, { type: "tel", maxlength: 30 });
  const cliente = entrada("cliente", a.cliente, { required: true, maxlength: 80, list: "clientes-orden" });
  cliente.addEventListener("change", () => { const c = buscarCliente(cliente.value); if (c && c.telefono) telefono.value = c.telefono; });
  const modelos = [...new Set([...db.ordenes.map((x) => x.modelo), ...db.compat.flatMap((c) => c.modelos)].filter(Boolean))].sort();
  const verClave = puede("clave") || !o; // quien recibe puede anotarla, pero despues solo la ve el tecnico
  const clave = o?.clave || {};
  const tecs = [...new Set([...tecnicos(), a.tecnico].filter(Boolean))];

  const f = formulario({
    titulo: o ? "Editar orden " + folio(o) : primera ? "Otro equipo de la orden " + folio(primera) : "Recibir equipo", guardar: o ? "Guardar cambios" : "Crear orden", ancho: "media",
    campos: [
      seccion("Cliente", dos(campo("Nombre", cliente), campo("Telefono (WhatsApp)", telefono)),
        h("datalist", { id: "clientes-orden" }, db.clientes.map((c) => h("option", { value: c.nombre }, c.telefono)))),
      seccion("Equipo",
        dos(campo("Marca", entrada("marca", a.marca, { list: "marcas", maxlength: 40 })), campo("Modelo", entrada("modelo", a.modelo, { required: true, list: "modelos-orden", maxlength: 60 }))),
        h("datalist", { id: "marcas" }, ["Apple", "Samsung", "Xiaomi", "Motorola", "Huawei", "Tecno", "Infinix", "LG", "Honor", "ZTE"].map((m) => h("option", { value: m }))),
        h("datalist", { id: "modelos-orden" }, modelos.map((m) => h("option", { value: m }))),
        dos(campo("IMEI o serie", imeiCampo, "Marca *#06# en el telefono para verlo."), campo("Color", entrada("color", a.color, { maxlength: 30 }))), repetido,
        campo("Estado fisico al llegar", area("estadoFisico", a.estadoFisico, { rows: 2, placeholder: "Rayado, golpe en la esquina, pantalla rota..." })),
        h("div", { clase: "campo" }, h("span", null, "Accesorios que dejo"), h("div", { clase: "marcas" }, ACCESORIOS.map((x, n) => marca("acc" + n, x, a.accesorios.includes(x)))),
          entrada("accOtros", a.accesorios.filter((x) => !ACCESORIOS.includes(x)).join(", "), { placeholder: "Otros accesorios" }))),
      !o && seccion("Fotos del equipo", botonesFoto(async (archivo) => { fotos.push(await reducirImagen(archivo, 1000, 0.7)); pintarFotos(); }, true), vistas),
      verClave && seccion("Clave del telefono", h("p", { clase: "nota" }, sesion ? "Se queda solo en este equipo: no sube a la nube ni va en los respaldos. Se borra al entregar." : "Solo la ven el tecnico y el dueño. Se borra al entregar y no va en los respaldos."),
        campo("PIN o contraseña", entrada("pin", clave.pin, { maxlength: 40 })), campoPatron(clave.patron)),
      h("details", { clase: "mas-datos" }, h("summary", null, "Pruebas al recibir (camara, microfono, carga, señal...)"), camposPruebas("rec", a.pruebasEntrada)),
      seccion("Fallas y precio", trabajos.nodo, suma, h("p", { clase: "nota" }, "Precio con piezas. Puede quedar en 0 hasta diagnosticar."),
        marca("urgente", "Urgente: va primero en el taller", a.urgente), marca("aprobado", "El cliente aprobo el precio", a.aprobado),
        dos(campo("Tecnico", lista("tecnico", [["", "Sin asignar"], ...tecs], a.tecnico)), campo("Fecha prometida", entrada("fechaPrometida", a.fechaPrometida, { type: "date" })))),
      seccion("Deposito y anticipo", dos(h("div", { clase: "campo" }, campo("Deposito que se pide", deposito, "Para cambios de pieza. Si falta, avisa antes de empezar."),
        boton("Pedir el " + cfg.deposito + "%", "secundario", () => { deposito.value = r2((trabajos.total() * cfg.deposito) / 100); })), !o && campo("Anticipo que paga ahora", entradaDinero("anticipo", ""))),
        !o && campo("Forma de pago del anticipo", lista("metodo", metodos()))),
      !o && seccion("Firma del cliente", firma.nodo, boton("Borrar firma", "secundario", firma.limpiar)),
    ],
    extra: !o && !a.garantiaDe && !a.cotizacionId && boton("Guardar y agregar otro equipo", "secundario", () => { otroEquipo = true; f.form.requestSubmit(); setTimeout(() => { if (!f.form.checkValidity()) otroEquipo = false; }); }),
    async alGuardar(d) {
      const seguir = otroEquipo;
      otroEquipo = false;
      const imei = d.imei.replace(/\s/g, "");
      if (/^\d{14,16}$/.test(imei) && !imeiCorrecto(imei) && !(await confirmar("El IMEI " + imei + " parece mal escrito.", "Guardar igual"))) return false;
      const resumen = resumenTrabajos(trabajos.leer());
      const precio = resumen.precio, anticipo = r2(numero(d.anticipo));
      if (!o && anticipo > precio) { await avisar("El anticipo no puede ser mayor que el precio."); return false; }
      const actual = o ? buscar("ordenes", o.id) : null;
      if (actual && pagadoOrden(actual) > precio) { await avisar("El cliente ya pago " + moneda(pagadoOrden(actual)) + ". El precio no puede ser menor."); return false; }
      // El cliente nuevo se registra solo
      let c = buscarCliente(d.cliente);
      const cambios = {};
      if (!c) { c = { id: nuevoId(), nombre: d.cliente, telefono: d.telefono, creado: ahoraISO() }; cambios.clientes = [c]; }
      else if (!c.telefono && d.telefono) cambios.clientes = [{ ...c, telefono: d.telefono }];
      const datos = {
        clienteId: c.id, cliente: c.nombre, telefono: d.telefono, marca: d.marca, modelo: d.modelo, imei, color: d.color, estadoFisico: d.estadoFisico, ...resumen, urgente: d.urgente, deposito: r2(numero(d.deposito)),
        accesorios: [...ACCESORIOS.filter((_, n) => d["acc" + n]), ...separarComas(d.accOtros)], tecnico: d.tecnico,
        aprobado: d.aprobado, fechaAprobado: d.aprobado ? a.fechaAprobado || ahoraISO() : "", fechaPrometida: d.fechaPrometida, pruebasEntrada: leerPruebas(d, "rec"),
      };
      if (d.tecnico !== a.tecnico || !o) datos.tecnicoPct = cfg.comision.instalacion;
      if (verClave) datos.clave = d.pin || d.patron ? { pin: d.pin, patron: d.patron } : null;
      let orden;
      if (actual) {
        const notas = [precio !== actual.precio && "precio de " + moneda(actual.precio) + " a " + moneda(precio), d.tecnico !== (actual.tecnico || "") && "tecnico: " + (d.tecnico || "sin asignar"), !!d.aprobado !== !!actual.aprobado && (d.aprobado ? "precio aprobado por el cliente" : "precio sin aprobar")].filter(Boolean);
        orden = conHistorial(actual, "Datos editados" + (notas.length ? ": " + notas.join(", ") : ""), datos);
        if (actual.estado === "entregado") orden.fechaPagado = saldoOrden(orden) === 0 ? actual.fechaPagado || ahoraISO() : "";
      } else {
        const idFotos = fotos.map(() => nuevoId());
        const antes = a.grupo && buscar("ordenes", a.grupo); // otro equipo de la misma orden: comparte el numero
        const enGrupo = antes ? { folio: antes.folio, serie: antes.serie, grupo: antes.id, sub: Math.max(1, ...grupoOrden({ grupo: antes.id }).map((x) => x.sub || 1)) + 1 } : {};
        if (antes && !antes.serie) delete enGrupo.serie;
        orden = conHistorial({
          id: nuevoId(), ...(antes ? enGrupo : { folio: siguiente("ordenes", "folio"), ...conSerie() }), fecha: ahoraISO(), estado: "recibido", piezas: [], fotos: idFotos, firma: firma.leer(), garantiaDe: a.garantiaDe || "", externos: [], ...(a.cotizacionId && { cotizacionId: a.cotizacionId }),
          pagos: anticipo > 0 ? [{ fecha: ahoraISO(), monto: anticipo, metodo: d.metodo }] : [], ...datos,
        }, "Equipo recibido" + (anticipo > 0 ? " con anticipo de " + moneda(anticipo) : ""));
        if (fotos.length) cambios.fotos = fotos.map((data, n) => ({ id: idFotos[n], data, ordenId: orden.id, momento: "Al recibir", fecha: ahoraISO() }));
        if (anticipo > 0) cambios.dinero = [anotarDinero("reparacion", anticipo, d.metodo, "Anticipo " + folio(orden) + " de " + c.nombre, { ref: orden.id })];
      }
      const primero = !actual && a.grupo ? buscar("ordenes", a.grupo) : null;
      const cot = !actual && a.cotizacionId && buscar("cotizaciones", a.cotizacionId);
      if (cot) cambios.cotizaciones = [{ ...cot, estado: "aceptada", ordenId: orden.id }];
      await guardar({ ...cambios, ordenes: [orden, ...(primero && !primero.grupo ? [{ ...primero, grupo: primero.id }] : [])] });
      if (o) return refrescar();
      if (seguir) { refrescar(); mostrarAviso(folio(orden) + " guardada. Ahora el otro equipo."); return void setTimeout(() => editarOrden(null, { cliente: orden.cliente, telefono: orden.telefono, tecnico: orden.tecnico, grupo: orden.grupo || orden.id })); }
      location.hash = "#/reparaciones/" + orden.id;
      verReciboOrden(orden);
    },
  });
  revisarImei();
}

// ----- Detalle de una orden -----
function dibujarOrden(cont, id) {
  const pintar = () => {
    const o = buscar("ordenes", id);
    if (!o) return rellenar(cont, h("p", { clase: "vacio" }, "Esta orden no existe."), h("a", { href: "#/reparaciones" }, "Volver a reparaciones"));
    const e = estadoOrden(o.estado);
    const cambiar = async (cambios, nota, extra = {}) => { await guardar({ ordenes: [conHistorial(buscar("ordenes", id), nota, cambios)], ...extra }); refrescar(); };
    const vuelve = reincidencia(o), anteriores = vuelve?.anteriores || [], hermanos = grupoOrden(o).filter((x) => x.id !== o.id), trabajos = trabajosOrden(o);
    const galeria = h("div", { clase: "fotos" });
    Promise.all((o.fotos || []).map(leerFoto)).then((fotos) => galeria.replaceChildren(...fotos.filter((f) => f?.data).map((f) =>
      h("figure", null, h("img", { src: f.data, alt: f.momento, loading: "lazy", onclick: () => verFoto(f.data, folio(o) + ": " + f.momento) }), h("figcaption", null, f.momento)))));
    const clave = o.clave && [o.clave.pin && "PIN: " + o.clave.pin, o.clave.patron && "Patron: " + o.clave.patron].filter(Boolean).join(". ");
    const claveVista = h("strong", null, "\u2022\u2022\u2022\u2022");
    const abierta = enTaller(o);
    const info = (k, v) => v && h("p", null, h("span", null, k), h("b", null, v));

    rellenar(cont, 
      h("a", { clase: "volver", href: "#/reparaciones" }, "\u2190 Reparaciones"),
      h("header", { clase: "orden-cabeza borde-" + e[2] },
        h("div", null, h("small", null, folio(o) + ", recibido " + formatoFecha(o.fecha)), h("h2", null, equipoTexto(o)), h("p", null, o.cliente + (o.telefono ? ", " + o.telefono : ""))),
        pastilla(e[1], e[2])),
      o.urgente && abierta && h("p", { clase: "nota-aviso grave" }, icono("alerta"), "Reparacion urgente"),
      anteriores.length > 0 && h("a", { clase: "nota-aviso" + (vuelve.misma ? " grave" : ""), href: "#/reparaciones/" + (vuelve.misma || anteriores[0]).id }, icono("alerta"),
        vuelve.misma ? "Volvio por la misma falla. Necesita revision profunda. Antes: " : "Este equipo ya vino antes: ", anteriores.map((x) => folio(x) + " (" + x.servicio + (x.fechaEntrega ? ", entregado " + formatoDia(x.fechaEntrega) : "") + ")").join(", ")),
      hermanos.length > 0 && h("p", { clase: "pastillas" }, "En la misma orden: ", hermanos.map((x) => h("a", { href: "#/reparaciones/" + x.id }, folio(x) + " " + equipoTexto(x) + " (" + estadoOrden(x.estado)[1].toLowerCase() + ")"))),
      faltaDeposito(o) > 0 && h("p", { clase: "nota-aviso" }, icono("dinero"), "Falta el deposito de " + moneda(faltaDeposito(o)) + " para empezar.", boton("Registrarlo", "enlace", () => abonar({ tipo: "orden", ref: o, cliente: o.cliente, saldo: saldoOrden(o), monto: faltaDeposito(o) }))),
      abierta && h("div", { clase: "pasos", role: "group", "aria-label": "Estado" }, ESTADOS_ORDEN.slice(0, 5).map(([est, nombre, color]) =>
        h("button", { type: "button", clase: color, "aria-pressed": String(o.estado === est), onclick: () => o.estado !== est && cambiarEstado(o, est) }, nombre))),
      h("div", { clase: "acciones-vista" },
        abierta && boton("Entregar", "rojo", () => entregarOrden(o)),
        abierta && saldoOrden(o) > 0 && boton("Registrar pago", "", () => abonar({ tipo: "orden", ref: o, cliente: o.cliente, saldo: saldoOrden(o) })),
        o.estado === "entregado" && saldoOrden(o) > 0 && boton("Registrar pago", "rojo", () => abonar({ tipo: "orden", ref: o, cliente: o.cliente, saldo: saldoOrden(o) })),
        o.telefono && boton("WhatsApp", "verde", () => avisarCliente(o), "whatsapp"),
        boton("Recibo", "secundario", () => verReciboOrden(o), "imprimir"),
        o.estado !== "cancelado" && !o.comisionPagada && boton("Editar", "secundario", () => editarOrden(o)),
        abierta && boton(o.urgente ? "Quitar urgente" : "Marcar urgente", "secundario", () => cambiar({ urgente: !o.urgente }, o.urgente ? "Ya no es urgente" : "Marcada como urgente")),
        abierta && boton("+ Otro equipo del cliente", "secundario", () => editarOrden(null, { cliente: o.cliente, telefono: o.telefono, tecnico: o.tecnico, grupo: o.grupo || o.id })),
        puede("caja") && o.estado !== "cancelado" && boton("Venderle un accesorio", "secundario", () => { carrito.cliente = o.cliente; cambioCarrito(); location.hash = "#/caja"; }),
        abierta && boton("Cancelar orden", "secundario peligro", () => cancelarOrden(o)),
        o.estado === "entregado" && boton("Volvio por garantia", "secundario", () => reclamarGarantia(o)),
        o.estado === "entregado" && boton("Cambiar garantia", "secundario", () => editarGarantiaOrden(o))),
      h("div", { clase: "columnas" },
        h("section", { clase: "ficha" }, h("h3", null, "Equipo"),
          h("div", { clase: "info" }, trabajos.map((t, n) => info(trabajos.length > 1 ? "Falla " + (n + 1) : "Falla", [t.falla, t.servicio, trabajos.length > 1 && moneda(t.precio)].filter(Boolean).join(". "))), info("Tecnico", o.tecnico || "Sin asignar"), info("IMEI", o.imei), info("Color", o.color), info("Estado fisico", o.estadoFisico),
            info("Accesorios", (o.accesorios || []).join(", ") || "Ninguno"), info("Prometido", o.fechaPrometida && formatoDia(o.fechaPrometida)),
            info("Entregado", o.fechaEntrega && formatoFecha(o.fechaEntrega)), garantiasOrden(o).map((g) => info("Garantia" + (trabajos.length > 1 ? ", " + g.t.servicio : ""), g.hasta ? "hasta " + formatoDia(g.hasta) : g.t.garantiaDias + " dias desde la entrega")),
            o.garantiaDe && buscar("ordenes", o.garantiaDe) && h("p", null, h("span", null, "Garantia de"), h("a", { href: "#/reparaciones/" + o.garantiaDe }, folio(buscar("ordenes", o.garantiaDe)))),
            !clave && o.conClave && enTaller(o) && puede("clave") && h("p", null, h("span", null, "Clave"), h("b", null, "Esta en el equipo donde se anoto")),
            clave && puede("clave") && h("p", null, h("span", null, "Clave"), claveVista, boton("Ver", "enlace", (ev) => { claveVista.textContent = clave; ev.currentTarget.remove(); })))),
        h("section", { clase: "ficha" }, h("h3", null, "Precio y pagos"),
          h("div", { clase: "cuentas" }, trabajos.length > 1 && trabajos.map((t) => h("p", null, t.servicio, h("b", null, moneda(t.precio)))), h("p", null, "Precio al cliente", h("b", null, moneda(o.precio))),
            o.pagos.map((p) => h("p", null, "Pago " + formatoDia(p.fecha) + " (" + nombreMetodo(p.metodo) + ")", h("b", null, moneda(p.monto)))),
            h("p", { clase: "fuerte" }, "Saldo", h("b", null, moneda(saldoOrden(o)))),
            puede("costos") && h("p", null, costoExternos(o) ? "Costo de piezas y otro taller" : "Costo de piezas", h("b", null, moneda(costoPiezas(o)))), puede("costos") && h("p", null, "Ganancia", h("b", null, moneda(gananciaOrden(o)))),
            puede("comisiones") && o.tecnico && o.tecnicoPct > 0 && h("p", null, "Comision del tecnico (" + o.tecnicoPct + "%)", h("b", null, moneda(comisionOrden(o))))),
          h("p", null, o.aprobado ? pastilla("Precio aprobado por el cliente", "verde") : pastilla("Falta que el cliente apruebe el precio", "ambar"),
            !o.aprobado && abierta && boton("Marcar aprobado", "enlace", () => cambiar({ aprobado: true, fechaAprobado: ahoraISO() }, "Precio de " + moneda(o.precio) + " aprobado por el cliente")))),
        h("section", { clase: "ficha" }, h("h3", null, "Piezas usadas"),
          o.piezas.length === 0 && h("p", { clase: "nota" }, "Al agregar una pieza se descuenta sola del inventario."),
          o.piezas.map((p, n) => h("div", { clase: "renglon" }, h("span", null, p.cantidad + " x " + p.nombre, puede("costos") && h("small", null, "Costo " + moneda(p.costo)),
              p.lote?.hasta && h("small", null, "Garantia de " + p.lote.proveedor + ": " + formatoDia(p.lote.desde) + " al " + formatoDia(p.lote.hasta) + (Date.parse(p.lote.hasta) < Date.now() ? " (vencida)" : ""))),
            abierta && boton("Devolver", "secundario", () => quitarPieza(o, n)))),
          db.compras.filter((c) => c.ordenId === o.id && c.estado === "pendiente").map((c) => h("p", null, pastilla("Pedido especial " + numeroCompra(c) + " en camino", "ambar"))),
          abierta && h("div", { clase: "acciones" }, boton("+ Usar pieza del inventario", "secundario", () => usarPieza(o)), boton("+ De un equipo donante", "secundario", () => usarDonante(o)), puede("compras") && boton("Pedir pieza especial", "secundario", () => pedidoEspecial(o)))),
        zonaDiagnostico(o), zonaExternos(o),
        h("section", { clase: "ficha" }, h("h3", null, "Pruebas"), verPruebas("Al recibir", o.pruebasEntrada), o.pruebasSalida && Object.keys(o.pruebasSalida).length > 0 && verPruebas("Al entregar", o.pruebasSalida),
          verPruebas("Control de calidad" + (o.calidad?.usuario ? " (" + o.calidad.usuario + ")" : ""), o.calidad?.pruebas), abierta && boton(calidadCompleta(o) ? "Repetir control de calidad" : "Hacer control de calidad", "secundario", () => hacerCalidad(o))),
        h("section", { clase: "ficha" }, h("h3", null, "Fotos"), galeria, o.estado !== "cancelado" && botonesFoto(async (archivo) => {
          const actual = buscar("ordenes", id);
          const f = { id: nuevoId(), data: await reducirImagen(archivo, 1000, 0.7), ordenId: id, momento: actual.estado === "recibido" ? "Al recibir" : estadoOrden(actual.estado)[1], fecha: ahoraISO() };
          await cambiar({ fotos: [...(buscar("ordenes", id).fotos || []), f.id] }, "Foto agregada", { fotos: [f] });
        }, true),
        (o.firma || o.firmaEntrega) && h("div", { clase: "fotos" }, o.firma && h("figure", null, h("img", { src: o.firma, alt: "Firma al recibir" }), h("figcaption", null, "Firma al recibir")),
          o.firmaEntrega && h("figure", null, h("img", { src: o.firmaEntrega, alt: "Firma al entregar" }), h("figcaption", null, "Firma al entregar")))),
        h("section", { clase: "ficha" }, h("h3", null, "Historial"),
          h("ol", { clase: "historial" }, [...o.historial].reverse().map((x) => h("li", null, x.texto, h("small", null, formatoFecha(x.fecha) + (x.usuario ? ", " + x.usuario : ""))))),
          boton("+ Agregar nota", "secundario", async () => { const t = await pedir("Nota para el historial", "Que paso", "", { maxlength: 300 }); if (t) cambiar({}, t); }))));
  };
  pintar();
  return pintar;
}

async function avisarCliente(o, cual) {
  const tipo = cual || (o.estado === "listo" ? (diasListo(o) >= cfg.retiro.recordar ? "recordatorio" : "listo") : "estado");
  if (await abrirWhatsApp(o.telefono, llenarPlantilla(cfg.plantillas[tipo], datosPlantilla(o)))) {
    await guardar({ ordenes: [conHistorial(buscar("ordenes", o.id), "Mensaje de WhatsApp preparado para el cliente", { avisado: ahoraISO() })] });
    refrescar();
  }
}

async function cambiarEstado(o, estado) {
  let nota = "Estado: " + estadoOrden(estado)[1];
  if (estado === "pieza") {
    const pieza = await pedir("Esperando pieza", "Que pieza falta?", o.piezaEsperada || "");
    if (pieza === null) return;
    if (pieza) nota += " (" + pieza + ")";
    o = { ...buscar("ordenes", o.id), piezaEsperada: pieza };
  }
  if (estado === "reparando" && faltaDeposito(o) > 0 && !(await confirmar("Falta el deposito de " + moneda(faltaDeposito(o)) + ".", "Empezar sin deposito"))) return;
  if (estado === "reparando" && !o.aprobado && !(await confirmar("El cliente todavia no ha aprobado el precio.", "Reparar igual"))) return;
  const nueva = conHistorial(o, nota, { estado, fechaListo: estado === "listo" ? ahoraISO() : "" });
  await guardar({ ordenes: [nueva] });
  refrescar();
  if (estado === "listo" && o.telefono && (await confirmar("Avisar a " + o.cliente + " por WhatsApp que su equipo esta listo?", "Avisar"))) avisarCliente(nueva, "listo");
}

// Tambien la llama una compra especial al llegar, con la pieza ya elegida
async function usarPieza(o, pieza, cuantas) {
  const a = pieza || await elegirArticulo({ titulo: "Pieza o producto a usar", inventario: "piezas", filtro: (x) => x.cantidad > 0 && !x.porImei });
  if (!a) return;
  const cantidad = cuantas || (a.cantidad === 1) ? cuantas || 1 : Math.round(numero(await pedir("Cantidad", "Cuantas " + nombreCompleto(a) + "? (hay " + a.cantidad + ")", 1, { type: "number", min: 1, max: a.cantidad })));
  if (!(cantidad > 0)) return;
  if (cantidad > buscar("articulos", a.id).cantidad) return avisar("No hay tantas en el inventario.");
  const actual = buscar("ordenes", o.id);
  const m = moverStock([{ id: a.id, cantidad: -cantidad }], "Usada en " + folio(o));
  await guardar({
    articulos: m.articulos, movimientos: m.movimientos,
    ordenes: [conHistorial(actual, "Pieza usada: " + cantidad + " x " + nombreCompleto(a), { piezas: [...actual.piezas, { id: a.id, nombre: nombreCompleto(a), cantidad, costo: a.costo, ...(a.lote && { lote: a.lote }) }] })],
  });
  refrescar();
}

async function quitarPieza(o, n) {
  const actual = buscar("ordenes", o.id);
  const p = actual.piezas[n];
  const como = await preguntar("Quitar " + p.nombre, h("p", { clase: "texto" }, "La pieza esta buena?"), [["Si, vuelve al inventario", "", "buena"], ["No, se daño (sigue contando su costo)", "secundario", "mala"], ["Cancelar", "secundario", null]]);
  if (!como) return;
  if (p.donanteId) return quitarDeDonante(actual, n, como === "buena");
  if (como === "mala") return avisar("La pieza queda en la orden, porque su costo es parte de esta reparacion. Si necesitas otra, agregala.");
  const m = moverStock([{ id: p.id, nombre: p.nombre, cantidad: p.cantidad }], "Devuelta de " + folio(o));
  await guardar({ articulos: m.articulos, movimientos: m.movimientos, ordenes: [conHistorial(actual, "Pieza devuelta al inventario: " + p.cantidad + " x " + p.nombre, { piezas: actual.piezas.filter((_, i) => i !== n) })] });
  refrescar();
  if (m.faltantes.length) avisar("Ese articulo ya no existe en el inventario: se quito de la orden, pero no se pudo devolver el stock.");
}

async function entregarOrden(o) {
  o = buscar("ordenes", o.id);
  if (enOtroTaller(o)) return avisar("Este equipo todavia esta en otro taller. Marca que volvio antes de entregarlo.");
  if (cfg.calidadObligatoria && !calidadCompleta(o)) {
    const que = await preguntar("Falta el control de calidad", h("p", { clase: "texto" }, "Antes de entregar hay que hacer estas pruebas: " + pruebasCalidad(o).join(", ") + "."),
      [["Hacer las pruebas", "", "hacer"], ...(puede("ajustes") ? [["Entregar sin probar", "secundario", "saltar"]] : []), ["Cancelar", "secundario", null]]);
    if (que === "hacer") return hacerCalidad(o, () => entregarOrden(o));
    if (que !== "saltar") return;
  }
  const malas = Object.entries(o.calidad?.pruebas || {}).filter(([, v]) => v === "mal").map(([p]) => p);
  if (malas.length && !(await confirmar("En el control de calidad fallo: " + malas.join(", ") + ".", "Entregar igual"))) return;
  const saldo = saldoOrden(o);
  const firma = cuadroFirma();
  const dueno = esDueno(); // solo el dueño entrega con saldo pendiente
  const metodo = lista("metodo", metodos()), monto = saldo > 0 && entradaDinero("monto", saldo, { required: !dueno, min: dueno ? 0 : saldo, max: saldo });
  const aPagar = () => r2((monto ? numero(monto.value) : 0) + accesorios.total());
  const cobro = h("p", { clase: "suma-trabajos" }), pago = h("div", { clase: "campo" });
  const cambio = zonaDevuelta(aPagar, () => metodo.value);
  const calcular = () => { pago.hidden = aPagar() <= 0; cobro.textContent = "Cobrar ahora: " + moneda(aPagar()); cambio.calcular(); };
  const accesorios = zonaArticulos({ titulo: "Accesorio que se lleva", texto: "+ Agregar accesorio", inventario: "telefonos", filtro: (a) => a.inventario === "telefonos", alCambiar: () => { if (pago.isConnected) calcular(); } });
  const vende = puede("caja") && vendedores().length > 0 && !vendedores().includes(usuarioNombre());
  agregar(pago, cobro, dos(campo("Forma de pago", metodo), campo("Paga con", cambio.recibido)), cambio.billetes, cambio.devuelta);
  metodo.addEventListener("change", calcular);
  if (monto) monto.addEventListener("input", calcular);
  formulario({
    titulo: "Entregar " + folio(o), guardar: "Entregar equipo", ancho: "media",
    campos: [
      h("div", { clase: "cuentas" }, h("p", null, "Precio", h("b", null, moneda(o.precio))), h("p", null, "Ya pago", h("b", null, moneda(pagadoOrden(o)))), h("p", { clase: "fuerte" }, "Falta por cobrar", h("b", null, moneda(saldo)))),
      o.precio === 0 && !o.garantiaDe && h("p", { clase: "nota-aviso" }, "Esta orden tiene precio $0.00. Si vas a cobrar, cierra y ponle el precio en Editar."),
      monto && campo("Paga ahora de la reparacion", monto, dueno ? "Puede pagar una parte o nada: el resto queda en Pagos pendientes." : "Tiene que pagar todo. Entregar con saldo pendiente solo lo puede hacer el dueño, desde su cuenta."),
      puede("caja") && seccion("Accesorios que se lleva", h("p", { clase: "nota" }, "Se cobran aparte, en su propia factura, y salen del inventario."), accesorios.nodo, vende && campo("Vendedor", lista("vendedor", [["", "Sin vendedor"], ...vendedores()], ""))), pago,
      (o.accesorios || []).length > 0 && marca("accesorios", "Accesorios devueltos: " + o.accesorios.join(", "), false, { required: true }),
      seccion("Firma de quien retira", firma.nodo, boton("Borrar firma", "secundario", firma.limpiar)),
    ],
    async alGuardar(d) {
      const monto = saldo > 0 ? r2(numero(d.monto)) : 0;
      if (monto < saldo && !esDueno()) { await avisar("Falta cobrar " + moneda(r2(saldo - monto)) + ". Solo el dueño puede entregar un equipo con saldo pendiente."); return false; }
      if (monto < saldo && !(await confirmar(o.cliente + " queda debiendo " + moneda(r2(saldo - monto)) + ". Sale en Pagos pendientes.", "Entregar con saldo"))) return false;
      if (accesorios.lineas.length && cfg.exigirCaja && !turnoAbierto()) { await avisar("Abre la caja antes de vender los accesorios."); return false; }
      const fecha = ahoraISO();
      const nueva = conHistorial(buscar("ordenes", o.id), "Equipo entregado" + (monto > 0 ? ", pago " + moneda(monto) : "") + (saldo - monto > 0 ? ", queda debiendo " + moneda(r2(saldo - monto)) : ""), {
        estado: "entregado", fechaEntrega: fecha, garantiaCubre: cfg.recibo.cubre, ...(cfg.puntos.activo && o.clienteId && { puntosCada: cfg.puntos.porCada }), firmaEntrega: firma.leer(), clave: null, // la clave se borra al entregar
        pagos: monto > 0 ? [...o.pagos, { fecha, monto, metodo: d.metodo }] : o.pagos,
      });
      if (nueva.tecnico && !nueva.tecnicoPct) nueva.tecnicoPct = cfg.comision.instalacion; // recibida cuando los tecnicos tenian 0%
      if (saldoOrden(nueva) === 0) nueva.fechaPagado = fecha;
      const cambios = { ordenes: [nueva], dinero: monto > 0 ? [anotarDinero("reparacion", monto, d.metodo, "Pago " + folio(o) + " de " + o.cliente, { ref: o.id })] : [] };
      let venta = null;
      if (accesorios.lineas.length) { // una venta normal, unida a la orden: su dinero y su comision son de las ventas, no del taller
        const r = armarVenta({ lineas: accesorios.lineas, cliente: o.cliente, vendedor: vendedores().includes(usuarioNombre()) ? usuarioNombre() : d.vendedor || "", metodo: d.metodo, extra: { ordenId: o.id } });
        venta = r.venta;
        Object.assign(cambios, { articulos: r.cambios.articulos, movimientos: r.cambios.movimientos, ventas: [venta], dinero: [...cambios.dinero, ...r.cambios.dinero] });
      }
      await guardar(cambios);
      refrescar();
      verReciboOrden(nueva, cambio.valor() > r2(monto + (venta?.total || 0)) ? r2(cambio.valor() - monto - (venta?.total || 0)) : 0);
    },
  });
  calcular();
}

function cancelarOrden(o) {
  o = buscar("ordenes", o.id);
  const pagado = pagadoOrden(o);
  formulario({
    titulo: "Cancelar " + folio(o), guardar: "Cancelar orden", ancho: "chica",
    campos: [
      campo("Motivo", entrada("motivo", "", { required: true, placeholder: "No tiene arreglo, el cliente no quiso..." })),
      o.piezas.length > 0 && marca("piezas", "Devolver al inventario las piezas usadas", true),
      pagado > 0 && dos(campo("Dinero que se devuelve", entradaDinero("devolver", pagado, { required: true, max: pagado }), "Pago " + moneda(pagado) + ". Lo que no devuelvas queda como cobro de diagnostico."), campo("Devolver en", lista("metodo", metodos()))),
    ],
    async alGuardar(d) {
      const devolver = pagado > 0 ? r2(numero(d.devolver)) : 0;
      const m = moverStock(d.piezas ? o.piezas.filter((p) => !p.donanteId).map((p) => ({ id: p.id, nombre: p.nombre, cantidad: p.cantidad })) : [], "Cancelada " + folio(o));
      const fecha = ahoraISO();
      await guardar({
        articulos: m.articulos, movimientos: m.movimientos, donantes: d.piezas ? devolverADonantes(o.piezas) : [],
        ordenes: [conHistorial(o, "Orden cancelada: " + d.motivo + (devolver > 0 ? ". Se devolvieron " + moneda(devolver) : ""), {
          estado: "cancelado", fechaEntrega: fecha, clave: null, piezas: d.piezas ? [] : o.piezas, precio: r2(pagado - devolver), pagos: devolver > 0 ? [...o.pagos, { fecha, monto: -devolver, metodo: d.metodo }] : o.pagos,
        })],
        dinero: devolver > 0 ? [anotarDinero("devolucion", -devolver, d.metodo, "Cancelada " + folio(o), { ref: o.id })] : [],
      });
      refrescar();
    },
  });
}

// Si el cliente dejo varios equipos en la misma orden, el recibo de entrada los trae todos
function verReciboOrden(o, devuelta = 0) {
  const entregado = o.estado === "entregado";
  const varios = entregado ? [o] : grupoOrden(o).filter((x) => x.estado !== "entregado" && (x.id === o.id || x.estado !== "cancelado"));
  const venta = entregado && db.ventas.find((v) => v.ordenId === o.id && !v.anulada);
  const trabajos = trabajosOrden(o);
  const precio = sumar(varios, (x) => x.precio), pagado = sumar(varios, pagadoOrden), saldo = sumar(varios, saldoOrden);
  const equipo = (x) => equipoTexto(x) + (x.color ? ", " + x.color : "") + (x.imei ? ". IMEI " + x.imei : "");
  const garantias = garantiasOrden(o);
  const hoja = hojaRecibo({
    titulo: (entregado ? "Entrega " : "Orden ") + folio(varios.length > 1 ? grupoOrden(o)[0] : o), fecha: entregado ? o.fechaEntrega : o.fecha, anulada: false,
    datos: [["Cliente", o.cliente + (o.telefono ? ", " + o.telefono : "")],
      ...(varios.length > 1 ? varios.map((x) => [folio(x), equipo(x) + ". " + x.falla + (x.precio > 0 ? ". " + moneda(x.precio) : "") + ((x.accesorios || []).length ? ". Dejo: " + x.accesorios.join(", ") : "")])
        : [["Equipo", equipo(o)], trabajos.length === 1 && ["Falla", o.falla], trabajos.length === 1 && ["Servicio", o.servicio], o.estadoFisico && ["Estado fisico", o.estadoFisico], ["Accesorios", (o.accesorios || []).join(", ") || "Ninguno"]]),
      !entregado && o.fechaPrometida && ["Fecha prometida", formatoDia(o.fechaPrometida)],
      ...(varios.length > 1 ? [] : garantias.map((g) => ["Garantia" + (trabajos.length > 1 ? " de " + g.t.servicio : ""), g.hasta ? "hasta " + formatoDia(g.hasta) : g.t.garantiaDias + " dias desde la entrega"]))],
    filas: varios.length === 1 && (trabajos.length > 1 || venta) ? [...trabajos.map((t) => ["1", [t.servicio, t.falla].filter(Boolean).join(": "), moneda(t.precio), moneda(t.precio)]), ...(venta ? venta.items.map((i) => [String(i.cantidad), i.nombre, moneda(i.precio), moneda(r2(i.precio * i.cantidad))]) : [])] : null,
    cuentas: [precio > 0 ? (varios.length > 1 ? "Precio total: " : "Precio: ") + moneda(precio) : !entregado && "Precio: por definir segun diagnostico", !entregado && faltaDeposito(o) > 0 && "Deposito para empezar: " + moneda(faltaDeposito(o)), pagado > 0 && "Pagado: " + moneda(pagado),
      venta && "Accesorios (factura " + numeroFactura(venta) + "): " + moneda(venta.total) + ", pagados", devuelta > 0 && "Devuelta: " + moneda(devuelta)],
    total: "Saldo: " + moneda(saldo),
    notas: [garantias.length > 0 && (o.garantiaCubre || cfg.recibo.cubre), cfg.recibo.garantiaReparacion, !entregado && cfg.retiro.limite > 0 && "Los equipos listos deben retirarse en un plazo de " + cfg.retiro.limite + " dias.",
      entregado && puntosGanados(o) > 0 && "Puntos ganados: " + puntosGanados(o) + ". Tiene " + puntosDe(o.clienteId) + "."], firma: entregado ? o.firmaEntrega : o.firma,
  });
  const texto = [cfg.negocio.nombre + ". Orden " + folio(varios.length > 1 ? grupoOrden(o)[0] : o), ...varios.flatMap((x) => ["Equipo: " + equipoTexto(x), "Falla: " + x.falla, "Estado: " + estadoOrden(x.estado)[1]]), precio > 0 && "Precio: " + moneda(precio), "Saldo: " + moneda(saldo)].filter(Boolean).join("\n");
  verRecibo("Recibo", hoja, o.telefono, texto, null, devuelta > 0 && h("div", { clase: "resultado-grande" }, h("span", null, "Devuelta"), h("strong", null, moneda(devuelta))));
}
