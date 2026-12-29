// ===== 17. DINERO: fondos separados, gastos fijos y banco de precios =====

// ----- Fondos: el dinero de accesorios, el de telefonos y el de reparaciones, cada uno por su lado -----
// La caja cuenta el efectivo de accesorios y lo general; el de telefonos y el de reparaciones se guardan aparte.
function zonaFondos() {
  if (!puedeVerFondos()) return null;
  const s = saldoFondos(), sinPoner = !db.dinero.some((d) => d.tipo === "fondo");
  return h("section", { clase: "ficha" }, h("h3", null, "Dinero de cada area"),
    h("div", { clase: "datos" }, Object.entries(AREAS).map(([id, nombre]) => dato(nombre, moneda(s[id]), s[id] < 0 ? "malo" : ""))),
    h("small", null, "Cada compra se paga con lo suyo: las piezas con lo de reparaciones, los telefonos con lo de telefonos y los accesorios con lo de ventas. General es lo que comparten, como el alquiler."),
    sinPoner && h("p", { clase: "nota-aviso" }, icono("alerta"), "Sale de sumar todo lo anotado en la app. Para empezar bien, pon cuanto hay hoy en cada una."),
    h("div", { clase: "acciones" }, puede("turno") && boton("Pasar dinero de una a otra", "secundario", traspasar), puede("ajustes") && boton("Poner cuanto hay", "secundario", ponerFondos)));
}
function traspasar() {
  const s = saldoFondos();
  formulario({
    titulo: "Pasar dinero", ancho: "chica",
    campos: [dos(campo("De", lista("de", Object.entries(AREAS), "ventas")), campo("A", lista("a", Object.entries(AREAS), "general"))), campo("Monto", entradaDinero("monto", "", { required: true, min: 0.01 }), Object.entries(AREAS).map(([id, n]) => n + ": " + moneda(s[id])).join(". ")), campo("Motivo", entrada("detalle", "", { required: true, placeholder: "Su parte del alquiler" })),
      marca("efectivo", "Tambien pase los billetes: sumar o restar el efectivo de la caja", false)],
    async alGuardar(d) {
      const monto = r2(numero(d.monto));
      if (d.de === d.a || !(monto > 0)) { await avisar("Elige dos areas distintas y un monto."); return false; }
      // sin billetes no pasa por la caja: solo cambia de cuenta
      const pase = nuevoId(), como = d.efectivo ? "efectivo" : "interno", turnoId = d.efectivo ? turnoAbierto()?.id || null : null;
      await guardar({ dinero: [anotarDinero("traspaso", -monto, como, d.detalle, { area: d.de, pase, turnoId }), anotarDinero("traspaso", monto, como, d.detalle, { area: d.a, pase, turnoId })] });
      refrescar();
    },
  });
}
function ponerFondos() {
  const s = saldoFondos();
  formulario({
    titulo: "Cuanto hay en cada area", ancho: "chica", campos: [h("p", { clase: "nota" }, "Cuenta el dinero de la tienda (efectivo y banco) y reparte cuanto es de cada parte. Desde ahora la app suma y resta sola."), Object.entries(AREAS).map(([id, n]) => campo(n, entradaDinero(id, s[id], { required: true, min: -99999999 })))],
    async alGuardar(d) {
      await guardar({ dinero: Object.keys(AREAS).map((area) => anotarDinero("fondo", r2(numero(d[area])), "interno", "Saldo de " + AREAS[area], { area, turnoId: null })) });
      refrescar();
    },
  });
}

