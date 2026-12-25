// ===== 4. CAJA: carrito, cobro, apertura y cierre, gastos =====

// ----- Carrito: se guarda solo, no se pierde al cambiar de pantalla ni al cerrar la app -----
const CLAVE_CARRITO = "vm_carrito";
const carritoVacio = () => ({ lineas: [], cliente: "", vendedor: "", metodo: "efectivo", fiado: false });
let carrito = carritoVacio();
try {
  const guardado = JSON.parse(localStorage.getItem(CLAVE_CARRITO));
  if (guardado && Array.isArray(guardado.lineas)) carrito = { ...carritoVacio(), ...guardado };
} catch {}

const unidadesCarrito = () => carrito.lineas.reduce((s, l) => s + l.cantidad, 0);
const cantidadEnCarrito = (id) => carrito.lineas.reduce((s, l) => s + (l.id === id ? l.cantidad : 0), 0);

// Precio final de UNA unidad despues de la rebaja. tipo: "monto" (pesos) o "pct" (%)
function precioConRebaja(precio, tipo, valor) {
  const rebaja = tipo === "pct" ? (precio * valor) / 100 : valor;
  return r2(Math.min(precio, Math.max(0, precio - rebaja)));
}
const precioLinea = (l) => l.precioFijo ?? precioConRebaja(buscar("articulos", l.id).precio, l.tipo, l.valor);
const totalCarrito = () => sumar(carrito.lineas, (l) => precioLinea(l) * l.cantidad);

// Nunca se puede vender mas de lo que hay: corrige el carrito si el stock cambio
function ajustarCarrito() {
  const usado = new Map();
  const combosRotos = new Set();
  for (const l of carrito.lineas) {
    const a = buscar("articulos", l.id);
    const libre = a ? a.cantidad - (usado.get(l.id) || 0) : 0;
    if (a?.porImei) {
      l.imeis = (l.imeis || []).filter((i) => a.imeis.some((x) => x.imei === i));
      l.cantidad = l.imeis.length;
    } else if (l.cantidad > libre) {
      if (l.combo) combosRotos.add(l.combo.grupo);
      l.cantidad = Math.max(0, libre);
    }
    usado.set(l.id, (usado.get(l.id) || 0) + l.cantidad);
  }
  carrito.lineas = carrito.lineas.filter((l) => l.cantidad > 0 && !(l.combo && combosRotos.has(l.combo.grupo)));
}

function cambioCarrito() {
  ajustarCarrito();
  localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
  const n = unidadesCarrito();
  for (const c of document.querySelectorAll(".contador-caja")) { c.textContent = n; c.hidden = n === 0; }
}

async function agregarAlCarrito(a, imei) {
  a = buscar("articulos", a.id);
  if (a && !seVende(a)) return mostrarAviso("Es un consumible: no se vende en la caja");
  if (!a || a.cantidad - cantidadEnCarrito(a.id) <= 0) return mostrarAviso("No quedan mas unidades");
  if (a.precio === 0 && !(await confirmar('"' + nombreCompleto(a) + '" no tiene ' + nombrePrecio(a.inventario).toLowerCase() + '. Se agregaria en $0.00.', "Agregar igual"))) return;
  let linea = carrito.lineas.find((l) => l.id === a.id && !l.combo);
  if (a.porImei) {
    const puestos = new Set(linea?.imeis);
    const libres = a.imeis.map((i) => i.imei).filter((i) => !puestos.has(i));
    const elegido = imei || (libres.length === 1 ? libres[0]
      : await preguntar("Cual telefono?", h("p", { clase: "nota" }, nombreCompleto(a)), libres.map((i) => [i, "secundario", i])));
    if (!elegido || puestos.has(elegido)) return;
    linea = carrito.lineas.find((l) => l.id === a.id && !l.combo);
    if (!linea) carrito.lineas.push(linea = { id: a.id, cantidad: 0, tipo: "monto", valor: 0, imeis: [] });
    linea.imeis.push(elegido);
    linea.cantidad = linea.imeis.length;
  } else if (linea) linea.cantidad += 1;
  else carrito.lineas.push({ id: a.id, cantidad: 1, tipo: "monto", valor: 0 });
  cambioCarrito();
  refrescar();
  mostrarAviso("Agregado a la caja");
}

