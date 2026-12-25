// ===== 6. REPARACIONES: ordenes de ingreso, seguimiento, piezas, pagos y entrega =====

const ACCESORIOS = ["Cover", "Protector", "SIM", "Memoria", "Cargador", "Caja", "Lapiz"];
const PRUEBAS = ["Enciende", "Pantalla", "Tactil", "Camara trasera", "Camara frontal", "Microfono", "Altavoz", "Auricular", "Carga", "Señal", "WiFi", "Bluetooth", "Botones", "Huella o rostro", "Bateria"];
const RESULTADOS = [["", "Sin probar"], ["ok", "Bien"], ["mal", "Falla"], ["na", "No aplica"]];
const filtroOrdenes = { ver: "taller", texto: "", tecnico: "" };

const textoOrden = (o) => [folio(o), o.cliente, o.telefono, equipoTexto(o), o.imei, o.falla, o.tecnico].join(" ");
const diasListo = (o) => (o.estado === "listo" && o.fechaListo ? diasDesde(o.fechaListo) : 0);
const atrasada = (o) => enTaller(o) && o.estado !== "listo" && o.fechaPrometida && o.fechaPrometida < fechaLocal();
// Copia de la orden con una linea mas en su historial
const conHistorial = (o, texto, cambios) => ({ ...o, ...cambios, historial: [...(o.historial || []), { fecha: ahoraISO(), texto, usuario: usuarioNombre() }] });
const datosPlantilla = (o) => ({
  cliente: o.cliente, negocio: cfg.negocio.nombre, equipo: equipoTexto(o), folio: folio(o), saldo: moneda(saldoOrden(o)), dias: String(diasListo(o)), estado: estadoOrden(o.estado)[1],
});

VISTAS.reparaciones = {
  titulo: "Reparaciones", ico: "reparar", permiso: "reparaciones",
  dibujar(cont, id) {
    if (id) return dibujarOrden(cont, id);
    const f = filtroOrdenes;
    const texto = h("input", { type: "search", value: f.texto, placeholder: "Buscar por cliente, orden, equipo o IMEI", "aria-label": "Buscar orden" });
    const estados = h("div", { clase: "chips deslizar" });
    const caja = h("div", { clase: "rejilla" });
    const pasa = (o, ver) => (ver === "taller" ? enTaller(o) : ver === "todas" ? true : ver === "atrasadas" ? atrasada(o) : ver === "olvidadas" ? diasListo(o) >= cfg.retiro.recordar : o.estado === ver);
    const pintar = () => {
      const chip = (ver, nombre, color) => {
        const n = db.ordenes.filter((o) => pasa(o, ver)).length;
        return h("button", { type: "button", clase: "chip " + color, "aria-pressed": String(f.ver === ver), onclick: () => { f.ver = ver; pintar(); } }, h("strong", null, String(n)), h("span", null, nombre));
      };
      const lugar = estados.scrollLeft;
      estados.replaceChildren(chip("taller", "En el taller", ""), ...ESTADOS_ORDEN.map(([e, n, c]) => chip(e, n, c)), chip("atrasadas", "Atrasadas", "rojo"), chip("olvidadas", "Sin retirar", "ambar"), chip("todas", "Todas", "gris"));
      estados.scrollLeft = lugar;
      listaPorPartes(caja, db.ordenes.filter((o) => (f.texto ? true : pasa(o, f.ver)) && coincide(f.texto, textoOrden(o))).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), tarjetaOrden,
        db.ordenes.length === 0 ? "Todavia no hay reparaciones. Usa Recibir equipo para registrar la primera." : "No hay ordenes aqui.");
    };
    texto.addEventListener("input", esperar(() => { f.texto = texto.value; pintar(); }));
    agregar(cont, h("div", { clase: "acciones-vista" }, boton("+ Recibir equipo", "rojo", () => editarOrden())), h("div", { clase: "buscar" }, texto), estados, caja);
    pintar();
    return pintar;
  },
};