// ----- Gastos fijos: alquiler, luz, internet, nomina, suscripciones -----
const CADA_FIJO = [["mes", "Cada mes"], ["quincena", "Cada quincena (15 y fin de mes)"], ["semana", "Cada semana"], ["año", "Cada año"]];
const diaTexto = (d) => fechaLocal(d.toISOString());
function siguienteFijo(f, desde) {
  const d = new Date(desde + "T12:00:00"), a = d.getFullYear(), m = d.getMonth();
  const ultimo = (x, y) => new Date(x, y + 1, 0).getDate();
  if (f.cada === "semana") return diaTexto(new Date(a, m, d.getDate() + 7, 12));
  if (f.cada === "quincena") { const fin = ultimo(a, m); return diaTexto(d.getDate() < 15 ? new Date(a, m, 15, 12) : d.getDate() < fin ? new Date(a, m, fin, 12) : new Date(a, m + 1, 15, 12)); }
  const [x, y] = f.cada === "año" ? [a + 1, m] : [a, m + 1];
  return diaTexto(new Date(x, y, Math.min(f.dia, ultimo(x, y)), 12)); // el 31 pasa a ser el 30 o el 28
}
const AVISO_FIJO = 3; // dias antes
const porPagar = () => db.fijos.filter((f) => f.activo !== false && f.proximo <= fechaLocal(sumarDias(ahoraISO(), f.auto ? 0 : AVISO_FIJO))).sort((a, b) => a.proximo.localeCompare(b.proximo));
const textoFijo = (f) => f.nombre + " " + moneda(f.monto) + (f.proximo < fechaLocal() ? ", vencio el " : f.proximo === fechaLocal() ? ", es hoy, " : ", el ") + formatoDia(f.proximo);
// El id sale del gasto y su fecha: si dos equipos lo registran a la vez, queda uno solo
const gastoFijo = (f, monto, metodo, extra) => anotarDinero("gasto", -monto, metodo, f.nombre + " (" + formatoDia(f.proximo) + ")", { id: "fijo-" + f.id + "-" + f.proximo, categoria: f.categoria, area: f.area || "general", fijoId: f.id, ...extra });