// Reparte el precio del combo entre sus articulos, en proporcion a lo que cuesta cada uno
function agregarCombo(c) {
  const suelto = precioSuelto(c);
  if (c.items.some((i) => { const a = buscar("articulos", i.id); return !a || a.cantidad - cantidadEnCarrito(i.id) < i.cantidad; })) {
    return avisar("No hay stock suficiente para este combo.");
  }
  const grupo = nuevoId();
  let resto = c.precio;
  // los de una sola unidad van al final: el ultimo absorbe los centavos que sobren
  const items = [...c.items].sort((x, y) => y.cantidad - x.cantidad);
  items.forEach((i, n) => {
    const a = buscar("articulos", i.id);
    const ultimo = n === items.length - 1;
    const precioFijo = Math.max(0, ultimo ? r2(resto / i.cantidad) : r2(suelto ? (a.precio / suelto) * c.precio : 0));
    resto = r2(resto - precioFijo * i.cantidad);
    carrito.lineas.push({ id: i.id, cantidad: i.cantidad, tipo: "monto", valor: 0, precioFijo, combo: { grupo, nombre: c.nombre } });
  });
  cambioCarrito();
  refrescar();
  mostrarAviso("Combo agregado");
}

let caraCaja = "productos";
VISTAS.caja = {
  titulo: "Caja", ico: "caja", permiso: "caja",
  dibujar(cont) {
    const buscador = h("input", { type: "search", placeholder: "Buscar o escanear codigo", "aria-label": "Buscar articulo para vender" });
    const resultados = h("div", { clase: "productos" });
    const columna = h("section", { clase: "caja-carrito", "aria-label": "Carrito" });
    const zona = h("div", { clase: "caja-dos" }, h("section", { clase: "caja-productos", "aria-label": "Productos" }, h("div", { clase: "buscar" }, buscador), resultados), columna);
    const tabs = h("div");
    const estadoCaja = h("div");

    const pintarProductos = () => {
      const combos = db.combos.filter((c) => coincide(buscador.value, c.nombre, "combo")).sort(porNombre);
      const articulos = db.articulos.filter((a) => seVende(a) && coincide(buscador.value, textoArticulo(a)))
        .sort((a, b) => (a.cantidad === 0) - (b.cantidad === 0) || porNombre(a, b));
      listaPorPartes(resultados, [...combos, ...articulos], (x) => {
        if (x.items) return h("button", { type: "button", clase: "producto combo", disabled: combosPosibles(x) < 1, onclick: () => agregarCombo(x) },
          h("div", { clase: "mini sin-foto" }, icono("mas")), h("span", null, h("strong", null, x.nombre), h("small", null, "Combo, ahorra " + moneda(r2(precioSuelto(x) - x.precio)))), h("b", null, moneda(x.precio)));
        const libres = x.cantidad - cantidadEnCarrito(x.id);
        return h("button", { type: "button", clase: "producto", disabled: libres <= 0, onclick: () => agregarAlCarrito(x) },
          foto(x, "mini"), h("span", null, h("strong", null, nombreCompleto(x)),
            h("small", null, x.cantidad === 0 ? "Agotado" : libres === 0 ? "Todo en el carrito" : "Quedan " + libres + (x.ubicacion ? " en " + x.ubicacion : ""))),
          h("b", null, moneda(x.precio)));
      }, "Ningun articulo coincide.", 30);
    };

    const pintarCarrito = () => {
      const total = totalCarrito();
      const lineas = carrito.lineas.map((l) => filaCarrito(l));
      const nombres = vendedores();
      if (!nombres.includes(carrito.vendedor)) carrito.vendedor = nombres.includes(usuarioNombre()) ? usuarioNombre() : nombres.length === 1 ? nombres[0] : "";
      const guardarCampo = (clave) => (ev) => { carrito[clave] = ev.target.type === "checkbox" ? ev.target.checked : ev.target.value; cambioCarrito(); };
      const cliente = h("input", { type: "text", maxlength: 60, list: "clientes-caja", value: carrito.cliente, placeholder: "Cliente (opcional)", "aria-label": "Cliente", onchange: guardarCampo("cliente") });
      const vendedor = lista("vendedor", [["", nombres.length ? "Elige el vendedor" : "Sin vendedores"], ...nombres], carrito.vendedor, { "aria-label": "Vendedor", onchange: guardarCampo("vendedor") });
      const metodo = lista("metodo", METODOS, carrito.metodo, { "aria-label": "Forma de pago", onchange: (ev) => { guardarCampo("metodo")(ev); calcular(); } });
      const recibido = h("input", { type: "number", inputmode: "decimal", min: 0, step: "0.01", placeholder: carrito.fiado ? "Abona hoy (opcional)" : "Paga con", "aria-label": carrito.fiado ? "Abono" : "Paga con" });
      const devuelta = h("p", { clase: "devuelta" });
      const calcular = () => {
        recibido.hidden = !carrito.fiado && carrito.metodo !== "efectivo";
        const n = numero(recibido.value);
        devuelta.textContent = !n ? "" : carrito.fiado ? "Queda debiendo " + moneda(Math.max(0, r2(total - n)))
          : recibido.hidden ? "" : n >= total ? "Devuelta: " + moneda(r2(n - total)) : "Faltan " + moneda(r2(total - n));
      };
      recibido.addEventListener("input", calcular);
      const cobrar = boton(carrito.fiado ? "Vender fiado" : "Cobrar " + moneda(total), "rojo grande", async () => {
        cobrar.disabled = true; // evita cobrar dos veces
        try { await finalizarVenta(carrito.fiado ? numero(recibido.value) : 0); } finally { cobrar.disabled = false; }
      });
      cobrar.disabled = lineas.length === 0;
      columna.replaceChildren(
        h("h2", null, "Carrito"),
        lineas.length ? h("div", { clase: "lista" }, lineas) : h("p", { clase: "vacio" }, "El carrito esta vacio. Toca un producto para agregarlo."),
        h("div", { clase: "cobro" },
          h("div", { clase: "con-boton" }, cliente, h("datalist", { id: "clientes-caja" }, db.clientes.map((c) => h("option", { value: c.nombre }, c.telefono))),
            puede("clientes") && boton("+", "secundario", async () => {
              const c = await editarCliente(null, buscarCliente(cliente.value) ? {} : { nombre: cliente.value });
              if (c) { carrito.cliente = c.nombre; cambioCarrito(); pintarCarrito(); }
            })),
          h("div", { clase: "con-boton" }, vendedor, puede("ajustes") && boton("+", "secundario", async () => {
            const nombre = await pedir("Nuevo vendedor", "Nombre", "", { maxlength: 40 });
            if (!nombre) return;
            const ya = db.equipo.find((e) => simple(e.nombre) === simple(nombre));
            await guardar({ equipo: [ya ? { ...ya, activo: true } : { id: nuevoId(), nombre, rol: "vendedor", activo: true }] });
            carrito.vendedor = ya ? ya.nombre : nombre;
            cambioCarrito(); pintarCarrito();
          })),
          dos(metodo, recibido), devuelta,
          marca("fiado", "Fiado (paga despues)", carrito.fiado, { onchange: (ev) => { guardarCampo("fiado")(ev); pintarCarrito(); } }),
          h("div", { clase: "total" }, h("span", null, "Total"), h("strong", null, moneda(total))),
          cobrar,
          lineas.length > 0 && boton("Vaciar carrito", "secundario", async () => {
            if (!(await confirmar("Quitar todo del carrito?", "Vaciar", true))) return;
            carrito = { ...carritoVacio(), vendedor: carrito.vendedor };
            cambioCarrito(); pintar();
          })));
      calcular();
    };
    const verCara = (c) => { caraCaja = c; zona.dataset.cara = c; };
    const pintar = () => {
      cambioCarrito();
      tabs.replaceChildren(pestanas([["productos", "Productos"], ["carrito", "Carrito (" + unidadesCarrito() + ") " + moneda(totalCarrito())]], caraCaja, verCara));
      tabs.className = "solo-movil";
      const t = turnoAbierto();
      estadoCaja.replaceChildren(...(!puede("turno") ? [] : [t
        ? h("div", { clase: "caja-barra abierta" }, h("span", null, "Caja abierta. En la gaveta: ", h("b", null, moneda(efectivoEsperado(t)))), boton("Cerrar caja", "secundario", cerrarCaja))
        : h("div", { clase: "caja-barra" }, h("span", null, "La caja no esta abierta."), botonesAbrir())]));
      pintarProductos();
      pintarCarrito();
    };
    buscador.addEventListener("input", esperar(pintarProductos));
    // Un lector de codigo de barras escribe el codigo y pulsa Enter
    buscador.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" || !buscador.value.trim()) return;
      const codigo = simple(buscador.value.trim());
      const a = db.articulos.find((x) => simple(x.sku) === codigo || x.imeis.some((i) => i.imei === codigo));
      if (!a) return;
      buscador.value = "";
      agregarAlCarrito(a, a.imeis.some((i) => i.imei === codigo) ? codigo : undefined);
    });
    agregar(cont, estadoCaja, tabs, zona);
    verCara(caraCaja);
    pintar();
    return pintar;
  },
};

