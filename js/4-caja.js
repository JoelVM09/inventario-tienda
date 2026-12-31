// ===== 4. CAJA: carrito, cobro, apertura y cierre, gastos =====

// ----- Carrito: se guarda solo, no se pierde al cambiar de pantalla ni al cerrar la app -----
const CLAVE_CARRITO = "vm_carrito";
const carritoVacio = () => ({ lineas: [], cliente: "", vendedor: "", metodo: "efectivo", fiado: false, puntos: false, cotizacion: "" });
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
// Garantia que se ofrece por defecto. Se puede cambiar en cada venta.
// Los protectores no llevan; los celulares y las piezas sin instalar usan la suya, y los demas accesorios la general.
const esCelular = (a) => !!a.porImei || a.imeis?.length > 0 || /^(celular|telefono)/.test(simple(a.categoria)); // sirve para un articulo y para lo vendido
const garantiaDe = (a, instalada) => a.garantiaDias || (instalada ? cfg.garantias.reparacion : a.inventario === "piezas" || esCelular(a) ? cfg.garantias.accesorios : tipoArticulo(a) === "Protector" ? 0 : cfg.garantias.diasAccesorio);
const garantiaLinea = (l) => { const a = buscar("articulos", l.id); return l.garantiaDias ?? garantiaDe(a, a.inventario === "piezas" && l.tecnico !== SIN_INSTALAR); };

// Los puntos del cliente funcionan como una rebaja repartida entre todo el carrito
function puntosCarrito() {
  const c = cfg.puntos.activo && buscarCliente(carrito.cliente);
  if (!c) return null;
  const tiene = puntosDe(c.id);
  const usa = alcanzanPuntos(tiene) ? Math.max(0, Math.min(tiene, Math.floor(totalCarrito() / cfg.puntos.valor))) : 0;
  return { tiene, usa, monto: r2(usa * cfg.puntos.valor) };
}
function preciosCobrados() {
  const p = carrito.puntos ? puntosCarrito() : null, total = totalCarrito();
  return carrito.lineas.map((l) => (p?.usa && total ? r2(precioLinea(l) * Math.max(0, 1 - p.monto / total)) : precioLinea(l)));
}
const totalACobrar = () => { const precios = preciosCobrados(); return sumar(carrito.lineas.map((l, n) => precios[n] * l.cantidad), (x) => x); };

// "Paga con" y la devuelta, calculada sola. Los botones son los billetes mas probables para ese total.
const BILLETES = [100, 200, 500, 1000, 2000];
function zonaDevuelta(total, metodo, textoVacio = "Paga con") {
  const recibido = h("input", { type: "number", inputmode: "decimal", min: 0, step: "0.01", placeholder: textoVacio, "aria-label": textoVacio });
  const devuelta = h("p", { clase: "devuelta", role: "status" });
  const billetes = h("div", { clase: "billetes" });
  const calcular = () => {
    const t = total(), efectivo = metodo() === "efectivo", n = numero(recibido.value);
    recibido.hidden = billetes.hidden = !efectivo || t <= 0;
    billetes.replaceChildren(...[...new Set([t, ...BILLETES.map((b) => Math.ceil(t / b) * b)])].sort((a, b) => a - b).slice(0, 5).map((b) => boton(b === t ? "Exacto" : moneda(b).replace(".00", ""), "secundario", () => { recibido.value = b; calcular(); })));
    devuelta.textContent = !n || !efectivo || t <= 0 ? "" : n >= t ? "Devuelta: " + moneda(r2(n - t)) : "Faltan " + moneda(r2(t - n));
    devuelta.classList.toggle("malo", !!n && n < t);
  };
  recibido.addEventListener("input", calcular);
  return { recibido, devuelta, billetes, calcular, valor: () => (recibido.hidden ? 0 : numero(recibido.value)) };
}

// Nunca se puede vender mas de lo que hay: corrige el carrito si el stock cambio
function ajustarCarrito() {
  const usado = new Map(), fotos = new Map();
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
    if (l.forro) { // la foto que se escogio pudo venderse en otro equipo: queda el forro general, sin foto
      const f = buscar("forros", l.forro), quedan = f ? f.cantidad - (fotos.get(l.forro) || 0) : 0;
      if (quedan <= 0) delete l.forro;
      else { l.cantidad = Math.min(l.cantidad, quedan); fotos.set(l.forro, (fotos.get(l.forro) || 0) + l.cantidad); }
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
  let linea = carrito.lineas.find((l) => l.id === a.id && !l.combo && !l.forro);
  if (a.porImei) {
    const puestos = new Set(linea?.imeis);
    const libres = a.imeis.map((i) => i.imei).filter((i) => !puestos.has(i)), conDetalle = (i) => textoTelefono(a.imeis.find((x) => x.imei === i));
    const elegido = imei || (libres.length === 1 ? libres[0]
      : await preguntar("Cual telefono?", h("p", { clase: "nota" }, nombreCompleto(a)), libres.map((i) => [conDetalle(i), "secundario", i])));
    if (!elegido || puestos.has(elegido)) return;
    linea = carrito.lineas.find((l) => l.id === a.id && !l.combo && !l.forro);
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
    carrito.lineas.push({ id: i.id, cantidad: i.cantidad, tipo: "monto", valor: 0, precioFijo, combo: { grupo, nombre: c.nombre }, ...(i.forro ? { forro: i.forro } : {}) });
  });
  cambioCarrito();
  refrescar();
  mostrarAviso("Combo agregado");
}