// Los automaticos (nunca los de efectivo: eso cambiaria la gaveta sin que nadie sacara el dinero)
async function registrarFijos() {
  if (!puede("turno")) return;
  const dinero = [], fijos = [];
  for (const f of db.fijos) {
    if (!f.auto || f.activo === false || f.metodo === "efectivo") continue;
    let x = f;
    for (let n = 0; n < 60 && x.proximo <= fechaLocal(); n++) {
      if (!buscar("dinero", "fijo-" + x.id + "-" + x.proximo)) dinero.push(gastoFijo(x, x.monto, x.metodo, { fecha: new Date(x.proximo + "T12:00:00").toISOString(), turnoId: null, auto: true }));
      x = { ...x, proximo: siguienteFijo(x, x.proximo) };
    }
    if (x !== f) fijos.push(x);
  }
  if (!fijos.length) return;
  await guardar({ dinero, fijos });
  refrescar();
  if (dinero.length) mostrarAviso(plural(dinero.length, "gasto fijo registrado", "gastos fijos registrados"));
}
function pagarFijo(f) {
  formulario({
    titulo: "Pagar " + f.nombre, guardar: "Registrar pago", ancho: "chica",
    campos: [campo("Monto", entradaDinero("monto", f.monto, { required: true, min: 0.01 }), "Si vino distinto este mes, cambialo aqui."), campo("Se pago con", lista("metodo", metodos(), f.metodo)), h("p", { clase: "nota" }, "Corresponde al " + formatoDia(f.proximo) + ".")],
    async alGuardar(d) {
      const actual = buscar("fijos", f.id);
      if (actual.proximo !== f.proximo) { await avisar("Ese pago ya se registro en otro equipo."); return true; }
      await guardar({ dinero: [gastoFijo(actual, r2(numero(d.monto)), d.metodo)], fijos: [{ ...actual, proximo: siguienteFijo(actual, actual.proximo) }] });
      refrescar();
      mostrarAviso("Pago registrado");
    },
  });
}
function editarFijo(f) {
  const metodo = lista("metodo", metodos(), f?.metodo || "transferencia"), auto = marca("auto", "Registrarlo solo cuando llegue la fecha", f?.auto), aviso = h("p", { clase: "nota" });
  const calcular = () => { const caja = metodo.value === "efectivo", x = auto.querySelector("input"); x.disabled = caja; if (caja) x.checked = false; aviso.textContent = caja ? "En efectivo la app solo avisa: tu confirmas cuando sacas el dinero de la caja." : "Si no lo marcas, la app avisa " + AVISO_FIJO + " dias antes y tu lo confirmas."; };
  metodo.addEventListener("change", calcular);
  const v = formulario({
    titulo: f ? "Editar gasto fijo" : "Nuevo gasto fijo",
    campos: [campo("Que es", entrada("nombre", f?.nombre, { required: true, placeholder: "Alquiler, luz, internet, esquematicos, nomina" })), dos(campo("Monto", entradaDinero("monto", f?.monto ?? "", { required: true, min: 0.01 })), campo("Categoria", lista("categoria", [...new Set([...cfg.categoriasGasto, f?.categoria].filter(Boolean))], f?.categoria))),
      dos(campo("Se repite", lista("cada", CADA_FIJO, f?.cada || "mes")), campo("Proximo pago", entrada("proximo", f?.proximo || fechaLocal(), { type: "date", required: true }))), dos(campo("Se paga con", metodo), campo("De que dinero sale", lista("area", Object.entries(AREAS), f?.area || "general"))), auto, aviso, f && marca("activo", "Sigue activo", f.activo !== false)],
    extra: f && boton("Eliminar", "secundario peligro", async () => { if (await confirmar('Eliminar "' + f.nombre + '"?\nLo que ya se registro no se borra.', "Eliminar", true)) { await guardar({}, { fijos: [f.id] }); refrescar(); v.cerrar(); } }),
    async alGuardar(d) {
      await guardar({ fijos: [{ ...(f ? buscar("fijos", f.id) : { id: nuevoId() }), nombre: d.nombre, monto: r2(numero(d.monto)), categoria: d.categoria, cada: d.cada, proximo: d.proximo, dia: !f || f.proximo !== d.proximo ? Number(d.proximo.slice(8)) : f.dia, metodo: d.metodo, area: d.area, auto: !!d.auto && d.metodo !== "efectivo", activo: f ? d.activo : true }] });
      refrescar();
      await registrarFijos();
    },
  });
  calcular();
}
function zonaFijos() {
  if (!puede("turno")) return null;
  const mes = { mes: 1, quincena: 2, semana: 52 / 12, "año": 1 / 12 }, activos = db.fijos.filter((f) => f.activo !== false);
  return h("section", { clase: "ficha" }, h("h3", null, "Gastos fijos"),
    db.fijos.length === 0 ? h("p", { clase: "nota" }, "Alquiler, luz, internet, nomina... Ponlos una vez y la app te recuerda o los anota sola, para que la ganancia del reporte sea la de verdad.") : h("p", null, "Al mes: ", h("b", null, moneda(sumar(activos, (f) => f.monto * mes[f.cada])))),
    h("div", { clase: "lista" }, [...db.fijos].sort((a, b) => a.proximo.localeCompare(b.proximo)).map((f) => h("div", { clase: "renglon" }, h("span", null, f.nombre + ", " + moneda(f.monto), h("small", null, f.activo === false ? "Detenido" : CADA_FIJO.find((c) => c[0] === f.cada)[1] + ". Proximo: " + formatoDia(f.proximo) + (f.auto ? ". Se registra solo" : ""))),
      f.activo !== false && !f.auto && boton("Pagar", f.proximo <= fechaLocal() ? "rojo" : "secundario", () => pagarFijo(f)), boton("Editar", "secundario", () => editarFijo(f))))), boton("+ Agregar gasto fijo", "secundario", () => editarFijo()));
}