function filaCarrito(l) {
  const a = buscar("articulos", l.id);
  const precio = precioLinea(l);
  const cambiar = (n) => {
    if (n > 0 && a.porImei) return agregarAlCarrito(a);
    if (a.porImei) l.imeis.pop();
    l.cantidad += n;
    cambioCarrito(); refrescar();
  };
  const quitar = () => {
    carrito.lineas = carrito.lineas.filter((x) => (l.combo ? x.combo?.grupo !== l.combo.grupo : x !== l));
    cambioCarrito(); refrescar();
  };
  const valor = h("input", { type: "number", min: 0, step: "0.01", inputmode: "decimal", value: l.valor || "", placeholder: "Rebaja c/u", "aria-label": "Rebaja por unidad de " + a.nombre });
  const tipo = lista("tipo", [["monto", "$"], ["pct", "%"]], l.tipo, { "aria-label": "Tipo de rebaja de " + a.nombre });
  const rebajar = () => {
    l.tipo = tipo.value;
    l.valor = Math.min(l.tipo === "pct" ? 100 : a.precio, Math.max(0, numero(valor.value)));
    cambioCarrito(); refrescar();
  };
  valor.addEventListener("change", rebajar);
  tipo.addEventListener("change", rebajar);
  return h("div", { clase: "linea" },
    h("div", { clase: "linea-texto" }, h("strong", null, nombreCompleto(a)),
      h("small", null, l.cantidad + " x " + moneda(precio) + (precio < a.precio ? " (antes " + moneda(a.precio) + ")" : "")),
      l.combo && pastilla("Combo " + l.combo.nombre, "morado"),
      a.porImei && h("small", null, "IMEI " + l.imeis.join(", ")),
      puede("costos") && precio < a.costo && h("small", { clase: "malo" }, "Debajo del costo")),
    h("strong", null, moneda(r2(precio * l.cantidad))),
    l.combo ? h("div", { clase: "linea-abajo" }, boton("Quitar combo", "secundario", quitar))
      : h("div", { clase: "linea-abajo" },
        h("div", { clase: "contador" }, h("button", { type: "button", clase: "secundario", "aria-label": "Quitar una unidad", onclick: () => cambiar(-1) }, "\u2212"),
          h("span", null, String(l.cantidad)),
          h("button", { type: "button", clase: "secundario", "aria-label": "Agregar una unidad", disabled: cantidadEnCarrito(a.id) >= a.cantidad, onclick: () => cambiar(1) }, "+")),
        valor, tipo),
    a.inventario === "piezas" && quienInstala(l, a));
}
// Una pieza se cobra con instalacion: hay que decir quien la instala (gana su parte) o que se vende sola
const SIN_INSTALAR = "-";
function quienInstala(l, a) {
  const nombres = tecnicos();
  if (nombres.length === 0) return h("small", { clase: "linea-instala" }, "Sin tecnicos registrados. Agregalos en Ajustes, Equipo y permisos, para calcular su parte.");
  if (l.tecnico && l.tecnico !== SIN_INSTALAR && !nombres.includes(l.tecnico)) l.tecnico = "";
  return h("div", { clase: "linea-instala" }, lista("tecnico", [["", "Quien la instala?"], ...nombres.map((n) => [n, "Instala " + n]), [SIN_INSTALAR, "Sin instalacion"]], l.tecnico || "",
    { "aria-label": "Quien instala " + a.nombre, onchange: (ev) => { l.tecnico = ev.target.value; cambioCarrito(); } }));
}