let caraCaja = "productos", parteVenta = "telefonos"; // accesorios y piezas se buscan por separado
const tipoVenta = { telefonos: "", piezas: "" }; // categoria elegida en cada parte ("" = todas)
const PARTES_VENTA = { telefonos: "Accesorios", piezas: "Piezas", combos: "Combos" };
VISTAS.caja = {
  titulo: "Caja", ico: "caja", permiso: "caja",
  dibujar(cont) {
    const buscador = h("input", { type: "search", placeholder: "Buscar o escanear codigo", "aria-label": "Buscar articulo para vender" });
    const resultados = h("div", { clase: "productos" }), enForros = h("div", { clase: "apilado forros-hallados" }), partes = h("div"), tipos = h("div", { clase: "chips deslizar", role: "group", "aria-label": "Tipo de producto" }), arriba = h("div", { clase: "productos" }), sugiere = h("div", { clase: "apilado sugeridos" });
    const columna = h("section", { clase: "caja-carrito", "aria-label": "Carrito" });
    const zona = h("div", { clase: "caja-dos" }, h("section", { clase: "caja-productos", "aria-label": "Productos" }, h("div", { clase: "buscar" }, buscador), partes, tipos, arriba, enForros, sugiere, resultados), columna);
    const tabs = h("div");
    const estadoCaja = h("div");

    const pintarProductos = () => {
      const busca = buscador.value.trim();
      const de = (inv) => db.articulos.filter((a) => a.inventario === inv && encuentra(busca, textoArticulo(a))).map((a) => [a, busca && dice(busca, a.nombre + " " + a.variante)]).sort(([a, x], [b, y]) => (a.cantidad <= 0) - (b.cantidad <= 0) || y - x || porNombre(a, b)).map(([a]) => a);
      const hay = { telefonos: de("telefonos"), piezas: de("piezas"), combos: db.combos.filter((c) => !c.general && encuentra(busca, c.nombre, "combo")).sort(porNombre) };
      // Los forros con su modelo estan en la biblioteca, no en el inventario: se buscan a la vez
      const quedan = (f) => f.cantidad - forroEnCarrito(f.id), abrirForros = (grupo, texto) => { grupoCaja = grupo; modeloCaja = texto; antesCaja = grupo ? busca : ""; escogerForro(); };
      const conForro = pintarForrosHallados(enForros, busca ? forrosDisponibles().filter((f) => quedan(f) > 0) : [], busca, { alGrupo: (c) => abrirForros(c, ""), alTexto: (t) => abrirForros("", t), cuantos: quedan });
      const n = (p) => hay[p].length + (p === "telefonos" ? conForro : 0);
      const verParte = (p) => { parteVenta = p; pintarProductos(); };
      partes.replaceChildren(pestanas(Object.entries(PARTES_VENTA).map(([id, nombre]) => [id, busca ? nombre + " (" + n(id) + ")" : nombre]), parteVenta, verParte));
      // Un boton por categoria del inventario, solo de las que tienen algo
      const usadas = new Set(db.articulos.filter((a) => a.inventario === parteVenta).map((a) => a.categoria));
      const categorias = [...(cfg.categorias[parteVenta] || []).filter((c) => usadas.delete(c)), ...usadas];
      if (!categorias.includes(tipoVenta[parteVenta])) tipoVenta[parteVenta] = "";
      const tipo = tipoVenta[parteVenta] || "", lugar = tipos.scrollLeft;
      const verTipo = (c) => { tipoVenta[parteVenta] = c; pintarProductos(); };
      tipos.hidden = categorias.length < 2;
      tipos.replaceChildren(...["", ...categorias].map((c) => h("button", { type: "button", clase: "chip" + (c === tipo ? " azul" : ""), "aria-pressed": String(c === tipo), onclick: () => verTipo(c) }, c || "Todo")));
      tipos.scrollLeft = lugar;
      const deTipo = tipo ? hay[parteVenta].filter((a) => a.categoria === tipo) : hay[parteVenta];
      const enOtra = busca && n(parteVenta) === 0 && Object.keys(hay).find((p) => n(p));
      if (parteVenta !== "telefonos" || (tipo && !esCategoriaCover(tipo))) enForros.hidden = true;
      const conForros = parteVenta !== "piezas" && !busca && (!tipo || esCategoriaCover(tipo));
      rellenar(arriba, conForros && forrosDisponibles().length > 0 && h("button", { type: "button", clase: "producto combo", onclick: escogerForro },
        h("div", { clase: "mini sin-foto" }, icono("camara")), h("span", null, h("strong", null, "Escoger forro por foto"), h("small", null, "Biblioteca: " + textoCantidad(forrosDisponibles())))),
        parteVenta !== "piezas" && !busca && (!tipo || /cover|funda|forro|case|protector/.test(simple(tipo))) && db.articulos.some((a) => tipoArticulo(a) === "Cover") && h("button", { type: "button", clase: "producto combo", onclick: escogerCombo },
        h("div", { clase: "mini sin-foto" }, icono("mas")), h("span", null, h("strong", null, "Combo forro + protector"), h("small", null, "Forro de $100 a $350, con protector normal o de privacidad"))),
        enOtra && boton("Aqui no hay. Ver " + n(enOtra) + " en " + PARTES_VENTA[enOtra], "suave", () => verParte(enOtra)),
        busca && tipo && deTipo.length === 0 && hay[parteVenta].length > 0 && boton("En " + tipo + " no hay. Ver " + hay[parteVenta].length + " en Todo", "suave", () => verTipo("")));
      pintarSugeridos(sugiere, busca, parteVenta, parteVenta === "combos" || !enForros.hidden || deTipo.some((a) => a.cantidad > 0));
      resultados.hidden = deTipo.length === 0 && !enForros.hidden;
      listaPorPartes(resultados, deTipo, (x) => {
        if (x.items) return h("button", { type: "button", clase: "producto combo", disabled: combosPosibles(x) < 1, onclick: () => agregarCombo(x) },
          h("div", { clase: "mini sin-foto" }, icono("mas")), h("span", null, h("strong", null, x.nombre), h("small", null, "Combo, ahorra " + moneda(r2(precioSuelto(x) - x.precio)))), h("b", null, moneda(x.precio)));
        const libres = x.cantidad - cantidadEnCarrito(x.id);
        return h("button", { type: "button", clase: "producto" + (x.cantidad <= 0 ? " agotado" : ""), disabled: libres <= 0 && x.cantidad > 0, onclick: () => (x.cantidad <= 0 ? verAgotado(x) : agregarAlCarrito(x)) },
          foto(x, "mini"), h("span", null, h("strong", null, nombreCompleto(x)),
            h("small", null, x.cantidad <= 0 ? "Agotado. Toca para ver alternativas" : libres === 0 ? "Todo en el carrito" : "Quedan " + libres + (x.ubicacion ? " en " + x.ubicacion : ""), libres > 0 && resumenTelefonos(x) && ". " + resumenTelefonos(x))),
          h("b", null, moneda(x.precio)));
      }, parteVenta === "combos" ? "No hay otros combos. Se crean en Inventario, Combos." : "Ningun articulo coincide.", 30);
    };

    const pintarCarrito = () => {
      const total = totalACobrar(), puntos = puntosCarrito();
      if (!puntos?.usa) carrito.puntos = false;
      const lineas = carrito.lineas.map((l) => filaCarrito(l));
      const nombres = vendedores();
      if (!nombres.includes(carrito.vendedor)) carrito.vendedor = nombres.includes(usuarioNombre()) ? usuarioNombre() : nombres.length === 1 ? nombres[0] : "";
      const guardarCampo = (clave) => (ev) => { carrito[clave] = ev.target.type === "checkbox" ? ev.target.checked : ev.target.value; cambioCarrito(); };
      const cliente = h("input", { type: "text", maxlength: 60, list: "clientes-caja", value: carrito.cliente, placeholder: "Cliente (opcional)", "aria-label": "Cliente", onchange: (ev) => { const antes = buscarCliente(carrito.cliente); guardarCampo("cliente")(ev); if (cfg.puntos.activo || antes !== buscarCliente(carrito.cliente)) pintarCarrito(); } });
      const vendedor = lista("vendedor", [["", nombres.length ? "Elige el vendedor" : "Sin vendedores"], ...nombres], carrito.vendedor, { "aria-label": "Vendedor", onchange: guardarCampo("vendedor") });
      if (!metodos().some((m) => m[0] === carrito.metodo)) carrito.metodo = "efectivo";
      const metodo = lista("metodo", metodos(), carrito.metodo, { "aria-label": "Forma de pago", onchange: (ev) => { guardarCampo("metodo")(ev); calcular(); } });
      const cambio = zonaDevuelta(() => total, () => carrito.metodo);
      const abona = h("input", { type: "number", inputmode: "decimal", min: 0, step: "0.01", placeholder: "Abona hoy (opcional)", "aria-label": "Abono" });
      const recibido = carrito.fiado ? abona : cambio.recibido;
      const debe = h("p", { clase: "devuelta" });
      const calcular = () => {
        if (carrito.fiado) debe.textContent = numero(abona.value) ? "Queda debiendo " + moneda(Math.max(0, r2(total - numero(abona.value)))) : "";
        else cambio.calcular();
      };
      abona.addEventListener("input", calcular);
      const cobrar = boton(carrito.fiado ? "Vender fiado" : "Cobrar " + moneda(total), "rojo grande", async () => {
        cobrar.disabled = true; // evita cobrar dos veces
        try { await finalizarVenta(carrito.fiado ? numero(abona.value) : 0, carrito.fiado ? 0 : cambio.valor()); } finally { cobrar.disabled = false; }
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
          db.clientes.length > 0 && boton("Buscar cliente registrado", "secundario", async () => {
            const c = await elegirCliente();
            if (c) { carrito.cliente = c.nombre; cambioCarrito(); pintarCarrito(); }
          }, "clientes"),
          carrito.cliente && buscarCliente(carrito.cliente) && h("p", { clase: "nota" }, "Cliente registrado" + (buscarCliente(carrito.cliente).telefono ? ", " + buscarCliente(carrito.cliente).telefono : "") + "."),
          puntos && h("div", { clase: "puntos-caja " + (alcanzanPuntos(puntos.tiene) ? "verde" : "azul") }, h("strong", null, "Tiene " + plural(puntos.tiene, "punto", "puntos")),
            h("small", null, textoFaltan(puntos.tiene) + (Math.floor(total / cfg.puntos.porCada) > 0 ? " Con esta compra gana " + Math.floor(total / cfg.puntos.porCada) + "." : ""))),
          h("div", { clase: "con-boton" }, vendedor, puede("ajustes") && boton("+", "secundario", async () => {
            const nombre = await pedir("Nuevo vendedor", "Nombre", "", { maxlength: 40 });
            if (!nombre) return;
            const ya = db.equipo.find((e) => simple(e.nombre) === simple(nombre));
            await guardar({ equipo: [ya ? { ...ya, activo: true } : { id: nuevoId(), nombre, rol: "vendedor", activo: true }] });
            carrito.vendedor = ya ? ya.nombre : nombre;
            cambioCarrito(); pintarCarrito();
          })),
          puntos?.usa > 0 && marca("puntos", "Usar " + plural(puntos.usa, "punto", "puntos") + " (rebaja de " + moneda(puntos.monto) + ")", carrito.puntos, { onchange: (ev) => { guardarCampo("puntos")(ev); pintarCarrito(); } }),
          dos(metodo, recibido), !carrito.fiado && cambio.billetes, carrito.fiado ? debe : cambio.devuelta,
          marca("fiado", "Fiado (paga despues)", carrito.fiado, { onchange: (ev) => { guardarCampo("fiado")(ev); pintarCarrito(); } }),
          h("div", { clase: "total" }, h("span", null, "Total"), h("strong", null, moneda(total))),
          cobrar,
          h("div", { clase: "acciones" }, lineas.length > 0 && boton("Suspender venta", "secundario", async () => { if (await suspenderVenta()) { cambioCarrito(); pintar(); } }),
            db.suspendidas.length > 0 && boton("Suspendidas (" + db.suspendidas.length + ")", "secundario", verSuspendidas),
            lineas.length > 0 && boton("Guardar cotizacion", "secundario", cotizarCarrito)),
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
      tabs.replaceChildren(pestanas([["productos", "Productos"], ["carrito", "Carrito (" + unidadesCarrito() + ") " + moneda(totalACobrar())]], caraCaja, verCara));
      tabs.className = "solo-movil";
      const t = turnoAbierto();
      estadoCaja.replaceChildren(...(!puede("turno") ? [] : [t
        ? h("div", { clase: "caja-barra abierta" }, h("span", null, t.soloVentas ? "Caja abierta. Efectivo de accesorios: " : "Caja abierta. En la gaveta: ", h("b", null, moneda(efectivoEsperado(t)))), boton("Cerrar caja", "secundario", cerrarCaja))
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
  const precio = precioLinea(l), diseno = l.forro && buscar("forros", l.forro);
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
    delete l.precioFijo; // venia con el precio de una cotizacion
    l.tipo = tipo.value;
    l.valor = Math.min(l.tipo === "pct" ? 100 : a.precio, Math.max(0, numero(valor.value)));
    cambioCarrito(); refrescar();
  };
  valor.addEventListener("change", rebajar);
  tipo.addEventListener("change", rebajar);
  const garantia = h("input", { type: "number", min: 0, step: 1, inputmode: "numeric", value: garantiaLinea(l), "aria-label": "Dias de garantia de " + a.nombre,
    onchange: (ev) => { l.garantiaDias = Math.max(0, Math.round(numero(ev.target.value))); cambioCarrito(); } });
  return h("div", { clase: "linea" },
    h("div", { clase: "linea-texto" }, h("strong", null, nombreCompleto(a)), diseno && h("div", { clase: "linea-forro" }, fotoForro(diseno, "mini"), h("small", null, detalleForro(diseno))),
      h("small", null, l.cantidad + " x " + moneda(precio) + (precio < a.precio ? " (antes " + moneda(a.precio) + ")" : "")),
      l.combo && pastilla("Combo " + l.combo.nombre, "morado"), !l.combo && l.precioFijo !== undefined && pastilla("Precio cotizado", "azul"),
      a.porImei && h("small", null, "IMEI " + l.imeis.map((i) => textoTelefono(a.imeis.find((x) => x.imei === i) || { imei: i })).join(", ")),
      puede("costos") && precio < a.costo && h("small", { clase: "malo" }, "Debajo del costo")),
    h("strong", null, moneda(r2(precio * l.cantidad))),
    l.combo ? h("div", { clase: "linea-abajo" }, boton("Quitar combo", "secundario", quitar))
      : h("div", { clase: "linea-abajo" },
        h("div", { clase: "contador" }, h("button", { type: "button", clase: "secundario", "aria-label": "Quitar una unidad", onclick: () => cambiar(-1) }, "\u2212"),
          h("span", null, String(l.cantidad)),
          h("button", { type: "button", clase: "secundario", "aria-label": "Agregar una unidad", disabled: cantidadEnCarrito(a.id) >= a.cantidad || (diseno && forroEnCarrito(diseno.id) >= diseno.cantidad), onclick: () => cambiar(1) }, "+")),
        valor, tipo),
    h("label", { clase: "linea-garantia" }, "Garantia (dias)", garantia),
    a.inventario === "piezas" && quienInstala(l, a));
}
// Una pieza se cobra con instalacion: hay que decir quien la instala (gana su parte) o que se vende sola
const SIN_INSTALAR = "-";
function quienInstala(l, a) {
  const nombres = tecnicos();
  if (nombres.length === 0) return h("small", { clase: "linea-instala" }, "Sin tecnicos registrados. Agregalos en Ajustes, Equipo y permisos, para calcular su parte.");
  if (l.tecnico && l.tecnico !== SIN_INSTALAR && !nombres.includes(l.tecnico)) l.tecnico = "";
  return h("div", { clase: "linea-instala" }, lista("tecnico", [["", "Quien la instala?"], ...nombres.map((n) => [n, "Instala " + n]), [SIN_INSTALAR, "Sin instalacion"]], l.tecnico || "",
    { "aria-label": "Quien instala " + a.nombre, onchange: (ev) => { l.tecnico = ev.target.value; cambioCarrito(); refrescar(); } }));
}

const buscarCliente = (nombre) => db.clientes.find((c) => simple(c.nombre).trim() === simple(nombre).trim());

// Lo vendido, como queda escrito en la factura. l: { id, cantidad, precio, imeis, tecnico, garantiaDias, combo, forro }
function itemVendido(l) {
  const a = buscar("articulos", l.id), instala = a.inventario === "piezas" && tecnicos().includes(l.tecnico);
  const diseno = l.forro && buscar("forros", l.forro);
  const dias = l.garantiaDias ?? garantiaDe(a, instala);
  return {
    ...(instala ? { tecnico: l.tecnico, comisionPct: cfg.comision.instalacion } : { comisionPct: a.inventario === "piezas" ? 0 : areaArticulo(a) === "celulares" ? cfg.comision.celulares : cfg.comision.telefonos }),
    ...(areaArticulo(a) === "celulares" ? { area: "celulares" } : {}),
    id: l.id, nombre: nombreCompleto(a), categoria: a.categoria, inventario: a.inventario, cantidad: l.cantidad, precio: l.precio, precioLista: a.precio,
    rebaja: r2(Math.max(0, a.precio - l.precio)), costo: a.costo,
    ...(dias ? { garantiaDias: dias, ...(a.inventario !== "piezas" && !esCelular(a) && { sinDomingos: true }) } : {}), ...(a.porImei ? { imeis: [...l.imeis] } : {}), ...(a.porImei && a.imeis.some((x) => l.imeis.includes(x.imei) && detalleTelefono(x)) ? { telefonos: a.imeis.filter((x) => l.imeis.includes(x.imei)) } : {}), ...(l.combo ? { combo: l.combo.nombre } : {}),
    ...(diseno ? { forro: diseno.id, detalle: detalleForro(diseno) } : {}),
  };
}
// Arma una venta con todo lo que cambia (stock, factura y dinero) SIN guardarla: asi puede ir junto con una entrega o un cambio, todo o nada.
// La venta guarda precio, costo, comision y garantia de ESTE momento: cambiar el articulo despues no la altera.
function armarVenta({ lineas, cliente = "", vendedor = "", metodo = "efectivo", fiado = false, abono = 0, recibido = 0, puntosUsados = 0, extra = {}, stockExtra = [] }) {
  const fecha = ahoraISO();
  const nombre = cliente.trim(), ficha = buscarCliente(nombre);
  const venta = {
    id: nuevoId(), fecha, total: sumar(lineas, (l) => l.precio * l.cantidad), inventario: "telefonos", ...conSerie(),
    numero: siguiente("ventas", "numero", (v) => v.inventario !== "piezas"),
    cliente: nombre, clienteId: ficha?.id || "", vendedor, metodo, turnoId: turnoAbierto()?.id || null,
    items: lineas.map(itemVendido),
    ...(cfg.puntos.activo && ficha ? { puntosCada: cfg.puntos.porCada } : {}), ...(puntosUsados ? { puntosUsados } : {}), ...extra,
  };
  if (fiado) { venta.fiado = true; venta.abonos = abono > 0 ? [{ fecha, monto: abono, metodo }] : []; }
  else if (metodo === "efectivo" && recibido >= venta.total && venta.total > 0) Object.assign(venta, { recibido: r2(recibido), devuelta: r2(recibido - venta.total) });
  const m = moverStock([...stockExtra, ...lineas.map((l) => ({ id: l.id, cantidad: -l.cantidad, quitar: l.imeis }))], "Venta " + numeroFactura(venta));
  const cobrado = fiado ? abono : venta.total, fotos = bajarForros(lineas, fecha);
  return { venta, cambios: { articulos: m.articulos, movimientos: m.movimientos, ventas: [venta], ...(fotos.length ? { forros: fotos } : {}), dinero: cobrado > 0 ? [anotarDinero("venta", cobrado, metodo, "Factura " + numeroFactura(venta), { ref: venta.id })] : [] } };
}

async function finalizarVenta(abonoEscrito, recibido = 0) {
  ajustarCarrito();
  if (carrito.lineas.length === 0) return;
  if (cfg.exigirCaja && !turnoAbierto()) return avisar("Abre la caja antes de vender. Esta en Caja y gastos.");
  if (!carrito.vendedor && vendedores().length > 0) return avisar("Elige el vendedor antes de cobrar.");
  const precios = preciosCobrados();
  const lineas = carrito.lineas.map((l, n) => ({ ...l, a: buscar("articulos", l.id), precio: precios[n], garantiaDias: garantiaLinea(l) }));
  const sinDecir = tecnicos().length > 0 && lineas.find((l) => l.a.inventario === "piezas" && !(l.tecnico === SIN_INSTALAR || tecnicos().includes(l.tecnico)));
  if (sinDecir) return avisar('Elige quien instala "' + nombreCompleto(sinDecir.a) + '", o marca "Sin instalacion".');
  const conPerdida = lineas.filter((l) => l.precio < l.a.costo);
  if (conPerdida.length > 0 && !(await confirmar("Se venderia por debajo del costo: " + conPerdida.map((l) => l.a.nombre).join(", ") + ".", "Autorizar"))) return;

  const total = totalACobrar();
  // la cotizacion queda confirmada solo si de verdad se vende algo de ella
  const cot = carrito.cotizacion && buscar("cotizaciones", carrito.cotizacion), deCotizacion = cot?.lineas?.some((c) => lineas.some((l) => l.id === c.id));
  const puntosUsados = carrito.puntos ? puntosCarrito()?.usa || 0 : 0;
  const abono = r2(Math.max(0, abonoEscrito));
  const fiado = carrito.fiado && abono < total;
  const nombre = carrito.cliente.trim();
  if (fiado && !nombre) return avisar("Escribe el nombre del cliente para fiar.");
  const unidades = unidadesCarrito();
  if (!(await confirmar((fiado ? "FIADO: queda debiendo " + moneda(r2(total - abono)) + ". Total " : "Cobrar ") + moneda(total) + " por " + plural(unidades, "unidad", "unidades") +
    " (" + nombreMetodo(carrito.metodo) + ").", fiado ? "Vender fiado" : "Cobrar"))) return;

  let venta;
  try {
    const r = armarVenta({ lineas, cliente: nombre, vendedor: carrito.vendedor, metodo: carrito.metodo, fiado, abono, recibido, puntosUsados, extra: deCotizacion ? { cotizacionId: cot.id } : {} });
    venta = r.venta;
    if (deCotizacion) r.cambios.cotizaciones = [{ ...cot, estado: "aceptada", ventaId: venta.id }];
    await guardar(r.cambios);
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
  entrada: "Entrada de dinero", retiro: "Retiro de dinero", compra: "Compra a proveedor", comision: "Pago de comision", externo: "Pago a otro taller", traspaso: "Traspaso entre fondos", correccion: "Correccion de factura",
};
const dineroDe = (turno) => db.dinero.filter((d) => d.turnoId === turno.id);
const porMetodo = (movs, metodo, valor = (d) => d.monto) => sumar(movs.filter((d) => d.metodo === metodo), valor);
// La caja cuenta solo el dinero de accesorios (y lo general); el de telefonos y el de reparaciones van aparte.
// Una caja se cierra como se abrio: sin "soloVentas" cuenta todo junto, y sin "sinCelulares" todavia cuenta los telefonos.
const fueraDeCaja = (t) => (!t ? ["celulares", "reparaciones"] : [t.soloVentas && t.sinCelulares && "celulares", t.soloVentas && "reparaciones"].filter(Boolean));
const parteArea = (area) => (d) => areasDinero(d)[area];
const parteCaja = (t) => (d) => { const p = areasDinero(d); return r2(d.monto - sumar(fueraDeCaja(t), (a) => p[a])); };
const NOMBRE_APARTE = { celulares: "Telefonos", reparaciones: "Reparaciones" };
const efectivoEsperado = (t) => r2(t.fondo + porMetodo(dineroDe(t), "efectivo", parteCaja(t)));
// De que lado va un movimiento, aunque este anulado y su monto sea 0
const tieneArea = (area) => (d) => parteArea(area)({ ...d, monto: 10000 }) !== 0;
const tieneCaja = (t) => (d) => parteCaja(t)({ ...d, monto: 10000 }) !== 0;

const renglonDinero = (d, valor = (x) => x.monto, conBotones = true) => {
  const n = valor(d);
  return h("div", { clase: "renglon" + (d.anulado ? " tachado" : "") },
    h("span", null, d.detalle || TIPOS_DINERO[d.tipo], h("small", null, [formatoFecha(d.fecha), TIPOS_DINERO[d.tipo] + (d.categoria ? " (" + d.categoria + ")" : ""), nombreMetodo(d.metodo), d.usuario].filter(Boolean).join(". ")),
      n !== d.monto && h("small", null, "Es una parte: el movimiento completo es de " + moneda(d.monto)),
      (d.ediciones || []).map((e) => h("small", null, "Editado" + (e.usuario ? " por " + e.usuario : "") + ", " + formatoFecha(e.fecha) + ": " + e.texto))),
    h("strong", { clase: n < 0 ? "malo" : "bueno" }, moneda(n)),
    conBotones && !d.anulado && puede("turno") && d.tipo !== "traspaso" && boton("Editar", "secundario", () => editarMovimiento(d)),
    conBotones && !d.anulado && puede("turno") && MOVIMIENTOS_LIBRES.includes(d.tipo) && boton("Anular", "secundario", async () => {
      if (!(await confirmar("Anular " + (d.tipo === "gasto" ? "este gasto" : d.tipo === "retiro" ? "este retiro" : "esta entrada") + " de " + moneda(Math.abs(d.monto)) + "?\nLa caja vuelve a contar como si no se hubiera hecho.", "Anular", true))) return;
      // Si la caja de ese dia ya cerro, lo contrario se anota en la caja de hoy: un cierre hecho no se cambia
      const abierto = !d.turnoId || turnoAbierto()?.id === d.turnoId;
      await guardar({ dinero: abierto ? [{ ...d, anulado: true, montoOriginal: d.monto, monto: 0 }]
        : [{ ...d, anulado: true }, anotarDinero(d.monto < 0 ? "entrada" : "retiro", -d.monto, d.metodo, (d.tipo === "gasto" ? "Gasto anulado: " : "Anulado: ") + (d.detalle || d.categoria), { area: d.area || "general" })] });
      refrescar();
    }));
};

let caraMovs = "caja";
VISTAS.turno = {
  titulo: "Caja y gastos", ico: "dinero", permiso: "turno",
  dibujar(cont) {
    const pintar = () => {
      const t = turnoAbierto();
      const hoy = db.dinero.filter((d) => d.tipo !== "fondo" && fechaLocal(d.fecha) === fechaLocal());
      const movs = (t ? dineroDe(t) : hoy).slice().sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
      const fuera = fueraDeCaja(t), separada = fuera.length > 0, valor = parteCaja(t);
      const verMovs = () => { const area = fuera.includes(caraMovs) && caraMovs; listaPorPartes(listaMovs, movs.filter(area ? tieneArea(area) : tieneCaja(t)), (d) => renglonDinero(d, area ? parteArea(area) : valor), "Todavia no hay movimientos."); };
      const listaMovs = h("div", { clase: "lista" });
      const cierres = h("div", { clase: "lista" });
      rellenar(cont, 
        h("section", { clase: "caja-estado " + (t ? "abierta" : "") },
          h("div", null, h("h2", null, t ? "Caja abierta" : "Caja cerrada"),
            h("p", null, t ? "Desde " + formatoFecha(t.apertura) + (t.usuario ? " por " + t.usuario : "") : "Abre la caja con el efectivo que tienes para dar devuelta.")),
          t && h("strong", null, moneda(efectivoEsperado(t)), h("small", null, separada ? "efectivo de accesorios que debe haber" : "efectivo que debe haber")),
          t ? boton("Cerrar caja", "rojo", cerrarCaja) : botonesAbrir()),
        h("div", { clase: "acciones-vista" }, boton("+ Registrar gasto", "", nuevoGasto),
          boton("Entrada de dinero", "secundario", () => moverEfectivo("entrada")), boton("Retiro de dinero", "secundario", () => moverEfectivo("retiro"))),
        !separada && h("p", { clase: "nota-aviso" }, icono("alerta"), "Esta caja se abrio antes de separar el dinero, y todavia suma las reparaciones. Desde la proxima que abras, la caja cuenta solo accesorios."),
        separada && !fuera.includes("celulares") && h("p", { clase: "nota-aviso" }, icono("alerta"), "Esta caja se abrio antes de separar los telefonos, y todavia los suma. Desde la proxima que abras, el dinero de los telefonos va aparte."),
        separada && h("h2", null, "Accesorios, lo que cuenta en la caja"),
        h("div", { clase: "datos" },
          ["efectivo", ...otrosMetodos(movs, valor)].map((id) => dato(nombreMetodo(id), moneda(porMetodo(movs, id, valor)))),
          dato("Gastos", moneda(-sumar(movs.filter((d) => d.tipo === "gasto"), valor)), "malo")),
        fuera.map((area) => { const suya = parteArea(area), gastos = -sumar(movs.filter((d) => d.tipo === "gasto"), suya); return [h("h2", null, NOMBRE_APARTE[area] + ", aparte"),
          h("div", { clase: "datos" }, ["efectivo", ...otrosMetodos(movs, suya)].map((id) => dato(nombreMetodo(id), moneda(porMetodo(movs, id, suya)))), dato("Gastos", moneda(gastos), "malo"))]; }),
        separada && h("p", { clase: "nota" }, "Lo que va aparte no entra en la apertura ni en el cierre: guardalo separado del dinero de accesorios."),
        zonaFondos(), zonaFijos(),
        h("h2", null, t ? "Movimientos de esta caja" : "Movimientos de hoy"), separada && pestanas([["caja", "Accesorios"], ...fuera.map((a) => [a, NOMBRE_APARTE[a] + " (" + movs.filter(tieneArea(a)).length + ")"])], fuera.includes(caraMovs) ? caraMovs : "caja", (v) => { caraMovs = v; verMovs(); }), listaMovs,
        h("h2", null, "Cierres anteriores"), cierres);
      verMovs();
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
    await guardar({ turnos: [{ id: nuevoId(), apertura: ahoraISO(), usuario: usuarioNombre(), fondo: r2(fondo), soloVentas: true, sinCelulares: true }] });
  } catch (error) {
    return avisar("No se pudo abrir la caja.\n" + (error?.message || ""));
  } finally { abriendo = false; }
  refrescar();
  mostrarAviso("Caja abierta con " + moneda(fondo));
}
// Un toque: abre con lo que quedo en el ultimo cierre, si ese cierre ya contaba solo accesorios
const soloAccesorios = (t) => !!t?.soloVentas && !!t.sinCelulares;
function botonesAbrir() {
  const ultimo = ultimoCierre();
  return soloAccesorios(ultimo) ? [boton("Abrir con " + moneda(ultimo.contado), "rojo", () => abrirCon(ultimo.contado)), boton("Otro monto", "secundario", abrirTurno)] : [boton("Abrir caja", "rojo", abrirTurno)];
}

function abrirTurno() {
  const ultimo = ultimoCierre();
  formulario({
    titulo: "Abrir caja", guardar: "Abrir caja", ancho: "chica",
    campos: [campo("Efectivo inicial", entradaDinero("fondo", "", { required: true }), soloAccesorios(ultimo) ? "Al ultimo cierre habia " + moneda(ultimo.contado) + "." : "Cuenta solo el efectivo de accesorios. El de telefonos y el de reparaciones van aparte y no se ponen aqui.")],
    async alGuardar(d) { await abrirCon(numero(d.fondo)); },
  });
}

const resumenTurno = (t) => {
  const movs = dineroDe(t), valor = parteCaja(t);
  const tipos = Object.keys(TIPOS_DINERO).map((tipo) => [TIPOS_DINERO[tipo], porMetodo(movs.filter((d) => d.tipo === tipo), "efectivo", valor)]).filter(([, n]) => n !== 0);
  return h("div", { clase: "cuentas" },
    h("p", null, "Efectivo inicial", h("b", null, moneda(t.fondo))), tipos.map(([n, m]) => h("p", null, n, h("b", null, moneda(m)))),
    h("p", { clase: "fuerte" }, "Efectivo que debe haber", h("b", null, moneda(t.esperado ?? efectivoEsperado(t)))),
    otrosMetodos(movs, valor).map((id) => h("p", null, nombreMetodo(id) + " (no esta en la gaveta)", h("b", null, moneda(porMetodo(movs, id, valor))))),
    fueraDeCaja(t).map((area) => ["efectivo", ...otrosMetodos(movs, parteArea(area))].map((id) => h("p", null, NOMBRE_APARTE[area] + ", aparte: " + nombreMetodo(id), h("b", null, moneda(porMetodo(movs, id, parteArea(area))))))));
};

// Muestra el total que debe haber. Si coincide, se cierra con un toque; si no, se escribe lo contado.
function cerrarCaja() {
  const t = turnoAbierto();
  if (!t) return;
  const esperado = efectivoEsperado(t);
  const movs = dineroDe(t), valor = parteCaja(t);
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
      h("div", { clase: "resultado-grande" }, h("span", null, t.soloVentas ? "Efectivo de accesorios que debe haber" : "Debe haber en la gaveta"), h("strong", null, moneda(esperado)),
        h("small", null, "Abriste con " + moneda(t.fondo) + otrosMetodos(movs, valor).map((id) => ". " + nombreMetodo(id) + " " + moneda(porMetodo(movs, id, valor))).join("")),
        fueraDeCaja(t).map((area) => h("small", null, "Aparte, en efectivo de " + NOMBRE_APARTE[area].toLowerCase() + ": " + moneda(porMetodo(movs, "efectivo", parteArea(area))) + ". No lo cuentes aqui."))),
      esperado >= 0 && exacto,
      campo("Si no cuadra, escribe lo que contaste", contado), dif,
      h("details", { clase: "mas-datos" }, h("summary", null, "Detalle y nota"), resumenTurno(t), campo("Nota", nota))],
    alGuardar: (d) => cerrar(numero(d.contado)),
  });
}

function verCierre(t) {
  const hoja = h("div", { clase: "hoja" }, h("h3", null, "Cierre de caja"), h("p", null, "Apertura: " + formatoFecha(t.apertura)), h("p", null, "Cierre: " + formatoFecha(t.cierre) + (t.cerradoPor ? " por " + t.cerradoPor : "")),
    resumenTurno(t), h("div", { clase: "cuentas" }, h("p", null, "Efectivo contado", h("b", null, moneda(t.contado))), h("p", { clase: "fuerte" }, "Diferencia", h("b", null, moneda(t.diferencia)))), t.nota && h("p", null, "Nota: " + t.nota));
  const movs = dineroDe(t).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), detalle = h("div", { clase: "lista" });
  listaPorPartes(detalle, movs, (d) => renglonDinero(d, undefined, false), "Sin movimientos.", 20);
  ventana({ titulo: "Cierre de caja", cuerpo: [hoja, h("details", { clase: "mas-datos" }, h("summary", null, "Movimientos (" + movs.length + ")"), detalle), boton("Imprimir", "", () => imprimir(hoja.cloneNode(true)), "imprimir")] });
}

function nuevoGasto() {
  formulario({
    titulo: "Registrar gasto", ancho: "chica",
    campos: [
      campo("Monto", entradaDinero("monto", "", { required: true, min: 0.01 })), campo("Categoria", lista("categoria", cfg.categoriasGasto)),
      campo("Detalle", entrada("detalle", "", { placeholder: "En que se gasto" })), campo("Se pago con", lista("metodo", metodos())),
      campo("De que dinero sale", lista("area", Object.entries(AREAS), "general"), TEXTO_AREAS),
      h("p", { clase: "nota" }, "La mercancia para vender no va aqui: registrala en Compras, para que no se reste dos veces de la ganancia."),
    ],
    async alGuardar(d) {
      await guardar({ dinero: [anotarDinero("gasto", -numero(d.monto), d.metodo, d.detalle, { categoria: d.categoria, area: d.area })] });
      refrescar();
      mostrarAviso("Gasto registrado");
    },
  });
}

function moverEfectivo(tipo) {
  formulario({
    titulo: TIPOS_DINERO[tipo], ancho: "chica",
    campos: [campo("Monto", entradaDinero("monto", "", { required: true, min: 0.01 })), campo("Motivo", entrada("detalle", "", { required: true })), campo("De que dinero es", lista("area", Object.entries(AREAS), "general"), TEXTO_AREAS)],
    async alGuardar(d) {
      await guardar({ dinero: [anotarDinero(tipo, tipo === "retiro" ? -numero(d.monto) : numero(d.monto), "efectivo", d.detalle, { area: d.area })] });
      refrescar();
    },
  });
}