// ----- Banco de precios: lo que cobra cada proveedor por cada pieza -----
// Se llena solo al recibir una compra, y tambien se puede anotar a mano lo que cotizan.
const clavePrecio = (p) => p.articuloId || "n:" + simple(p.nombre).trim();
// Ultimo precio de cada proveedor, del mas barato al mas caro
function preciosDe(clave) {
  const ultimo = new Map();
  for (const p of db.precios) if (clavePrecio(p) === clave) { const k = p.proveedorId || simple(p.proveedor), u = ultimo.get(k); if (!u || p.fecha > u.fecha) ultimo.set(k, { ...p, antes: u || null }); else if (!u.antes || p.fecha > u.antes.fecha) u.antes = p; }
  return [...ultimo.values()].sort((a, b) => a.costo - b.costo);
}
const nombreProveedor = (p) => buscar("proveedores", p.proveedorId)?.nombre || p.proveedor || "Proveedor";
function pintarPrecios(caja, texto) {
  const grupos = new Map();
  for (const p of db.precios) { const k = clavePrecio(p); if (!grupos.has(k)) grupos.set(k, p.articuloId && buscar("articulos", p.articuloId) ? nombreCompleto(buscar("articulos", p.articuloId)) : p.nombre); }
  listaPorPartes(caja, [...grupos].map(([k, nombre]) => ({ k, nombre, precios: preciosDe(k) })).filter((g) => coincide(texto, g.nombre, ...g.precios.map(nombreProveedor))).sort(porNombre), (g) => {
    const barato = g.precios[0], caro = g.precios[g.precios.length - 1];
    return h("article", { clase: "ficha" }, h("strong", null, g.nombre), h("div", { clase: "lista" }, g.precios.map((p) => h("div", { clase: "renglon" },
      h("span", null, nombreProveedor(p), h("small", null, formatoDia(p.fecha) + (p.garantiaDias ? ", garantia " + p.garantiaDias + " dias" : "") + (p.antes && p.antes.costo !== p.costo ? ", antes " + moneda(p.antes.costo) : "") + (p.nota ? ". " + p.nota : ""))),
      p === barato && g.precios.length > 1 && pastilla("Mas barato", "verde"), h("strong", null, moneda(p.costo)), boton("Quitar", "enlace", async () => { if (await confirmar("Quitar este precio?", "Quitar", true)) { await guardar({}, { precios: [p.id] }); refrescar(); } })))),
      g.precios.length > 1 && caro.costo > barato.costo && h("small", null, "Comprando a " + nombreProveedor(barato) + " ahorras " + moneda(r2(caro.costo - barato.costo)) + " por unidad."), boton("+ Otro precio", "secundario", () => anotarPrecio({ articuloId: barato.articuloId, nombre: g.nombre })));
  }, db.precios.length === 0 ? "Se llena solo con cada compra que recibas. Tambien puedes anotar lo que te cotizan." : "Nada coincide.");
}
async function anotarPrecio(inicial = {}) {
  if (db.proveedores.length === 0) { await avisar("Primero agrega un proveedor."); return editarProveedor(); }
  let articuloId = inicial.articuloId || "";
  const nombre = entrada("nombre", inicial.nombre, { required: true, maxlength: 100, readonly: !!inicial.nombre });
  formulario({
    titulo: "Anotar precio", campos: [campo("Pieza o articulo", nombre), !inicial.nombre && boton("Elegir del inventario", "secundario", async () => { const a = await elegirArticulo({ titulo: "De que es el precio" }); if (a) { articuloId = a.id; nombre.value = nombreCompleto(a); nombre.readOnly = true; } }),
      campo("Proveedor", lista("proveedorId", [...db.proveedores].sort(porNombre).map((p) => [p.id, p.nombre]))), dos(campo("Costo por unidad", entradaDinero("costo", "", { required: true, min: 0.01 })), campo("Garantia que da (dias)", entradaEntero("garantiaDias", ""))), campo("Nota", entrada("nota", "", { placeholder: "Original, incell, copia" }))],
    async alGuardar(d) {
      await guardar({ precios: [{ id: nuevoId(), articuloId, nombre: d.nombre, proveedorId: d.proveedorId, proveedor: buscar("proveedores", d.proveedorId).nombre, costo: r2(numero(d.costo)), garantiaDias: Math.round(numero(d.garantiaDias)), nota: d.nota, fecha: ahoraISO() }] });
      refrescar();
    },
  });
}