const buscarCliente = (nombre) => db.clientes.find((c) => simple(c.nombre).trim() === simple(nombre).trim());

async function finalizarVenta(abonoEscrito) {
  ajustarCarrito();
  if (carrito.lineas.length === 0) return;
  if (cfg.exigirCaja && !turnoAbierto()) return avisar("Abre la caja antes de vender. Esta en Caja y gastos.");
  if (!carrito.vendedor && vendedores().length > 0) return avisar("Elige el vendedor antes de cobrar.");
  const lineas = carrito.lineas.map((l) => ({ ...l, a: buscar("articulos", l.id), precio: precioLinea(l) }));
  const sinDecir = tecnicos().length > 0 && lineas.find((l) => l.a.inventario === "piezas" && !(l.tecnico === SIN_INSTALAR || tecnicos().includes(l.tecnico)));
  if (sinDecir) return avisar('Elige quien instala "' + nombreCompleto(sinDecir.a) + '", o marca "Sin instalacion".');
  const conPerdida = lineas.filter((l) => l.precio < l.a.costo);
  if (conPerdida.length > 0 && !(await confirmar("Se venderia por debajo del costo: " + conPerdida.map((l) => l.a.nombre).join(", ") + ".", "Autorizar"))) return;

  const total = totalCarrito();
  const abono = r2(Math.max(0, abonoEscrito));
  const fiado = carrito.fiado && abono < total;
  const nombre = carrito.cliente.trim();
  if (fiado && !nombre) return avisar("Escribe el nombre del cliente para fiar.");
  const unidades = unidadesCarrito();
  if (!(await confirmar((fiado ? "FIADO: queda debiendo " + moneda(r2(total - abono)) + ". Total " : "Cobrar ") + moneda(total) + " por " + plural(unidades, "unidad", "unidades") +
    " (" + nombreMetodo(carrito.metodo) + ").", fiado ? "Vender fiado" : "Cobrar"))) return;

  // La venta guarda precio, costo y comision de ESTE momento: cambiar el articulo despues no la altera
  const fecha = ahoraISO();
  const venta = {
    id: nuevoId(), fecha, total, inventario: "telefonos", ...conSerie(),
    numero: siguiente("ventas", "numero", (v) => v.inventario !== "piezas"),
    cliente: nombre, clienteId: buscarCliente(nombre)?.id || "", vendedor: carrito.vendedor, metodo: carrito.metodo, turnoId: turnoAbierto()?.id || null,
    items: lineas.map((l) => ({
      ...(l.a.inventario === "piezas" && tecnicos().includes(l.tecnico) ? { tecnico: l.tecnico, comisionPct: cfg.comision.instalacion } : { comisionPct: l.a.inventario === "piezas" ? 0 : cfg.comision.telefonos }),
      id: l.id, nombre: nombreCompleto(l.a), categoria: l.a.categoria, inventario: l.a.inventario, cantidad: l.cantidad, precio: l.precio, precioLista: l.a.precio,
      rebaja: r2(Math.max(0, l.a.precio - l.precio)), costo: l.a.costo,
      ...(l.a.garantiaDias ? { garantiaDias: l.a.garantiaDias } : {}), ...(l.a.porImei ? { imeis: [...l.imeis] } : {}), ...(l.combo ? { combo: l.combo.nombre } : {}),
    })),
  };
  if (fiado) { venta.fiado = true; venta.abonos = abono > 0 ? [{ fecha, monto: abono, metodo: carrito.metodo }] : []; }

  try {
    const m = moverStock(lineas.map((l) => ({ id: l.id, cantidad: -l.cantidad, quitar: l.imeis })), "Venta " + numeroFactura(venta));
    const cobrado = fiado ? abono : total;
    await guardar({
      articulos: m.articulos, movimientos: m.movimientos, ventas: [venta],
      dinero: cobrado > 0 ? [anotarDinero("venta", cobrado, carrito.metodo, "Factura " + numeroFactura(venta), { ref: venta.id })] : [],
    });
  } catch (error) {
    return avisar("No se pudo registrar la venta. No se hizo ningun cambio.\n" + (error?.message || ""));
  }
  carrito = { ...carritoVacio(), vendedor: carrito.vendedor };
  caraCaja = "productos";
  cambioCarrito();
  navegar();
  mostrarAviso("Venta registrada: " + moneda(total));
  verReciboVenta(venta);
}