function tarjetaOrden(o) {
  const e = estadoOrden(o.estado);
  return h("a", { clase: "ficha orden borde-" + e[2], href: "#/reparaciones/" + o.id },
    h("div", { clase: "ficha-cabeza" }, h("strong", null, equipoTexto(o)), pastilla(e[1], e[2])),
    h("small", null, folio(o) + ". " + o.cliente + (o.tecnico ? ". Tecnico: " + o.tecnico : "")),
    h("p", null, o.falla),
    h("div", { clase: "ficha-pie" }, h("small", null, "Recibido " + formatoDia(o.fecha)),
      atrasada(o) && pastilla("Prometido para el " + formatoDia(o.fechaPrometida), "rojo"),
      diasListo(o) >= cfg.retiro.recordar && pastilla("Sin retirar hace " + diasListo(o) + " dias", diasListo(o) >= cfg.retiro.limite ? "rojo" : "ambar"),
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

function editarOrden(o, inicial = {}) {
  const a = { cliente: "", telefono: "", marca: "", modelo: "", imei: "", color: "", falla: "", estadoFisico: "", accesorios: [], precio: 0, tecnico: "", garantiaDias: 30, servicio: cfg.servicios[0], ...inicial, ...(o || {}) };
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

  formulario({
    titulo: o ? "Editar orden " + folio(o) : "Recibir equipo", guardar: o ? "Guardar cambios" : "Crear orden", ancho: "media",
    campos: [
      seccion("Cliente", dos(campo("Nombre", cliente), campo("Telefono (WhatsApp)", telefono)),
        h("datalist", { id: "clientes-orden" }, db.clientes.map((c) => h("option", { value: c.nombre }, c.telefono)))),
      seccion("Equipo",
        dos(campo("Marca", entrada("marca", a.marca, { list: "marcas", maxlength: 40 })), campo("Modelo", entrada("modelo", a.modelo, { required: true, list: "modelos-orden", maxlength: 60 }))),
        h("datalist", { id: "marcas" }, ["Apple", "Samsung", "Xiaomi", "Motorola", "Huawei", "Tecno", "Infinix", "LG", "Honor", "ZTE"].map((m) => h("option", { value: m }))),
        h("datalist", { id: "modelos-orden" }, modelos.map((m) => h("option", { value: m }))),
        dos(campo("IMEI o serie", entrada("imei", a.imei, { maxlength: 30 }), "Marca *#06# en el telefono para verlo."), campo("Color", entrada("color", a.color, { maxlength: 30 }))),
        campo("Falla que reporta el cliente", area("falla", a.falla, { required: true, rows: 2 })),
        campo("Estado fisico al llegar", area("estadoFisico", a.estadoFisico, { rows: 2, placeholder: "Rayado, golpe en la esquina, pantalla rota..." })),
        h("div", { clase: "campo" }, h("span", null, "Accesorios que dejo"), h("div", { clase: "marcas" }, ACCESORIOS.map((x, n) => marca("acc" + n, x, a.accesorios.includes(x)))),
          entrada("accOtros", a.accesorios.filter((x) => !ACCESORIOS.includes(x)).join(", "), { placeholder: "Otros accesorios" }))),
      !o && seccion("Fotos del equipo", botonesFoto(async (archivo) => { fotos.push(await reducirImagen(archivo, 1000, 0.7)); pintarFotos(); }, true), vistas),
      verClave && seccion("Clave del telefono", h("p", { clase: "nota" }, sesion ? "Se queda solo en este equipo: no sube a la nube ni va en los respaldos. Se borra al entregar." : "Solo la ven el tecnico y el dueño. Se borra al entregar y no va en los respaldos."),
        campo("PIN o contraseña", entrada("pin", clave.pin, { maxlength: 40 })), campoPatron(clave.patron)),
      h("details", { clase: "mas-datos" }, h("summary", null, "Pruebas al recibir (camara, microfono, carga, señal...)"), camposPruebas("rec", a.pruebasEntrada)),
      seccion("Trabajo y precio",
        dos(campo("Servicio", lista("servicio", [...new Set([...cfg.servicios, a.servicio])], a.servicio)), campo("Tecnico", lista("tecnico", [["", "Sin asignar"], ...tecs], a.tecnico))),
        dos(campo("Precio al cliente", entradaDinero("precio", a.precio, { required: true }), "Precio total, con piezas. Puede quedar en 0 hasta diagnosticar."), !o && campo("Anticipo", entradaDinero("anticipo", ""))),
        !o && campo("Forma de pago del anticipo", lista("metodo", METODOS)),
        marca("aprobado", "El cliente aprobo el precio", a.aprobado),
        dos(campo("Fecha prometida", entrada("fechaPrometida", a.fechaPrometida, { type: "date" })), campo("Garantia (dias)", entradaEntero("garantiaDias", a.garantiaDias)))),
      !o && seccion("Firma del cliente", firma.nodo, boton("Borrar firma", "secundario", firma.limpiar)),
    ],
    async alGuardar(d) {
      const imei = d.imei.replace(/\s/g, "");
      if (/^\d{14,16}$/.test(imei) && !imeiCorrecto(imei) && !(await confirmar("El IMEI " + imei + " parece mal escrito.", "Guardar igual"))) return false;
      const precio = r2(numero(d.precio)), anticipo = r2(numero(d.anticipo));
      if (!o && anticipo > precio) { await avisar("El anticipo no puede ser mayor que el precio."); return false; }
      const actual = o ? buscar("ordenes", o.id) : null;
      if (actual && pagadoOrden(actual) > precio) { await avisar("El cliente ya pago " + moneda(pagadoOrden(actual)) + ". El precio no puede ser menor."); return false; }
      // El cliente nuevo se registra solo
      let c = buscarCliente(d.cliente);
      const cambios = {};
      if (!c) { c = { id: nuevoId(), nombre: d.cliente, telefono: d.telefono, creado: ahoraISO() }; cambios.clientes = [c]; }
      else if (!c.telefono && d.telefono) cambios.clientes = [{ ...c, telefono: d.telefono }];
      const datos = {
        clienteId: c.id, cliente: c.nombre, telefono: d.telefono, marca: d.marca, modelo: d.modelo, imei, color: d.color, falla: d.falla, estadoFisico: d.estadoFisico,
        accesorios: [...ACCESORIOS.filter((_, n) => d["acc" + n]), ...separarComas(d.accOtros)], servicio: d.servicio, tecnico: d.tecnico,
        precio, aprobado: d.aprobado, fechaAprobado: d.aprobado ? a.fechaAprobado || ahoraISO() : "", fechaPrometida: d.fechaPrometida, garantiaDias: Math.round(numero(d.garantiaDias)), pruebasEntrada: leerPruebas(d, "rec"),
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
        orden = conHistorial({
          id: nuevoId(), folio: siguiente("ordenes", "folio"), ...conSerie(), fecha: ahoraISO(), estado: "recibido", piezas: [], fotos: idFotos, firma: firma.leer(), garantiaDe: a.garantiaDe || "",
          pagos: anticipo > 0 ? [{ fecha: ahoraISO(), monto: anticipo, metodo: d.metodo }] : [], ...datos,
        }, "Equipo recibido" + (anticipo > 0 ? " con anticipo de " + moneda(anticipo) : ""));
        if (fotos.length) cambios.fotos = fotos.map((data, n) => ({ id: idFotos[n], data, ordenId: orden.id, momento: "Al recibir", fecha: ahoraISO() }));
        if (anticipo > 0) cambios.dinero = [anotarDinero("reparacion", anticipo, d.metodo, "Anticipo " + folio(orden) + " de " + c.nombre, { ref: orden.id })];
      }
      await guardar({ ...cambios, ordenes: [orden] });
      if (o) refrescar();
      else { location.hash = "#/reparaciones/" + orden.id; verReciboOrden(orden); }
    },
  });
}

// ----- Detalle de una orden -----
function dibujarOrden(cont, id) {
  const pintar = () => {
    const o = buscar("ordenes", id);
    if (!o) return rellenar(cont, h("p", { clase: "vacio" }, "Esta orden no existe."), h("a", { href: "#/reparaciones" }, "Volver a reparaciones"));
    const e = estadoOrden(o.estado);
    const cambiar = async (cambios, nota, extra = {}) => { await guardar({ ordenes: [conHistorial(buscar("ordenes", id), nota, cambios)], ...extra }); refrescar(); };
    const anteriores = db.ordenes.filter((x) => x.id !== o.id && Date.parse(x.fecha) < Date.parse(o.fecha) && o.imei && x.imei === o.imei).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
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
      anteriores.length > 0 && h("a", { clase: "nota-aviso", href: "#/reparaciones/" + anteriores[0].id }, icono("alerta"),
        "Este equipo ya vino antes: " + anteriores.map((x) => folio(x) + " (" + x.servicio + (x.fechaEntrega ? ", entregado " + formatoDia(x.fechaEntrega) : "") + ")").join(", ")),
      abierta && h("div", { clase: "pasos", role: "group", "aria-label": "Estado" }, ESTADOS_ORDEN.slice(0, 5).map(([est, nombre, color]) =>
        h("button", { type: "button", clase: color, "aria-pressed": String(o.estado === est), onclick: () => o.estado !== est && cambiarEstado(o, est) }, nombre))),
      h("div", { clase: "acciones-vista" },
        abierta && boton("Entregar", "rojo", () => entregarOrden(o)),
        abierta && saldoOrden(o) > 0 && boton("Registrar pago", "", () => abonar({ tipo: "orden", ref: o, cliente: o.cliente, saldo: saldoOrden(o) })),
        o.estado === "entregado" && saldoOrden(o) > 0 && boton("Registrar pago", "rojo", () => abonar({ tipo: "orden", ref: o, cliente: o.cliente, saldo: saldoOrden(o) })),
        o.telefono && boton("WhatsApp", "verde", () => avisarCliente(o), "whatsapp"),
        boton("Recibo", "secundario", () => verReciboOrden(o), "imprimir"),
        o.estado !== "cancelado" && !o.comisionPagada && boton("Editar", "secundario", () => editarOrden(o)),
        abierta && boton("Cancelar orden", "secundario peligro", () => cancelarOrden(o)),
        o.estado === "entregado" && boton("Volvio por garantia", "secundario", () => editarOrden(null, {
          cliente: o.cliente, telefono: o.telefono, marca: o.marca, modelo: o.modelo, imei: o.imei, color: o.color, servicio: o.servicio, tecnico: o.tecnico, garantiaDe: o.id, precio: 0, aprobado: true }))),
      h("div", { clase: "columnas" },
        h("section", { clase: "ficha" }, h("h3", null, "Equipo"),
          h("div", { clase: "info" }, info("Falla", o.falla), info("Servicio", o.servicio), info("Tecnico", o.tecnico || "Sin asignar"), info("IMEI", o.imei), info("Color", o.color), info("Estado fisico", o.estadoFisico),
            info("Accesorios", (o.accesorios || []).join(", ") || "Ninguno"), info("Prometido", o.fechaPrometida && formatoDia(o.fechaPrometida)),
            info("Entregado", o.fechaEntrega && formatoFecha(o.fechaEntrega)), info("Garantia", o.fechaEntrega && o.garantiaDias ? "hasta " + formatoDia(sumarDias(o.fechaEntrega, o.garantiaDias)) : o.garantiaDias && o.garantiaDias + " dias"),
            o.garantiaDe && buscar("ordenes", o.garantiaDe) && h("p", null, h("span", null, "Garantia de"), h("a", { href: "#/reparaciones/" + o.garantiaDe }, folio(buscar("ordenes", o.garantiaDe)))),
            !clave && o.conClave && enTaller(o) && puede("clave") && h("p", null, h("span", null, "Clave"), h("b", null, "Esta en el equipo donde se anoto")),
            clave && puede("clave") && h("p", null, h("span", null, "Clave"), claveVista, boton("Ver", "enlace", (ev) => { claveVista.textContent = clave; ev.currentTarget.remove(); })))),
        h("section", { clase: "ficha" }, h("h3", null, "Precio y pagos"),
          h("div", { clase: "cuentas" }, h("p", null, "Precio al cliente", h("b", null, moneda(o.precio))),
            o.pagos.map((p) => h("p", null, "Pago " + formatoDia(p.fecha) + " (" + nombreMetodo(p.metodo) + ")", h("b", null, moneda(p.monto)))),
            h("p", { clase: "fuerte" }, "Saldo", h("b", null, moneda(saldoOrden(o)))),
            puede("costos") && h("p", null, "Costo de piezas", h("b", null, moneda(costoPiezas(o)))), puede("costos") && h("p", null, "Ganancia", h("b", null, moneda(gananciaOrden(o)))),
            puede("comisiones") && o.tecnico && o.tecnicoPct > 0 && h("p", null, "Comision del tecnico (" + o.tecnicoPct + "%)", h("b", null, moneda(comisionOrden(o))))),
          h("p", null, o.aprobado ? pastilla("Precio aprobado por el cliente", "verde") : pastilla("Falta que el cliente apruebe el precio", "ambar"),
            !o.aprobado && abierta && boton("Marcar aprobado", "enlace", () => cambiar({ aprobado: true, fechaAprobado: ahoraISO() }, "Precio de " + moneda(o.precio) + " aprobado por el cliente")))),
        h("section", { clase: "ficha" }, h("h3", null, "Piezas usadas"),
          o.piezas.length === 0 && h("p", { clase: "nota" }, "Al agregar una pieza se descuenta sola del inventario."),
          o.piezas.map((p, n) => h("div", { clase: "renglon" }, h("span", null, p.cantidad + " x " + p.nombre, puede("costos") && h("small", null, "Costo " + moneda(p.costo))),
            abierta && boton("Devolver", "secundario", () => quitarPieza(o, n)))),
          abierta && boton("+ Usar pieza del inventario", "secundario", () => usarPieza(o))),
        h("section", { clase: "ficha" }, h("h3", null, "Pruebas"), verPruebas("Al recibir", o.pruebasEntrada), verPruebas("Al entregar", o.pruebasSalida),
          abierta && boton("Hacer pruebas de salida", "secundario", () => formulario({
            titulo: "Pruebas al entregar", campos: [camposPruebas("sal", o.pruebasSalida)], async alGuardar(d) { await cambiar({ pruebasSalida: leerPruebas(d, "sal") }, "Pruebas de salida hechas"); },
          }))),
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
  if (estado === "reparando" && !o.aprobado && !(await confirmar("El cliente todavia no ha aprobado el precio.", "Reparar igual"))) return;
  const nueva = conHistorial(o, nota, { estado, fechaListo: estado === "listo" ? ahoraISO() : "" });
  await guardar({ ordenes: [nueva] });
  refrescar();
  if (estado === "listo" && o.telefono && (await confirmar("Avisar a " + o.cliente + " por WhatsApp que su equipo esta listo?", "Avisar"))) avisarCliente(nueva, "listo");
}

async function usarPieza(o) {
  const a = await elegirArticulo({ titulo: "Pieza o producto a usar", inventario: "piezas", filtro: (x) => x.cantidad > 0 && !x.porImei });
  if (!a) return;
  const cantidad = a.cantidad === 1 ? 1 : Math.round(numero(await pedir("Cantidad", "Cuantas " + nombreCompleto(a) + "? (hay " + a.cantidad + ")", 1, { type: "number", min: 1, max: a.cantidad })));
  if (!(cantidad > 0)) return;
  if (cantidad > buscar("articulos", a.id).cantidad) return avisar("No hay tantas en el inventario.");
  const actual = buscar("ordenes", o.id);
  const m = moverStock([{ id: a.id, cantidad: -cantidad }], "Usada en " + folio(o));
  await guardar({
    articulos: m.articulos, movimientos: m.movimientos,
    ordenes: [conHistorial(actual, "Pieza usada: " + cantidad + " x " + nombreCompleto(a), { piezas: [...actual.piezas, { id: a.id, nombre: nombreCompleto(a), cantidad, costo: a.costo }] })],
  });
  refrescar();
}

async function quitarPieza(o, n) {
  const actual = buscar("ordenes", o.id);
  const p = actual.piezas[n];
  const como = await preguntar("Quitar " + p.nombre, h("p", { clase: "texto" }, "La pieza esta buena?"), [["Si, vuelve al inventario", "", "buena"], ["No, se daño (sigue contando su costo)", "secundario", "mala"], ["Cancelar", "secundario", null]]);
  if (!como) return;
  if (como === "mala") return avisar("La pieza queda en la orden, porque su costo es parte de esta reparacion. Si necesitas otra, agregala.");
  const m = moverStock([{ id: p.id, nombre: p.nombre, cantidad: p.cantidad }], "Devuelta de " + folio(o));
  await guardar({ articulos: m.articulos, movimientos: m.movimientos, ordenes: [conHistorial(actual, "Pieza devuelta al inventario: " + p.cantidad + " x " + p.nombre, { piezas: actual.piezas.filter((_, i) => i !== n) })] });
  refrescar();
  if (m.faltantes.length) avisar("Ese articulo ya no existe en el inventario: se quito de la orden, pero no se pudo devolver el stock.");
}

function entregarOrden(o) {
  o = buscar("ordenes", o.id);
  const saldo = saldoOrden(o);
  const firma = cuadroFirma();
  formulario({
    titulo: "Entregar " + folio(o), guardar: "Entregar equipo", ancho: "media",
    campos: [
      h("div", { clase: "cuentas" }, h("p", null, "Precio", h("b", null, moneda(o.precio))), h("p", null, "Ya pago", h("b", null, moneda(pagadoOrden(o)))), h("p", { clase: "fuerte" }, "Falta por cobrar", h("b", null, moneda(saldo)))),
      o.precio === 0 && !o.garantiaDe && h("p", { clase: "nota-aviso" }, "Esta orden tiene precio $0.00. Si vas a cobrar, cierra y ponle el precio en Editar."),
      saldo > 0 && dos(campo("Paga ahora", entradaDinero("monto", saldo, { required: true, max: saldo }), "Si paga menos, el resto queda en Pagos pendientes."), campo("Forma de pago", lista("metodo", METODOS))),
      (o.accesorios || []).length > 0 && marca("accesorios", "Accesorios devueltos: " + o.accesorios.join(", "), false, { required: true }),
      h("details", { clase: "mas-datos" }, h("summary", null, "Pruebas al entregar"), camposPruebas("sal", o.pruebasSalida)),
      seccion("Firma de quien retira", firma.nodo, boton("Borrar firma", "secundario", firma.limpiar)),
    ],
    async alGuardar(d) {
      const monto = saldo > 0 ? r2(numero(d.monto)) : 0;
      const fecha = ahoraISO();
      const nueva = conHistorial(buscar("ordenes", o.id), "Equipo entregado" + (monto > 0 ? ", pago " + moneda(monto) : "") + (saldo - monto > 0 ? ", queda debiendo " + moneda(r2(saldo - monto)) : ""), {
        estado: "entregado", fechaEntrega: fecha, pruebasSalida: leerPruebas(d, "sal"), firmaEntrega: firma.leer(), clave: null, // la clave se borra al entregar
        pagos: monto > 0 ? [...o.pagos, { fecha, monto, metodo: d.metodo }] : o.pagos,
      });
      if (nueva.tecnico && !nueva.tecnicoPct) nueva.tecnicoPct = cfg.comision.instalacion; // recibida cuando los tecnicos tenian 0%
      if (saldoOrden(nueva) === 0) nueva.fechaPagado = fecha;
      await guardar({ ordenes: [nueva], dinero: monto > 0 ? [anotarDinero("reparacion", monto, d.metodo, "Pago " + folio(o) + " de " + o.cliente, { ref: o.id })] : [] });
      refrescar();
      verReciboOrden(nueva);
    },
  });
}

function cancelarOrden(o) {
  o = buscar("ordenes", o.id);
  const pagado = pagadoOrden(o);
  formulario({
    titulo: "Cancelar " + folio(o), guardar: "Cancelar orden", ancho: "chica",
    campos: [
      campo("Motivo", entrada("motivo", "", { required: true, placeholder: "No tiene arreglo, el cliente no quiso..." })),
      o.piezas.length > 0 && marca("piezas", "Devolver al inventario las piezas usadas", true),
      pagado > 0 && dos(campo("Dinero que se devuelve", entradaDinero("devolver", pagado, { required: true, max: pagado }), "Pago " + moneda(pagado) + ". Lo que no devuelvas queda como cobro de diagnostico."), campo("Devolver en", lista("metodo", METODOS))),
    ],
    async alGuardar(d) {
      const devolver = pagado > 0 ? r2(numero(d.devolver)) : 0;
      const m = moverStock(d.piezas ? o.piezas.map((p) => ({ id: p.id, nombre: p.nombre, cantidad: p.cantidad })) : [], "Cancelada " + folio(o));
      const fecha = ahoraISO();
      await guardar({
        articulos: m.articulos, movimientos: m.movimientos,
        ordenes: [conHistorial(o, "Orden cancelada: " + d.motivo + (devolver > 0 ? ". Se devolvieron " + moneda(devolver) : ""), {
          estado: "cancelado", fechaEntrega: fecha, clave: null, piezas: d.piezas ? [] : o.piezas, precio: r2(pagado - devolver), pagos: devolver > 0 ? [...o.pagos, { fecha, monto: -devolver, metodo: d.metodo }] : o.pagos,
        })],
        dinero: devolver > 0 ? [anotarDinero("devolucion", -devolver, d.metodo, "Cancelada " + folio(o), { ref: o.id })] : [],
      });
      refrescar();
    },
  });
}

function verReciboOrden(o) {
  const entregado = o.estado === "entregado";
  const hoja = hojaRecibo({
    titulo: (entregado ? "Entrega " : "Orden ") + folio(o), fecha: entregado ? o.fechaEntrega : o.fecha, anulada: false,
    datos: [["Cliente", o.cliente + (o.telefono ? ", " + o.telefono : "")], ["Equipo", equipoTexto(o) + (o.color ? ", " + o.color : "")], o.imei && ["IMEI", o.imei], ["Falla", o.falla], ["Servicio", o.servicio],
      o.estadoFisico && ["Estado fisico", o.estadoFisico], ["Accesorios", (o.accesorios || []).join(", ") || "Ninguno"], !entregado && o.fechaPrometida && ["Fecha prometida", formatoDia(o.fechaPrometida)],
      o.garantiaDias > 0 && ["Garantia", entregado ? "hasta " + formatoDia(sumarDias(o.fechaEntrega, o.garantiaDias)) : o.garantiaDias + " dias desde la entrega"]],
    cuentas: [o.precio > 0 ? "Precio: " + moneda(o.precio) : "Precio: por definir segun diagnostico", pagadoOrden(o) > 0 && "Pagado: " + moneda(pagadoOrden(o))].filter((t) => !(entregado && o.precio === 0 && t && t.startsWith("Precio: por"))),
    total: "Saldo: " + moneda(saldoOrden(o)),
    notas: [cfg.recibo.garantiaReparacion, !entregado && cfg.retiro.limite > 0 && "Los equipos listos deben retirarse en un plazo de " + cfg.retiro.limite + " dias."], firma: entregado ? o.firmaEntrega : o.firma,
  });
  const texto = [cfg.negocio.nombre + ". Orden " + folio(o), "Equipo: " + equipoTexto(o), "Falla: " + o.falla, "Estado: " + estadoOrden(o.estado)[1], o.precio > 0 && "Precio: " + moneda(o.precio), "Saldo: " + moneda(saldoOrden(o))].filter(Boolean).join("\n");
  verRecibo("Recibo", hoja, o.telefono, texto);
}