// ===== Apertura, cierre, cuadre y gastos =====
const TIPOS_DINERO = {
  venta: "Venta", abono: "Abono", reparacion: "Reparacion", gasto: "Gasto", devolucion: "Devolucion", anulacion: "Venta anulada",
  entrada: "Entrada de dinero", retiro: "Retiro de dinero", compra: "Compra a proveedor", comision: "Pago de comision",
};
const dineroDe = (turno) => db.dinero.filter((d) => d.turnoId === turno.id);
const porMetodo = (movs, metodo) => sumar(movs.filter((d) => d.metodo === metodo), (d) => d.monto);
const efectivoEsperado = (t) => r2(t.fondo + porMetodo(dineroDe(t), "efectivo"));

const renglonDinero = (d) => h("div", { clase: "renglon" + (d.anulado ? " tachado" : "") },
  h("span", null, d.detalle || TIPOS_DINERO[d.tipo], h("small", null, [formatoFecha(d.fecha), TIPOS_DINERO[d.tipo] + (d.categoria ? " (" + d.categoria + ")" : ""), nombreMetodo(d.metodo), d.usuario].filter(Boolean).join(". "))),
  h("strong", { clase: d.monto < 0 ? "malo" : "bueno" }, moneda(d.monto)),
  d.tipo === "gasto" && !d.anulado && boton("Anular", "secundario", async () => {
    if (!(await confirmar("Anular este gasto de " + moneda(-d.monto) + "?\nEl dinero vuelve a contar en la caja.", "Anular gasto", true))) return;
    // Si la caja de ese dia ya cerro, la devolucion entra en la caja de hoy: un cierre hecho no se cambia
    const abierto = !d.turnoId || turnoAbierto()?.id === d.turnoId;
    await guardar({ dinero: abierto ? [{ ...d, anulado: true, montoOriginal: d.monto, monto: 0 }]
      : [{ ...d, anulado: true }, anotarDinero("entrada", -d.monto, d.metodo, "Gasto anulado: " + (d.detalle || d.categoria))] });
    refrescar();
  }));

VISTAS.turno = {
  titulo: "Caja y gastos", ico: "dinero", permiso: "turno",
  dibujar(cont) {
    const pintar = () => {
      const t = turnoAbierto();
      const hoy = db.dinero.filter((d) => fechaLocal(d.fecha) === fechaLocal());
      const movs = (t ? dineroDe(t) : hoy).slice().sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
      const listaMovs = h("div", { clase: "lista" });
      const cierres = h("div", { clase: "lista" });
      rellenar(cont, 
        h("section", { clase: "caja-estado " + (t ? "abierta" : "") },
          h("div", null, h("h2", null, t ? "Caja abierta" : "Caja cerrada"),
            h("p", null, t ? "Desde " + formatoFecha(t.apertura) + (t.usuario ? " por " + t.usuario : "") : "Abre la caja con el efectivo que tienes para dar devuelta.")),
          t && h("strong", null, moneda(efectivoEsperado(t)), h("small", null, "efectivo que debe haber")),
          t ? boton("Cerrar caja", "rojo", cerrarCaja) : botonesAbrir()),
        h("div", { clase: "acciones-vista" }, boton("+ Registrar gasto", "", nuevoGasto),
          boton("Entrada de dinero", "secundario", () => moverEfectivo("entrada")), boton("Retiro de dinero", "secundario", () => moverEfectivo("retiro"))),
        h("div", { clase: "datos" },
          METODOS.map(([id, nombre]) => dato(nombre, moneda(porMetodo(movs, id)))),
          dato("Gastos", moneda(-sumar(movs.filter((d) => d.tipo === "gasto"), (d) => d.monto)), "malo")),
        h("h2", null, t ? "Movimientos de esta caja" : "Movimientos de hoy"), listaMovs,
        h("h2", null, "Cierres anteriores"), cierres);
      listaPorPartes(listaMovs, movs, renglonDinero, "Todavia no hay movimientos.");
      listaPorPartes(cierres, db.turnos.filter((x) => x.cierre).sort((a, b) => Date.parse(b.cierre) - Date.parse(a.cierre)), (x) =>
        h("button", { type: "button", clase: "fila-elegir", onclick: () => verCierre(x) },
          h("span", null, h("strong", null, formatoFecha(x.cierre)), h("small", null, "Abrio con " + moneda(x.fondo) + ", cerro con " + moneda(x.contado))),
          pastilla(x.diferencia === 0 ? "Cuadrada" : (x.diferencia > 0 ? "Sobran " : "Faltan ") + moneda(Math.abs(x.diferencia)), x.diferencia === 0 ? "verde" : x.diferencia > 0 ? "ambar" : "rojo")),
      "Todavia no hay cierres.", 10);
    };
    pintar();
    return pintar;
  },
};

const ultimoCierre = () => db.turnos.filter((t) => t.cierre).sort((a, b) => Date.parse(b.cierre) - Date.parse(a.cierre))[0];
let abriendo = false; // evita abrir dos veces con un doble toque
async function abrirCon(fondo) {
  if (abriendo || turnoAbierto()) return;
  abriendo = true;
  try {
    await guardar({ turnos: [{ id: nuevoId(), apertura: ahoraISO(), usuario: usuarioNombre(), fondo: r2(fondo) }] });
  } catch (error) {
    return avisar("No se pudo abrir la caja.\n" + (error?.message || ""));
  } finally { abriendo = false; }
  refrescar();
  mostrarAviso("Caja abierta con " + moneda(fondo));
}
// Un toque: abre con lo que quedo en el ultimo cierre
function botonesAbrir() {
  const ultimo = ultimoCierre();
  return ultimo ? [boton("Abrir con " + moneda(ultimo.contado), "rojo", () => abrirCon(ultimo.contado)), boton("Otro monto", "secundario", abrirTurno)] : [boton("Abrir caja", "rojo", abrirTurno)];
}

function abrirTurno() {
  const ultimo = ultimoCierre();
  formulario({
    titulo: "Abrir caja", guardar: "Abrir caja", ancho: "chica",
    campos: [campo("Efectivo inicial", entradaDinero("fondo", "", { required: true }), ultimo ? "Al ultimo cierre habia " + moneda(ultimo.contado) + "." : "El dinero que hay ahora en la gaveta.")],
    async alGuardar(d) { await abrirCon(numero(d.fondo)); },
  });
}

const resumenTurno = (t) => {
  const movs = dineroDe(t);
  const tipos = Object.keys(TIPOS_DINERO).map((tipo) => [TIPOS_DINERO[tipo], porMetodo(movs.filter((d) => d.tipo === tipo), "efectivo")]).filter(([, n]) => n !== 0);
  return h("div", { clase: "cuentas" },
    h("p", null, "Efectivo inicial", h("b", null, moneda(t.fondo))), tipos.map(([n, m]) => h("p", null, n, h("b", null, moneda(m)))),
    h("p", { clase: "fuerte" }, "Efectivo que debe haber", h("b", null, moneda(t.esperado ?? efectivoEsperado(t)))),
    METODOS.slice(1).map(([id, n]) => h("p", null, n + " (no esta en la gaveta)", h("b", null, moneda(porMetodo(movs, id))))));
};

// Muestra el total que debe haber. Si coincide, se cierra con un toque; si no, se escribe lo contado.
function cerrarCaja() {
  const t = turnoAbierto();
  if (!t) return;
  const esperado = efectivoEsperado(t);
  const movs = dineroDe(t);
  const dif = h("p", { clase: "devuelta" });
  const contado = entradaDinero("contado", "", { required: true });
  const nota = area("nota", "", { rows: 2, placeholder: "Por ejemplo, por que falta o sobra" });
  contado.addEventListener("input", () => {
    const n = r2(numero(contado.value) - esperado);
    dif.textContent = contado.value === "" ? "" : n === 0 ? "Cuadra perfecto" : (n > 0 ? "Sobran " : "Faltan ") + moneda(Math.abs(n));
    dif.classList.toggle("malo", n < 0 && contado.value !== "");
  });
  const cerrar = async (monto) => {
    const actual = buscar("turnos", t.id);
    if (!actual || actual.cierre) { await avisar("Esta caja ya se cerro en otro equipo."); return; }
    const debe = efectivoEsperado(actual); // por si entro una venta de otro equipo mientras contabas
    const diferencia = r2(monto - debe);
    await guardar({ turnos: [{ ...actual, cierre: ahoraISO(), cerradoPor: usuarioNombre(), esperado: debe, contado: r2(monto), diferencia, nota: nota.value.trim() }] });
    refrescar();
    mostrarAviso("Caja cerrada con " + moneda(monto) + (diferencia === 0 ? ". Cuadra perfecto" : (diferencia > 0 ? ". Sobran " : ". Faltan ") + moneda(Math.abs(diferencia))));
    if (cfg.respaldo.cada === "cierre") respaldoAutomatico(true);
  };
  const exacto = boton("Cuadra: cerrar con " + moneda(esperado), "rojo grande", async () => {
    exacto.disabled = true;
    try { await cerrar(esperado); f.cerrar(); } catch (error) { await avisar("No se pudo cerrar la caja.\n" + (error?.message || "")); } finally { exacto.disabled = false; }
  });
  const f = formulario({
    titulo: "Cerrar caja", guardar: "Cerrar con lo que conte", ancho: "chica",
    campos: [
      h("div", { clase: "resultado-grande" }, h("span", null, "Debe haber en la gaveta"), h("strong", null, moneda(esperado)),
        h("small", null, "Abriste con " + moneda(t.fondo) + METODOS.slice(1).map(([id, n]) => ". " + n + " " + moneda(porMetodo(movs, id))).join(""))),
      esperado >= 0 && exacto,
      campo("Si no cuadra, escribe lo que contaste", contado), dif,
      h("details", { clase: "mas-datos" }, h("summary", null, "Detalle y nota"), resumenTurno(t), campo("Nota", nota))],
    alGuardar: (d) => cerrar(numero(d.contado)),
  });
}

function verCierre(t) {
  const hoja = h("div", { clase: "hoja" }, h("h3", null, "Cierre de caja"), h("p", null, "Apertura: " + formatoFecha(t.apertura)), h("p", null, "Cierre: " + formatoFecha(t.cierre) + (t.cerradoPor ? " por " + t.cerradoPor : "")),
    resumenTurno(t), h("div", { clase: "cuentas" }, h("p", null, "Efectivo contado", h("b", null, moneda(t.contado))), h("p", { clase: "fuerte" }, "Diferencia", h("b", null, moneda(t.diferencia)))), t.nota && h("p", null, "Nota: " + t.nota));
  ventana({ titulo: "Cierre de caja", cuerpo: [hoja, boton("Imprimir", "", () => imprimir(hoja.cloneNode(true)), "imprimir")] });
}

function nuevoGasto() {
  formulario({
    titulo: "Registrar gasto", ancho: "chica",
    campos: [
      campo("Monto", entradaDinero("monto", "", { required: true, min: 0.01 })), campo("Categoria", lista("categoria", cfg.categoriasGasto)),
      campo("Detalle", entrada("detalle", "", { placeholder: "En que se gasto" })), campo("Se pago con", lista("metodo", METODOS)),
      h("p", { clase: "nota" }, "La mercancia para vender no va aqui: registrala en Compras, para que no se reste dos veces de la ganancia."),
    ],
    async alGuardar(d) {
      await guardar({ dinero: [anotarDinero("gasto", -numero(d.monto), d.metodo, d.detalle, { categoria: d.categoria })] });
      refrescar();
      mostrarAviso("Gasto registrado");
    },
  });
}

function moverEfectivo(tipo) {
  formulario({
    titulo: TIPOS_DINERO[tipo], ancho: "chica",
    campos: [campo("Monto", entradaDinero("monto", "", { required: true, min: 0.01 })), campo("Motivo", entrada("detalle", "", { required: true }))],
    async alGuardar(d) {
      await guardar({ dinero: [anotarDinero(tipo, tipo === "retiro" ? -numero(d.monto) : numero(d.monto), "efectivo", d.detalle)] });
      refrescar();
    },
  });
}
