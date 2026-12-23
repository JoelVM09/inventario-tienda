// ===== 1. ALMACEN: IndexedDB (unico lugar que sabe donde se guardan los datos) =====
// Que inventario se ve: telefonos o piezas. Cada uno usa SU PROPIA base de datos
const ES_PIEZAS = localStorage.getItem("inventario_activo") === "piezas";
const INVENTARIO = ES_PIEZAS ? "piezas" : "telefonos";
const CLAVE_CATEGORIAS = "piezas_categorias";
const NOMBRE_BD = ES_PIEZAS ? "piezas_bd" : "inventario_bd";
const TABLA = "articulos";
const TABLA_VENTAS = "ventas";

let bdPromesa = null;

function abrirBD() {
  if (!bdPromesa) {
    bdPromesa = new Promise((resolver, rechazar) => {
      const peticion = indexedDB.open(NOMBRE_BD, 2); // version 2: agrega la tabla de ventas
      peticion.onupgradeneeded = () => {
        const bd = peticion.result;
        if (!bd.objectStoreNames.contains(TABLA)) bd.createObjectStore(TABLA, { keyPath: "id" });
        if (!bd.objectStoreNames.contains(TABLA_VENTAS)) bd.createObjectStore(TABLA_VENTAS, { keyPath: "id" });
      };
      peticion.onsuccess = () => resolver(peticion.result);
      peticion.onerror = () => rechazar(peticion.error);
    });
  }
  return bdPromesa;
}

async function hacer(modo, accion, tabla = TABLA) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const transaccion = bd.transaction(tabla, modo);
    const peticion = accion(transaccion.objectStore(tabla));
    transaccion.oncomplete = () => resolver(peticion.result);
    transaccion.onerror = () => rechazar(transaccion.error);
  });
}

const cargarArticulos = () => hacer("readonly", (tabla) => tabla.getAll());
const guardarArticulo = (articulo) => hacer("readwrite", (tabla) => tabla.put(articulo));
const eliminarArticulo = (id) => hacer("readwrite", (tabla) => tabla.delete(id));

const cargarVentas = () => hacer("readonly", (tabla) => tabla.getAll(), TABLA_VENTAS);

// Guarda articulos y ventas en UNA sola transaccion: o se guarda todo o no se guarda nada.
// Asi, si algo falla a medias, nunca queda el stock restado sin la venta registrada.
async function guardarTodo(listaArticulos, listaVentas = []) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const transaccion = bd.transaction([TABLA, TABLA_VENTAS], "readwrite");
    transaccion.oncomplete = () => resolver();
    transaccion.onerror = () => rechazar(transaccion.error);
    transaccion.onabort = () => rechazar(transaccion.error || new Error("Transaccion cancelada"));
    try {
      for (const a of listaArticulos) transaccion.objectStore(TABLA).put(a);
      for (const v of listaVentas) transaccion.objectStore(TABLA_VENTAS).put(v);
    } catch {
      transaccion.abort(); // un dato imposible de guardar cancela TODO, no solo una parte
    }
  });
}

// Borra TODO lo que hay y guarda lo nuevo, en una sola transaccion: si algo falla, no se borra nada
async function reemplazarTodo(listaArticulos, listaVentas) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const transaccion = bd.transaction([TABLA, TABLA_VENTAS], "readwrite");
    transaccion.oncomplete = () => resolver();
    transaccion.onerror = () => rechazar(transaccion.error);
    transaccion.onabort = () => rechazar(transaccion.error || new Error("Transaccion cancelada"));
    try {
      const tablaArticulos = transaccion.objectStore(TABLA);
      const tablaVentas = transaccion.objectStore(TABLA_VENTAS);
      tablaArticulos.clear();
      tablaVentas.clear();
      for (const a of listaArticulos) tablaArticulos.put(a);
      for (const v of listaVentas) tablaVentas.put(v);
    } catch {
      transaccion.abort(); // si algo falla, se cancela todo y lo que habia NO se borra
    }
  });
}

async function migrarDeLocalStorage() {
  const viejo = localStorage.getItem("inventario_articulos");
  if (!viejo) return;
  try {
    for (const a of JSON.parse(viejo)) {
      await guardarArticulo({ ...a, imagen: "" });
    }
    localStorage.removeItem("inventario_articulos");
  } catch {
    // si algo falla, los datos viejos se quedan donde estan
  }
}

// ===== 2. REGLAS =====
// Lista fija de categorias. Para agregar, quitar o renombrar una, edita esta lista y listo.
const CATEGORIAS = [
  "Celulares",
  "Cover",
  "protectores",
  "Cargadores",
  "Cabezas",
  "Cables",
  "Audifonos",
  "Pantallas y repuestos",
  "Herramientas",
  "Otros",
];

// En Piezas la lista es otra y el usuario puede agregar categorias
if (ES_PIEZAS) {
  let guardadas = [];
  try { guardadas = JSON.parse(localStorage.getItem(CLAVE_CATEGORIAS)) || []; } catch {}
  CATEGORIAS.splice(0, CATEGORIAS.length, ...new Set(["Pantallas", "Botones", "Flex", "Baterias", "Otros", ...guardadas]));
}
function sumarCategoria(nombre) {
  if (CATEGORIAS.includes(nombre)) return;
  CATEGORIAS.push(nombre);
  localStorage.setItem(CLAVE_CATEGORIAS, JSON.stringify(CATEGORIAS));
}

const ETIQUETAS = { disponible: "Disponible", bajo: "Stock bajo", agotado: "Agotado" };

// Cada orden es una funcion que dice cual de dos articulos va primero
const ORDENES = {
  nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }),
  "cantidad-asc": (a, b) => a.cantidad - b.cantidad,
  "cantidad-desc": (a, b) => b.cantidad - a.cantidad,
  "precio-asc": (a, b) => a.precio - b.precio,
  "precio-desc": (a, b) => b.precio - a.precio,
};

// 1234.5 -> "1,234.50"
function formatoDinero(numero) {
  return numero.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Igual, pero con el signo $ y soportando negativos: -50 -> "-$50.00"
function formatoMoneda(numero) {
  return (numero < 0 ? "-" : "") + "$" + formatoDinero(Math.abs(numero));
}

// La venta cae dentro del periodo? ("hoy", "mes" o "todas"; se usa la fecha local del dispositivo)
function enPeriodo(venta, periodo) {
  if (periodo === "todas") return true;
  const f = new Date(venta.fecha);
  const ahora = new Date();
  if (periodo === "hoy") return f.toDateString() === ahora.toDateString();
  return f.getFullYear() === ahora.getFullYear() && f.getMonth() === ahora.getMonth();
}

// Ganancia de una venta. Devuelve null si es de antes de guardar el precio de compra:
// en ese caso no se puede calcular (y es mejor no inventar un numero)
function gananciaDeVenta(v) {
  if (!v.items.every((i) => typeof i.costo === "number")) return null;
  const suma = v.items.reduce((s, i) => s + (i.precio - i.costo) * i.cantidad, 0);
  return Math.round(suma * 100) / 100;
}

// Totales de las ventas vigentes (las anuladas no cuentan) de un periodo
function resumenVentas(periodo) {
  const r = { ventas: 0, unidades: 0, bruta: 0, costo: 0, ganancia: 0, brutaConCosto: 0, sinCosto: 0 };
  for (const v of ventas) {
    if (v.anulada || !enPeriodo(v, periodo)) continue;
    r.ventas += 1;
    r.unidades += v.items.reduce((s, i) => s + i.cantidad, 0);
    r.bruta += v.total;

    const g = gananciaDeVenta(v);
    if (g === null) {
      r.sinCosto += 1; // cuenta en la venta bruta, pero no en costo ni ganancia
      continue;
    }
    r.ganancia += g;
    r.costo += v.items.reduce((s, i) => s + i.costo * i.cantidad, 0);
    r.brutaConCosto += v.total;
  }
  for (const campo of ["bruta", "costo", "ganancia", "brutaConCosto"]) {
    r[campo] = Math.round(r[campo] * 100) / 100;
  }
  return r;
}

// Precio final de UNA unidad despues de la rebaja. tipo: "monto" (pesos) o "pct" (%)
function precioConRebaja(precio, tipo, valor) {
  const rebaja = tipo === "pct" ? (precio * valor) / 100 : valor;
  return Math.round(Math.min(precio, Math.max(0, precio - rebaja)) * 100) / 100;
}

function calcularEstado(cantidad, minimo) {
  if (cantidad === 0) return "agotado";
  if (cantidad <= minimo) return "bajo";
  return "disponible";
}

function crearArticulo(datos) {
  return { id: Date.now().toString(36), ...datos };
}

// Los articulos guardados en etapas anteriores no tienen categoria, sku ni minimo.
// Esta funcion les pone valores por defecto y recalcula el estado.
function normalizar(a) {
  const completo = { categoria: "", sku: "", minimo: 0, imagen: "", costo: 0, ...a };
  // Si la categoria esta vacia o ya no existe en la lista, pasa a "Otros"
  if (ES_PIEZAS && completo.categoria) sumarCategoria(completo.categoria);
  if (!CATEGORIAS.includes(completo.categoria)) completo.categoria = "Otros";
  completo.estado = calcularEstado(completo.cantidad, completo.minimo);
  return completo;
}

function reducirImagen(archivo, maximo = 400) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => {
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, maximo / Math.max(img.width, img.height));
        const lienzo = document.createElement("canvas");
        lienzo.width = Math.round(img.width * escala);
        lienzo.height = Math.round(img.height * escala);
        const ctx = lienzo.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
        resolver(lienzo.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = rechazar;
      img.src = lector.result;
    };
    lector.onerror = rechazar;
    lector.readAsDataURL(archivo);
  });
}

// ===== 3. PANTALLA =====
let articulos = [];
let ventas = [];  // ventas ya registradas
let carrito = []; // lo que se esta por vender: [{ id, cantidad }]
let editandoId = null;
let imagenActual = "";

const formulario = document.getElementById("formulario");
const lista = document.getElementById("lista");
const vacio = document.getElementById("vacio");
const campoImagen = document.getElementById("imagen");
const vista = document.getElementById("vista");
const vistaImg = document.getElementById("vista-img");
const tituloForm = document.getElementById("titulo-form");
const botonGuardar = document.getElementById("boton-guardar");
const botonCancelar = document.getElementById("boton-cancelar");
const dialogo = document.getElementById("dialogo-form");
const statArticulos = document.getElementById("stat-articulos");
const statBajo = document.getElementById("stat-bajo");
const statAgotado = document.getElementById("stat-agotado");
const statInvertido = document.getElementById("stat-invertido");
const statVentaInv = document.getElementById("stat-venta-inv");
const statGananciaInv = document.getElementById("stat-ganancia-inv");
const filaGananciaInv = document.getElementById("fila-ganancia-inv");
const invAviso = document.getElementById("inv-aviso");
const chipBajo = document.getElementById("chip-bajo");
const chipAgotado = document.getElementById("chip-agotado");
const statVentasHoy = document.getElementById("stat-ventas-hoy");
const statVentasMes = document.getElementById("stat-ventas-mes");
const statGananciaHoy = document.getElementById("stat-ganancia-hoy");
const statGananciaMes = document.getElementById("stat-ganancia-mes");
const buscador = document.getElementById("buscador");
const filtroEstado = document.getElementById("filtro-estado");
const filtroCategoria = document.getElementById("filtro-categoria");
const selectorOrden = document.getElementById("orden");
const campoCategoria = document.getElementById("categoria");

function crearBoton(texto, clase, alHacerClic) {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = clase;
  boton.textContent = texto;
  boton.addEventListener("click", alHacerClic);
  return boton;
}

// Devuelve solo los articulos que cumplen la busqueda y los dos filtros
function articulosFiltrados() {
  const texto = buscador.value.trim().toLowerCase();
  return articulos.filter((a) => {
    const coincideTexto =
      !texto || [a.nombre, a.sku, a.categoria].join(" ").toLowerCase().includes(texto);
    const coincideEstado = filtroEstado.value === "todos" || a.estado === filtroEstado.value;
    const coincideCategoria =
      filtroCategoria.value === "todas" || a.categoria === filtroCategoria.value;
    return coincideTexto && coincideEstado && coincideCategoria;
  }).sort(ORDENES[selectorOrden.value]);
}

// Llena las dos listas desplegables (formulario y filtro) con CATEGORIAS. Se ejecuta una vez al iniciar.
function llenarCategorias() {
  campoCategoria.length = 1; // deja solo la primera opcion y vuelve a llenar
  filtroCategoria.length = 1;
  for (const c of CATEGORIAS) {
    campoCategoria.append(new Option(c, c));
    filtroCategoria.append(new Option(c, c));
  }
}

// Construye la tarjeta de un articulo
function crearTarjeta(a) {
  const tarjeta = document.createElement("article");
  tarjeta.className = "tarjeta " + a.estado;

  const foto = document.createElement(a.imagen ? "img" : "div");
  foto.className = "tarjeta-foto";
  if (a.imagen) {
    foto.src = a.imagen;
    foto.alt = a.nombre;
  }

  const info = document.createElement("div");
  info.className = "tarjeta-info";
  const nombre = document.createElement("h3");
  nombre.textContent = a.nombre;
  info.append(nombre);

  if (a.categoria || a.sku) {
    const detalle = document.createElement("p");
    detalle.className = "detalle";
    if (a.categoria) {
      const pastilla = document.createElement("span");
      pastilla.className = "categoria";
      pastilla.textContent = a.categoria;
      detalle.append(pastilla);
    }
    if (a.sku) detalle.append("SKU " + a.sku);
    info.append(detalle);
  }

  const etiqueta = document.createElement("span");
  etiqueta.className = "estado " + a.estado;
  etiqueta.textContent = ETIQUETAS[a.estado];
  const precio = document.createElement("span");
  precio.className = "precio";
  precio.textContent = "$" + formatoDinero(a.precio);
  const fila = document.createElement("div");
  fila.className = "tarjeta-fila";
  fila.append(etiqueta, precio);
  info.append(fila);

  const gananciaUnidad = a.precio - a.costo;
  const margen = document.createElement("p");
  margen.className = "margen" + (gananciaUnidad < 0 ? " perdida" : "");
  margen.textContent =
    "Compra $" + formatoDinero(a.costo) + ", ganancia " + formatoMoneda(gananciaUnidad) + " por unidad";
  info.append(margen);

  const numero = document.createElement("strong");
  numero.textContent = a.cantidad;
  const cantidad = document.createElement("span");
  cantidad.className = "existencia";
  cantidad.append("En inventario: ", numero);

  const acciones = document.createElement("div");
  acciones.className = "acciones";
  acciones.append(
    crearBoton("Editar", "secundario", () => empezarEdicion(a)),
    crearBoton("Eliminar", "secundario peligro", () => borrar(a))
  );

  const pie = document.createElement("div");
  pie.className = "tarjeta-pie";
  pie.append(cantidad, acciones);

  tarjeta.append(foto, info, pie);
  return tarjeta;
}

function dibujar() {
  const visibles = articulosFiltrados();
  lista.replaceChildren(...visibles.map(crearTarjeta));

  // Mensaje cuando no hay nada que mostrar
  vacio.hidden = visibles.length > 0;
  vacio.textContent =
    articulos.length === 0
      ? "Todavia no hay articulos. Pulsa + Nuevo articulo para agregar el primero."
      : "Ningun articulo coincide con la busqueda o los filtros.";

  // Las cajitas de resumen usan TODOS los articulos, no solo los visibles
  const bajos = articulos.filter((a) => a.estado === "bajo").length;
  const agotados = articulos.filter((a) => a.estado === "agotado").length;
  // Inventario actual: lo invertido (a precio de compra) y lo que valdria vendiendolo todo
  const redondear = (n) => Math.round(n * 100) / 100;
  const invertido = redondear(articulos.reduce((suma, a) => suma + a.cantidad * a.costo, 0));
  const valorVenta = redondear(articulos.reduce((suma, a) => suma + a.cantidad * a.precio, 0));
  const gananciaInventario = redondear(valorVenta - invertido);
  statArticulos.textContent = articulos.length;
  statBajo.textContent = bajos;
  statAgotado.textContent = agotados;
  statInvertido.textContent = formatoMoneda(invertido);
  statVentaInv.textContent = formatoMoneda(valorVenta);
  statGananciaInv.textContent = formatoMoneda(gananciaInventario);
  filaGananciaInv.classList.toggle("perdida", gananciaInventario < 0);
  invAviso.replaceChildren();
  const sinCompraInv = avisoSinPrecioCompra("Si falta registrarlo, lo invertido se ve menor al real y la ganancia mayor.");
  if (sinCompraInv) invAviso.append(sinCompraInv);

  // Venta bruta y ganancia de hoy y de este mes
  const hoy = resumenVentas("hoy");
  const mes = resumenVentas("mes");
  statVentasHoy.textContent = "$" + formatoDinero(hoy.bruta);
  statVentasMes.textContent = "$" + formatoDinero(mes.bruta);
  statGananciaHoy.textContent = "Ganancia: " + formatoMoneda(hoy.ganancia);
  statGananciaMes.textContent = "Ganancia: " + formatoMoneda(mes.ganancia);
  document.getElementById("pen-boton-total").textContent = "$" + formatoDinero(totalPorCobrar());
  chipBajo.setAttribute("aria-pressed", String(filtroEstado.value === "bajo"));
  chipAgotado.setAttribute("aria-pressed", String(filtroEstado.value === "agotado"));
}

function mostrarVista() {
  vista.hidden = !imagenActual;
  vistaImg.src = imagenActual;
}

function limpiarFormulario() {
  formulario.reset();
  editandoId = null;
  imagenActual = "";
  mostrarVista();
  tituloForm.textContent = "Nuevo articulo";
  botonGuardar.textContent = "Guardar articulo";
}

function empezarEdicion(a) {
  editandoId = a.id;
  imagenActual = a.imagen;
  document.getElementById("nombre").value = a.nombre;
  document.getElementById("categoria").value = a.categoria;
  document.getElementById("sku").value = a.sku;
  document.getElementById("cantidad").value = a.cantidad;
  document.getElementById("minimo").value = a.minimo;
  document.getElementById("costo").value = a.costo;
  document.getElementById("precio").value = a.precio;
  campoImagen.value = "";
  mostrarVista();
  tituloForm.textContent = "Editar articulo";
  botonGuardar.textContent = "Guardar cambios";
  dialogo.showModal();
}

// Abre el formulario vacio para un articulo nuevo
function abrirNuevo() {
  limpiarFormulario();
  dialogo.showModal();
}

async function borrar(a) {
  if (!confirm('Eliminar "' + a.nombre + '"? Esta accion no se puede deshacer.')) return;
  await eliminarArticulo(a.id);
  articulos = articulos.filter((x) => x.id !== a.id);
  if (editandoId === a.id) limpiarFormulario();
  dibujar();
}

// Lee todos los campos del formulario y los devuelve como un objeto
function leerFormulario() {
  const leer = (id) => document.getElementById(id).value.trim();
  return {
    nombre: leer("nombre"),
    categoria: leer("categoria"),
    sku: leer("sku"),
    cantidad: parseInt(leer("cantidad"), 10),
    minimo: parseInt(leer("minimo"), 10),
    costo: parseFloat(leer("costo")),
    precio: parseFloat(leer("precio")),
    imagen: imagenActual,
  };
}

// ===== 4. EVENTOS =====
campoImagen.addEventListener("change", async () => {
  const archivo = campoImagen.files[0];
  if (!archivo) return;
  imagenActual = await reducirImagen(archivo);
  mostrarVista();
});

document.getElementById("quitar-imagen").addEventListener("click", () => {
  imagenActual = "";
  campoImagen.value = "";
  mostrarVista();
});

// Ventana del formulario: abrir, cerrar y limpiar
document.getElementById("nuevo").addEventListener("click", abrirNuevo);
document.getElementById("cerrar-form").addEventListener("click", () => dialogo.close());
botonCancelar.addEventListener("click", () => dialogo.close());
dialogo.addEventListener("close", limpiarFormulario); // se limpia sola al cerrarse, por cualquier via
dialogo.addEventListener("click", (evento) => {
  if (evento.target === dialogo) dialogo.close(); // clic en el fondo oscuro
});

// Tocar "Stock bajo" o "Agotados" filtra; tocarlo otra vez quita el filtro
function alternarFiltro(estado) {
  filtroEstado.value = filtroEstado.value === estado ? "todos" : estado;
  dibujar();
}
chipBajo.addEventListener("click", () => alternarFiltro("bajo"));
chipAgotado.addEventListener("click", () => alternarFiltro("agotado"));

// Cada vez que el usuario escribe o cambia un filtro, se vuelve a dibujar
buscador.addEventListener("input", dibujar);
filtroEstado.addEventListener("change", dibujar);
filtroCategoria.addEventListener("change", dibujar);
selectorOrden.addEventListener("change", dibujar);

formulario.addEventListener("submit", async (evento) => {
  evento.preventDefault();

  const datos = leerFormulario();

  // El SKU no se puede repetir en otro articulo
  const repetido =
    datos.sku &&
    articulos.some((x) => x.sku.toLowerCase() === datos.sku.toLowerCase() && x.id !== editandoId);
  if (repetido) {
    alert("Ya existe otro articulo con ese SKU.");
    return;
  }

  // Aviso si se va a vender por menos de lo que costo
  const aviso = "El precio de venta ($" + formatoDinero(datos.precio) + ") es menor que el de compra ($" +
    formatoDinero(datos.costo) + "). Venderias con perdida. Guardar de todas formas?";
  if (datos.precio < datos.costo && !confirm(aviso)) return;

  datos.estado = calcularEstado(datos.cantidad, datos.minimo);

  if (editandoId) {
    const a = articulos.find((x) => x.id === editandoId);
    Object.assign(a, datos); // copia todos los campos de datos dentro de a
    await guardarArticulo(a);
  } else {
    const nuevo = crearArticulo(datos);
    articulos.push(nuevo);
    await guardarArticulo(nuevo);
  }

  dibujar();
  dialogo.close(); // al cerrarse, el formulario se limpia solo
});

// ===== 5. CAJA: carrito y ventas =====
const dialogoCaja = document.getElementById("dialogo-caja");
const cajaBuscar = document.getElementById("caja-buscar");
const cajaResultados = document.getElementById("caja-resultados");
const cajaNota = document.getElementById("caja-nota");
const cajaCarrito = document.getElementById("caja-carrito");
const cajaVacio = document.getElementById("caja-vacio");
const cajaTotal = document.getElementById("caja-total");
const botonFinalizar = document.getElementById("caja-finalizar");
const botonVaciar = document.getElementById("caja-vaciar");
const contadorCaja = document.getElementById("caja-contador");
const aviso = document.getElementById("aviso");
const MAX_RESULTADOS = 8;
const vistaProductos = document.getElementById("vista-productos");
const vistaCarrito = document.getElementById("vista-carrito");
const tabProductos = document.getElementById("tab-productos");
const tabCarrito = document.getElementById("tab-carrito");
const tabCarritoNum = document.getElementById("tab-carrito-num");
const botonIrCarrito = document.getElementById("ir-carrito");

// Mensaje corto que aparece unos segundos y se va solo
let temporizadorAviso = null;
function mostrarAviso(texto) {
  aviso.textContent = texto;
  aviso.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { aviso.hidden = true; }, 3500);
}

function cantidadEnCarrito(id) {
  const linea = carrito.find((l) => l.id === id);
  return linea ? linea.cantidad : 0;
}

function totalCarrito() {
  const suma = carrito.reduce((s, l) => {
    const a = articulos.find((x) => x.id === l.id);
    return s + (a ? precioConRebaja(a.precio, l.tipo, l.valor) * l.cantidad : 0);
  }, 0);
  return Math.round(suma * 100) / 100; // evita decimales raros como 0.30000000000000004
}

// Nunca se puede vender mas de lo que hay: se corrige el carrito si el stock cambio
function ajustarCarrito() {
  carrito = carrito
    .map((l) => {
      const a = articulos.find((x) => x.id === l.id);
      return { ...l, cantidad: Math.min(l.cantidad, a ? a.cantidad : 0) };
    })
    .filter((l) => l.cantidad > 0);
}

function agregarAlCarrito(a) {
  const linea = carrito.find((l) => l.id === a.id);
  if (linea) {
    if (linea.cantidad < a.cantidad) linea.cantidad += 1;
  } else if (a.cantidad > 0) {
    carrito.push({ id: a.id, cantidad: 1, tipo: "monto", valor: 0 });
  }
  dibujarCaja();
}

// Suma o resta una unidad en el carrito; si llega a 0, el articulo sale del carrito
function cambiarLinea(a, cambio) {
  const linea = carrito.find((l) => l.id === a.id);
  if (!linea) return;
  linea.cantidad = Math.min(a.cantidad, linea.cantidad + cambio);
  if (linea.cantidad <= 0) carrito = carrito.filter((l) => l !== linea);
  dibujarCaja();
}

function crearMiniatura(a) {
  const mini = document.createElement(a.imagen ? "img" : "div");
  mini.className = "miniatura-caja";
  if (a.imagen) {
    mini.src = a.imagen;
    mini.alt = a.nombre;
  }
  return mini;
}

// Una fila de la lista de busqueda (con su boton Agregar)
function filaResultado(a) {
  const enCarrito = cantidadEnCarrito(a.id);
  const info = document.createElement("div");
  const nombre = document.createElement("strong");
  nombre.textContent = a.nombre;
  const detalle = document.createElement("small");
  detalle.textContent =
    "$" + formatoDinero(a.precio) + ", " + (a.cantidad === 0 ? "agotado" : "quedan " + a.cantidad);
  info.append(nombre, detalle);

  const texto = a.cantidad === 0 ? "Agotado" : enCarrito >= a.cantidad ? "En carrito" : "Agregar";
  const boton = crearBoton(texto, "", () => agregarAlCarrito(a));
  boton.disabled = a.cantidad === 0 || enCarrito >= a.cantidad;

  const fila = document.createElement("div");
  fila.className = "fila-caja";
  fila.append(crearMiniatura(a), info, boton);
  return fila;
}

// Una fila del carrito (con - y +)
function filaCarrito(linea, a) {
  const info = document.createElement("div");
  const nombre = document.createElement("strong");
  nombre.textContent = a.nombre;
  const detalle = document.createElement("small");
  const final = precioConRebaja(a.precio, linea.tipo, linea.valor);
  detalle.textContent =
    linea.cantidad + " x $" + formatoDinero(final) + " = $" + formatoDinero(final * linea.cantidad) +
    (final < a.precio ? " (antes $" + formatoDinero(a.precio) + " c/u)" : "") +
    (final < a.costo ? ". Debajo del costo" : "");
  info.append(nombre, detalle);

  // Rebaja por unidad: no cambia el precio de lista del articulo
  const valor = document.createElement("input");
  valor.type = "number";
  valor.min = "0";
  valor.step = "0.01";
  valor.inputMode = "decimal";
  valor.value = linea.valor || "";
  valor.placeholder = "Rebaja c/u";
  valor.setAttribute("aria-label", "Rebaja por unidad de " + a.nombre);
  const tipo = document.createElement("select");
  tipo.setAttribute("aria-label", "Tipo de rebaja de " + a.nombre);
  tipo.append(new Option("$", "monto"), new Option("%", "pct"));
  tipo.value = linea.tipo;
  const cambiarRebaja = () => {
    linea.tipo = tipo.value;
    const tope = linea.tipo === "pct" ? 100 : a.precio;
    linea.valor = Math.min(tope, Math.max(0, parseFloat(valor.value) || 0));
    dibujarCaja();
  };
  valor.addEventListener("change", cambiarRebaja);
  tipo.addEventListener("change", cambiarRebaja);
  const rebaja = document.createElement("div");
  rebaja.className = "rebaja";
  rebaja.append(valor, tipo);

  const menos = crearBoton("-", "secundario", () => cambiarLinea(a, -1));
  menos.setAttribute("aria-label", "Quitar una unidad de " + a.nombre);
  const mas = crearBoton("+", "secundario", () => cambiarLinea(a, 1));
  mas.setAttribute("aria-label", "Agregar una unidad de " + a.nombre);
  mas.disabled = linea.cantidad >= a.cantidad;
  const numero = document.createElement("span");
  numero.textContent = linea.cantidad;
  const controles = document.createElement("div");
  controles.className = "cantidad";
  controles.append(menos, numero, mas);

  const fila = document.createElement("div");
  fila.className = "fila-caja carrito";
  fila.append(info, controles, rebaja);
  return fila;
}

function dibujarCaja() {
  ajustarCarrito();

  // Lista de busqueda: con la caja de texto vacia muestra los primeros por orden alfabetico
  const texto = cajaBuscar.value.trim().toLowerCase();
  const coincidencias = articulos
    .filter((a) => !texto || [a.nombre, a.sku, a.categoria].join(" ").toLowerCase().includes(texto))
    .sort(ORDENES.nombre);
  cajaResultados.replaceChildren(...coincidencias.slice(0, MAX_RESULTADOS).map(filaResultado));
  cajaNota.textContent =
    coincidencias.length === 0
      ? "Ningun articulo coincide."
      : coincidencias.length > MAX_RESULTADOS
        ? "Mostrando " + MAX_RESULTADOS + " de " + coincidencias.length + ". Escribe para buscar."
        : "";
  cajaNota.hidden = !cajaNota.textContent;

  // Carrito
  cajaCarrito.replaceChildren(
    ...carrito.map((l) => filaCarrito(l, articulos.find((a) => a.id === l.id)))
  );
  cajaVacio.hidden = carrito.length > 0;
  cajaTotal.textContent = "$" + formatoDinero(totalCarrito());
  botonFinalizar.disabled = carrito.length === 0;
  botonVaciar.disabled = carrito.length === 0;

  // Numerito en el boton Caja: cuantas unidades hay en el carrito
  const unidades = carrito.reduce((suma, l) => suma + l.cantidad, 0);
  contadorCaja.textContent = unidades;
  contadorCaja.hidden = unidades === 0;

  // Lo mismo en la pestaña Carrito y en el boton de abajo de Productos
  tabCarritoNum.textContent = unidades;
  botonIrCarrito.textContent = "Ver carrito: $" + formatoDinero(totalCarrito());
  botonIrCarrito.disabled = carrito.length === 0;
}

// La Caja tiene dos vistas y solo se ve una: "productos" o "carrito"
function mostrarVistaCaja(cual) {
  const enCarrito = cual === "carrito";
  vistaProductos.hidden = enCarrito;
  vistaCarrito.hidden = !enCarrito;
  tabProductos.setAttribute("aria-pressed", String(!enCarrito));
  tabCarrito.setAttribute("aria-pressed", String(enCarrito));
  dialogoCaja.scrollTop = 0; // cada vista empieza desde arriba
}

function abrirCaja() {
  cajaBuscar.value = "";
  dibujarCaja();
  dialogoCaja.showModal();
  mostrarVistaCaja("productos"); // siempre abre en Productos
}

// Cambia en la lista de memoria los articulos que se acaban de guardar en la base
function reemplazarArticulos(nuevos) {
  for (const nuevo of nuevos) {
    articulos[articulos.findIndex((x) => x.id === nuevo.id)] = nuevo;
  }
}

async function finalizarCompra() {
  if (carrito.length === 0) return;

  const lineas = carrito.map((l) => ({ ...l, a: articulos.find((x) => x.id === l.id) }));
  if (lineas.some((l) => !l.a || l.cantidad > l.a.cantidad)) {
    alert("Hay articulos sin stock suficiente. Revisa el carrito.");
    dibujarCaja();
    return;
  }

  const vendedor = selectorVendedor.value;
  if (!vendedor && leerVendedores().length > 0) {
    alert("Elige el vendedor antes de cobrar.");
    return;
  }

  // Por debajo del costo se pide autorizacion aparte
  const conPerdida = lineas.filter((l) => precioConRebaja(l.a.precio, l.tipo, l.valor) < l.a.costo);
  if (conPerdida.length > 0 && !confirm("Se venderia por debajo del costo: " +
    conPerdida.map((l) => l.a.nombre).join(", ") + ". Autorizar de todas formas?")) return;

  const total = totalCarrito();
  const abono = Math.round((parseFloat(campoAbono.value) || 0) * 100) / 100;
  const fiado = campoFiado.checked && abono < total;
  if (fiado && !document.getElementById("caja-cliente").value.trim()) return alert("Escribe el nombre del cliente para fiar.");
  if (fiado && abono < 0) return alert("El abono no puede ser negativo.");
  const unidades = lineas.reduce((suma, l) => suma + l.cantidad, 0);
  if (!confirm((fiado ? "FIADO, debe $" + formatoDinero(total - abono) + ". Total $" : "Cobrar $") + formatoDinero(total) + " por " + unidades + (unidades === 1 ? " unidad?" : " unidades?"))) return;

  // La venta guarda el precio de ESE momento, aunque despues cambies el precio del articulo
  const venta = {
    id: Date.now().toString(36),
    fecha: new Date().toISOString(),
    total: total,
    numero: siguienteNumero(),
    cliente: document.getElementById("caja-cliente").value.trim(),
    vendedor: vendedor, // queda como texto: no cambia si luego quitas el nombre
    comisionPct: COMISION_PCT, // se guarda el porcentaje de ese momento
    items: lineas.map((l) => {
      const precio = precioConRebaja(l.a.precio, l.tipo, l.valor); // precio final por unidad
      return {
        id: l.a.id, nombre: l.a.nombre, cantidad: l.cantidad,
        precio: precio,
        precioLista: l.a.precio,
        rebaja: Math.round((l.a.precio - precio) * 100) / 100, // en pesos, por unidad
        costo: l.a.costo,
      };
    }),
  };

  if (fiado) {
    venta.fiado = true;
    venta.abonos = abono > 0 ? [{ fecha: venta.fecha, monto: abono }] : [];
  }

  // Copias con el stock ya restado (todavia no se toca la lista real)
  const actualizados = lineas.map(({ a, cantidad }) => {
    const nueva = a.cantidad - cantidad;
    return { ...a, cantidad: nueva, estado: calcularEstado(nueva, a.minimo) };
  });

  try {
    await guardarTodo(actualizados, [venta]);
  } catch {
    alert("No se pudo registrar la venta. No se hizo ningun cambio.");
    return;
  }

  // Solo si se guardo bien, se actualiza lo que ve el usuario
  reemplazarArticulos(actualizados);
  ventas.push(venta);
  carrito = [];
  campoFiado.checked = false;
  campoAbono.value = "";
  campoAbono.hidden = true;
  document.getElementById("caja-cliente").value = "";
  dibujar();
  dibujarCaja();
  dialogoCaja.close();
  mostrarAviso("Venta registrada: $" + formatoDinero(total));
  abrirFactura(venta);
}

document.getElementById("abrir-caja").addEventListener("click", abrirCaja);
document.getElementById("cerrar-caja").addEventListener("click", () => dialogoCaja.close());
dialogoCaja.addEventListener("click", (evento) => {
  if (evento.target === dialogoCaja) dialogoCaja.close();
});
cajaBuscar.addEventListener("input", dibujarCaja);
tabProductos.addEventListener("click", () => mostrarVistaCaja("productos"));
tabCarrito.addEventListener("click", () => mostrarVistaCaja("carrito"));
botonIrCarrito.addEventListener("click", () => mostrarVistaCaja("carrito"));
botonFinalizar.addEventListener("click", finalizarCompra);
botonVaciar.addEventListener("click", () => {
  carrito = [];
  dibujarCaja();
});

// ----- Vendedores: una lista de nombres (sin contraseñas) -----
const CLAVE_VENDEDORES = "inventario_vendedores";
const selectorVendedor = document.getElementById("caja-vendedor");

function leerVendedores() {
  try {
    return limpiarVendedores(JSON.parse(localStorage.getItem(CLAVE_VENDEDORES)));
  } catch {
    return [];
  }
}

// Solo textos con contenido y sin repetidos
function limpiarVendedores(nombres) {
  if (!Array.isArray(nombres)) return [];
  const limpios = nombres.filter((n) => typeof n === "string").map((n) => n.trim()).filter(Boolean);
  return [...new Set(limpios)];
}

// Guarda la lista y vuelve a llenar el selector. "elegido" es el nombre que debe quedar marcado
function guardarVendedores(nombres, elegido = selectorVendedor.value) {
  localStorage.setItem(CLAVE_VENDEDORES, JSON.stringify(nombres));
  dibujarVendedores(elegido);
}

function dibujarVendedores(elegido = "") {
  const nombres = leerVendedores();
  selectorVendedor.replaceChildren(new Option(nombres.length ? "Elige el vendedor" : "Sin vendedores", ""));
  for (const n of nombres) selectorVendedor.append(new Option(n, n));
  selectorVendedor.value = nombres.length === 1 ? nombres[0] : nombres.includes(elegido) ? elegido : "";
}

document.getElementById("vendedor-nuevo").addEventListener("click", () => {
  const nombre = (prompt("Nombre del vendedor:") || "").trim().slice(0, 40);
  if (!nombre) return;
  const nombres = leerVendedores();
  const existente = nombres.find((n) => n.toLowerCase() === nombre.toLowerCase());
  guardarVendedores(existente ? nombres : [...nombres, nombre], existente || nombre);
});

document.getElementById("vendedor-quitar").addEventListener("click", () => {
  const nombre = selectorVendedor.value;
  if (!nombre) return alert("Elige primero el vendedor que quieres quitar.");
  if (!confirm("Quitar a " + nombre + " de la lista? Sus ventas anteriores conservan su nombre.")) return;
  guardarVendedores(leerVendedores().filter((n) => n !== nombre), "");
});

// ----- Factura: solo lo que puede ver el cliente (sin costos, ganancias ni comisiones) -----
const dialogoFactura = document.getElementById("dialogo-factura");
const facturaHoja = document.getElementById("factura-hoja");

// El numero siguiente al mayor que ya existe (las anuladas conservan el suyo)
function siguienteNumero() {
  return ventas.reduce((mayor, v) => Math.max(mayor, v.numero || 0), 0) + 1;
}

const numeroFactura = (n) => (ES_PIEZAS ? "P-" : "") + String(n).padStart(6, "0"); // 7 -> "000007"

function abrirFactura(v) {
  const agregar = (etiqueta, texto, padre = facturaHoja) => {
    const e = document.createElement(etiqueta);
    e.textContent = texto;
    padre.append(e);
    return e;
  };
  facturaHoja.replaceChildren();
  // Encabezado: logo y nombre a la izquierda, numero y fecha a la derecha
  const cabeza = agregar("header", "");
  const marca = agregar("div", "", cabeza);
  const logo = agregar("img", "", marca);
  logo.src = "icon-192.png";
  logo.alt = "";
  agregar("h3", "VM Movil", marca);
  const datos = agregar("div", "", cabeza);
  agregar("strong", "Factura No. " + numeroFactura(v.numero), datos);
  agregar("p", formatoFecha(v.fecha), datos);

  if (v.anulada) agregar("p", "ANULADA").className = "factura-anulada";
  agregar("p", "Cliente: " + (v.cliente || "Consumidor final"));
  if (v.vendedor) agregar("p", "Vendedor: " + v.vendedor);

  const tabla = agregar("table", "");
  const fila = (celdas, tipo = "td") => {
    const tr = agregar("tr", "", tabla);
    for (const c of celdas) agregar(tipo, c, tr);
  };
  fila(["Cant.", "Producto", "Precio", "Importe"], "th");
  let subtotal = 0;
  for (const i of v.items) {
    const lista = i.precioLista ?? i.precio;
    subtotal += lista * i.cantidad;
    fila([
      String(i.cantidad),
      i.nombre + (i.rebaja > 0 ? " (rebaja $" + formatoDinero(i.rebaja) + " c/u)" : ""),
      "$" + formatoDinero(lista),
      "$" + formatoDinero(i.precio * i.cantidad),
    ]);
  }
  const rebajas = Math.round((subtotal - v.total) * 100) / 100;
  if (rebajas > 0) {
    agregar("p", "Subtotal: $" + formatoDinero(subtotal)).className = "factura-suma";
    agregar("p", "Rebaja: -$" + formatoDinero(rebajas)).className = "factura-suma";
  }
  agregar("p", "Total: $" + formatoDinero(v.total)).className = "factura-total";
  if (v.fiado) agregar("p", "Abonado: $" + formatoDinero(v.total - saldo(v)) + ". Debe: $" + formatoDinero(saldo(v))).className = "factura-suma";
  agregar("p", "Gracias por su compra").className = "factura-gracias";
  dialogoFactura.showModal();
}

document.getElementById("factura-imprimir").addEventListener("click", () => {
  document.getElementById("impresion").replaceChildren(facturaHoja.cloneNode(true));
  window.print();
});
document.getElementById("cerrar-factura").addEventListener("click", () => dialogoFactura.close());

// ===== 6. HISTORIAL: ver y anular ventas =====
const dialogoHistorial = document.getElementById("dialogo-historial");
const historialPeriodo = document.getElementById("historial-periodo");
const historialResumen = document.getElementById("historial-resumen");
const historialLista = document.getElementById("historial-lista");
const historialVacio = document.getElementById("historial-vacio");
const MAX_VENTAS_MOSTRADAS = 100;

function formatoFecha(iso) {
  return new Date(iso).toLocaleString("es-DO", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

// Una tarjeta de venta, con su boton Anular si todavia esta vigente
function filaVenta(v) {
  const total = document.createElement("strong");
  total.textContent = "$" + formatoDinero(v.total);
  const fecha = document.createElement("small");
  fecha.textContent = formatoFecha(v.fecha);
  const datos = document.createElement("div");
  datos.append(total, fecha);
  if (v.vendedor) {
    const quien = document.createElement("small");
    quien.textContent = "Vendedor: " + v.vendedor;
    datos.append(quien);
  }
  const g = gananciaDeVenta(v);
  if (g !== null) {
    const ganancia = document.createElement("small");
    ganancia.textContent = "Ganancia: " + formatoMoneda(g);
    datos.append(ganancia);
  }

  const cabecera = document.createElement("div");
  cabecera.className = "venta-cabecera";
  cabecera.append(datos);
  if (v.anulada) {
    const etiqueta = document.createElement("span");
    etiqueta.className = "estado agotado";
    etiqueta.textContent = "Anulada";
    cabecera.append(etiqueta);
  }

  const items = document.createElement("ul");
  items.className = "venta-items";
  for (const i of v.items) {
    const li = document.createElement("li");
    li.textContent = i.cantidad + " x " + i.nombre + " ($" + formatoDinero(i.precio) + " c/u)" +
      (i.rebaja > 0 ? ", rebaja $" + formatoDinero(i.rebaja) + " sobre $" + formatoDinero(i.precioLista) : "");
    items.append(li);
  }

  const tarjeta = document.createElement("article");
  tarjeta.className = "venta" + (v.anulada ? " anulada" : "");
  tarjeta.append(cabecera, items);

  // Las ventas anteriores a las facturas no tienen numero
  if (v.numero) tarjeta.append(crearBoton("Ver factura " + numeroFactura(v.numero), "secundario", () => abrirFactura(v)));

  if (v.anulada) {
    if (v.fechaAnulacion) {
      const nota = document.createElement("small");
      nota.textContent = "Anulada el " + formatoFecha(v.fechaAnulacion);
      tarjeta.append(nota);
    }
  } else {
    tarjeta.append(crearBoton("Anular venta", "secundario peligro", () => anularVenta(v)));
  }
  return tarjeta;
}

function dibujarHistorial() {
  // Mas recientes primero
  const seleccion = ventas.filter((v) => enPeriodo(v, historialPeriodo.value)).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  const vigentes = seleccion.filter((v) => !v.anulada);
  const anuladas = seleccion.length - vigentes.length;
  const suma = Math.round(vigentes.reduce((s, v) => s + v.total, 0) * 100) / 100;

  let texto = vigentes.length + (vigentes.length === 1 ? " venta" : " ventas") + ", $" + formatoDinero(suma);
  texto += ", ganancia " + formatoMoneda(resumenVentas(historialPeriodo.value).ganancia);
  if (anuladas > 0) texto += " (" + anuladas + (anuladas === 1 ? " anulada no se cuenta)" : " anuladas no se cuentan)");
  if (seleccion.length > MAX_VENTAS_MOSTRADAS) texto += ". Mostrando las " + MAX_VENTAS_MOSTRADAS + " mas recientes.";
  historialResumen.textContent = texto;

  historialLista.replaceChildren(...seleccion.slice(0, MAX_VENTAS_MOSTRADAS).map(filaVenta));
  historialVacio.hidden = seleccion.length > 0;
}

function abrirHistorial(periodo) {
  historialPeriodo.value = periodo;
  dibujarHistorial();
  dialogoHistorial.showModal();
}

// Anular = devolver las unidades al inventario y marcar la venta (no se borra, queda como registro)
async function anularVenta(v) {
  if (v.anulada) return;
  const mensaje = "Anular la venta de $" + formatoDinero(v.total) + "?\n\nLas unidades se devolveran al inventario." +
    (v.abonos && v.abonos.length ? " OJO: devuelve al cliente lo que abono." : "") +
    (v.comisionPagada ? " OJO: la comision de esta venta ya se marco como pagada." : "");
  if (!confirm(mensaje)) return;

  // Copias con el stock ya devuelto (un Map evita problemas si un articulo aparece dos veces)
  const nuevos = new Map();
  const faltantes = [];
  for (const item of v.items) {
    const base = nuevos.get(item.id) || articulos.find((a) => a.id === item.id);
    if (!base) {
      faltantes.push(item.nombre); // el articulo se elimino: no hay donde devolverlo
      continue;
    }
    const cantidad = base.cantidad + item.cantidad;
    nuevos.set(item.id, { ...base, cantidad: cantidad, estado: calcularEstado(cantidad, base.minimo) });
  }

  const anulada = { ...v, anulada: true, fechaAnulacion: new Date().toISOString() };
  try {
    await guardarTodo([...nuevos.values()], [anulada]);
  } catch {
    alert("No se pudo anular la venta. No se hizo ningun cambio.");
    return;
  }

  // Solo si se guardo bien, se actualiza lo que ve el usuario
  reemplazarArticulos([...nuevos.values()]);
  ventas[ventas.findIndex((x) => x.id === v.id)] = anulada;
  dibujar();
  dibujarCaja();
  dibujarHistorial();

  let aviso = "Venta anulada. Las unidades volvieron al inventario.";
  if (faltantes.length > 0) {
    aviso += "\n\nEstos articulos ya no existen y no se pudo devolver su stock: " + faltantes.join(", ") + ".";
  }
  alert(aviso);
}

document.getElementById("abrir-historial").addEventListener("click", () => abrirHistorial("hoy"));
document.getElementById("chip-hoy").addEventListener("click", () => abrirGanancias("hoy"));
document.getElementById("chip-mes").addEventListener("click", () => abrirGanancias("mes"));
document.getElementById("cerrar-historial").addEventListener("click", () => dialogoHistorial.close());
dialogoHistorial.addEventListener("click", (evento) => {
  if (evento.target === dialogoHistorial) dialogoHistorial.close();
});
historialPeriodo.addEventListener("change", dibujarHistorial);

// ===== 7. GANANCIAS: venta bruta y ganancia neta =====
const dialogoGanancias = document.getElementById("dialogo-ganancias");
const gananciasPeriodo = document.getElementById("ganancias-periodo");
const ganBruta = document.getElementById("gan-bruta");
const ganCosto = document.getElementById("gan-costo");
const ganNeta = document.getElementById("gan-neta");
const ganFilaNeta = document.getElementById("gan-fila-neta");
const ganDetalle = document.getElementById("gan-detalle");
const ganAvisos = document.getElementById("gan-avisos");

function crearAvisoNota(texto) {
  const p = document.createElement("p");
  p.className = "aviso-nota";
  p.textContent = texto;
  return p;
}

// Aviso (o null) para cuando hay articulos con el precio de compra en $0.00
function avisoSinPrecioCompra(consecuencia) {
  const n = articulos.filter((a) => a.costo === 0).length;
  if (n === 0) return null;
  return crearAvisoNota(
    n + (n === 1 ? " articulo tiene" : " articulos tienen") + " el precio de compra en $0.00. " + consecuencia
  );
}

function dibujarGanancias() {
  const r = resumenVentas(gananciasPeriodo.value);
  ganBruta.textContent = formatoMoneda(r.bruta);
  ganCosto.textContent = formatoMoneda(r.costo);
  ganNeta.textContent = formatoMoneda(r.ganancia);
  ganFilaNeta.classList.toggle("perdida", r.ganancia < 0);

  // Margen = que parte de lo vendido quedo como ganancia
  const partes = [
    r.ventas + (r.ventas === 1 ? " venta" : " ventas"),
    r.unidades + (r.unidades === 1 ? " unidad" : " unidades"),
  ];
  if (r.brutaConCosto > 0) {
    partes.push("margen de ganancia " + Math.round((r.ganancia / r.brutaConCosto) * 1000) / 10 + "%");
  }
  ganDetalle.textContent = partes.join(", ");

  // Avisos para que los numeros no engañen
  ganAvisos.replaceChildren();
  if (r.sinCosto > 0) {
    ganAvisos.append(crearAvisoNota(
      r.sinCosto + (r.sinCosto === 1 ? " venta es" : " ventas son") +
      " de antes de registrar precios de compra. Cuentan en la venta bruta, pero no en el costo ni en la ganancia."
    ));
  }
  const sinCompra = avisoSinPrecioCompra("Si falta registrarlo, la ganancia se ve mas alta de lo real.");
  if (sinCompra) ganAvisos.append(sinCompra);
}

function abrirGanancias(periodo) {
  gananciasPeriodo.value = periodo;
  dibujarGanancias();
  dialogoGanancias.showModal();
}

document.getElementById("abrir-ganancias").addEventListener("click", () => abrirGanancias("hoy"));
document.getElementById("cerrar-ganancias").addEventListener("click", () => dialogoGanancias.close());
dialogoGanancias.addEventListener("click", (evento) => {
  if (evento.target === dialogoGanancias) dialogoGanancias.close();
});
gananciasPeriodo.addEventListener("change", dibujarGanancias);
document.getElementById("gan-ver-ventas").addEventListener("click", () => {
  const periodo = gananciasPeriodo.value;
  dialogoGanancias.close();
  abrirHistorial(periodo);
});

// ----- Comisiones: un porcentaje de la ganancia, por vendedor y por mes -----
const COMISION_PCT = ES_PIEZAS ? 50 : 40; // cambia este numero para las ventas NUEVAS
const dialogoComisiones = document.getElementById("dialogo-comisiones");
const comMes = document.getElementById("com-mes");
const comVendedor = document.getElementById("com-vendedor");
const comLista = document.getElementById("com-lista");

// Una linea por producto vendido. Las ventas anuladas o sin porcentaje no cuentan
function lineasComision(mes) {
  const lineas = [];
  for (const v of ventas) {
    if (v.anulada || typeof v.comisionPct !== "number" || (v.fiado && !v.fechaPagado) || fechaLocal(v.fechaPagado || v.fecha).slice(0, 7) !== mes) continue;
    for (const i of v.items) {
      if (typeof i.costo !== "number") continue;
      const ganancia = Math.round((i.precio - i.costo) * i.cantidad * 100) / 100;
      const comision = Math.round(Math.max(0, ganancia) * v.comisionPct) / 100; // sin ganancia: 0
      lineas.push({ venta: v, item: i, vendedor: v.vendedor || "Sin vendedor", ganancia, comision });
    }
  }
  return lineas.sort((a, b) => Date.parse(b.venta.fecha) - Date.parse(a.venta.fecha));
}

const sumarComision = (lineas) => Math.round(lineas.reduce((s, l) => s + l.comision, 0) * 100) / 100;

function dibujarComisiones() {
  const todas = lineasComision(comMes.value);
  const nombres = [...new Set([...leerVendedores(), ...todas.map((l) => l.vendedor)])];
  const elegido = nombres.includes(comVendedor.value) ? comVendedor.value : "";
  comVendedor.replaceChildren(new Option("Todos", ""), ...nombres.map((n) => new Option(n, n)));
  comVendedor.value = elegido;

  // Una tarjeta por vendedor: nunca se mezclan los totales
  comLista.replaceChildren(...nombres.filter((n) => !elegido || n === elegido).map((nombre) => {
    const suyas = todas.filter((l) => l.vendedor === nombre);
    const pendientes = suyas.filter((l) => !l.venta.comisionPagada);
    const porPagar = sumarComision(pendientes);
    const tarjeta = document.createElement("article");
    tarjeta.className = "venta";
    const titulo = document.createElement("strong");
    titulo.textContent = nombre + ": $" + formatoDinero(sumarComision(suyas));
    const resumen = document.createElement("small");
    resumen.textContent = "Pendiente $" + formatoDinero(porPagar) +
      ", pagada $" + formatoDinero(sumarComision(suyas.filter((l) => l.venta.comisionPagada)));
    const detalle = document.createElement("ul");
    detalle.className = "venta-items";
    for (const l of suyas) {
      const li = document.createElement("li");
      li.textContent = formatoFecha(l.venta.fecha) + ": " + l.item.cantidad + " x " + l.item.nombre +
        ". Ganancia " + formatoMoneda(l.ganancia) + ", " + l.venta.comisionPct + "% = $" +
        formatoDinero(l.comision) + (l.venta.comisionPagada ? " (pagada)" : " (pendiente)");
      detalle.append(li);
    }
    tarjeta.append(titulo, document.createElement("br"), resumen, detalle);
    if (porPagar > 0) {
      tarjeta.append(crearBoton("Marcar pendiente como pagada", "secundario", () => pagarComision(nombre, pendientes, porPagar)));
    }
    return tarjeta;
  }));
  if (nombres.length === 0) comLista.textContent = "No hay comisiones en este mes. Agrega un vendedor en la Caja.";
}

async function pagarComision(nombre, pendientes, monto) {
  if (!confirm("Marcar como pagados $" + formatoDinero(monto) + " a " + nombre + "?")) return;
  const fecha = new Date().toISOString();
  const pagadas = [...new Set(pendientes.map((l) => l.venta))].map((v) => ({ ...v, comisionPagada: fecha }));
  try {
    await guardarTodo([], pagadas);
  } catch {
    alert("No se pudo guardar. No se hizo ningun cambio.");
    return;
  }
  for (const p of pagadas) ventas[ventas.findIndex((v) => v.id === p.id)] = p;
  dibujarComisiones();
}

document.getElementById("abrir-comisiones").addEventListener("click", () => {
  comMes.value = fechaLocal().slice(0, 7); // siempre abre en el mes actual
  dibujarComisiones();
  dialogoComisiones.showModal();
});
document.getElementById("cerrar-comisiones").addEventListener("click", () => dialogoComisiones.close());
dialogoComisiones.addEventListener("click", (evento) => {
  if (evento.target === dialogoComisiones) dialogoComisiones.close();
});
comMes.addEventListener("change", dibujarComisiones);
comVendedor.addEventListener("change", dibujarComisiones);

// ===== 8. RESPALDO: exportar e importar =====
const CLAVE_RESPALDO = "inventario_ultimo_respaldo" + (ES_PIEZAS ? "_piezas" : "");
const botonExportar = document.getElementById("exportar");
const botonImportar = document.getElementById("importar");
const botonRestaurar = document.getElementById("restaurar");
const archivoRespaldo = document.getElementById("archivo-respaldo");
const textoRespaldo = document.getElementById("ultimo-respaldo");
const menuRespaldo = document.getElementById("menu-respaldo");

// Fecha del dispositivo como "2026-12-21" (sin dato: hoy)
function fechaLocal(iso) {
  const hoy = iso ? new Date(iso) : new Date();
  const mes = String(hoy.getMonth() + 1).padStart(2, "0");
  const dia = String(hoy.getDate()).padStart(2, "0");
  return hoy.getFullYear() + "-" + mes + "-" + dia;
}

// Descarga un texto como archivo (la usan el respaldo y el CSV)
function descargarArchivo(contenido, nombreArchivo, tipo) {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Muestra cuanto hace del ultimo respaldo y avisa si ya paso una semana
function mostrarUltimoRespaldo() {
  const guardado = Number(localStorage.getItem(CLAVE_RESPALDO));
  const dias = guardado ? Math.floor((Date.now() - guardado) / 86400000) : null;

  if (dias === null) {
    textoRespaldo.textContent = "Sin respaldos todavia";
  } else if (dias === 0) {
    textoRespaldo.textContent = "Ultimo respaldo: hoy";
  } else {
    textoRespaldo.textContent = "Ultimo respaldo: hace " + dias + (dias === 1 ? " dia" : " dias");
  }
  const pendiente = dias === null || dias >= 7;
  textoRespaldo.classList.toggle("vencido", pendiente);
  menuRespaldo.classList.toggle("pendiente", pendiente); // punto de aviso en el boton
}

// Descarga todo (articulos y ventas) en un archivo. El prefijo es el comienzo del nombre del archivo.
function descargarRespaldo(prefijo) {
  const datos = {
    app: "inventario",
    inventario: INVENTARIO,
    categorias: ES_PIEZAS ? CATEGORIAS : undefined,
    version: 2,
    fecha: new Date().toISOString(),
    articulos: articulos,
    ventas: ventas,
    vendedores: leerVendedores(),
  };
  descargarArchivo(JSON.stringify(datos, null, 2), prefijo + INVENTARIO + "-" + fechaLocal() + ".json", "application/json");
}

function exportarRespaldo() {
  descargarRespaldo("respaldo-inventario-");
  localStorage.setItem(CLAVE_RESPALDO, String(Date.now()));
  mostrarUltimoRespaldo();
}

// ----- Exportar la lista a CSV (para abrir en Excel) -----
const SEPARADOR_CSV = ","; // si Excel junta todo en una sola columna, prueba con ";"

function celdaCSV(valor) {
  let texto = String(valor);
  if (/^[=+\-@]/.test(texto)) texto = "'" + texto; // evita que Excel lo trate como formula
  return '"' + texto.replace(/"/g, '""') + '"';     // las comillas dentro del texto se duplican
}

// Exporta lo que se ve en la tabla (respeta busqueda, filtros y orden)
function exportarCSV() {
  const visibles = articulosFiltrados();
  if (visibles.length === 0) {
    alert("No hay articulos para exportar.");
    return;
  }
  const filas = [["Nombre", "Categoria", "SKU", "Cantidad", "Stock minimo", "Precio de compra", "Precio de venta", "Estado", "Valor"]];
  for (const a of visibles) {
    const valor = Math.round(a.cantidad * a.precio * 100) / 100;
    filas.push([a.nombre, a.categoria, a.sku, a.cantidad, a.minimo, a.costo, a.precio, ETIQUETAS[a.estado], valor]);
  }
  const texto = filas.map((fila) => fila.map(celdaCSV).join(SEPARADOR_CSV)).join("\r\n");
  // El \uFEFF del inicio hace que Excel lea bien la letra ñ
  descargarArchivo("\uFEFF" + texto, "inventario-" + fechaLocal() + ".csv", "text/csv;charset=utf-8");
}

// Revisa que un articulo importado tenga sentido antes de aceptarlo
function esArticuloValido(a) {
  return (
    a !== null &&
    typeof a === "object" &&
    typeof a.id === "string" &&
    typeof a.nombre === "string" &&
    Number.isInteger(a.cantidad) && a.cantidad >= 0 &&
    typeof a.precio === "number" && a.precio >= 0 &&
    (a.minimo === undefined || (Number.isInteger(a.minimo) && a.minimo >= 0)) &&
    (a.costo === undefined || (typeof a.costo === "number" && a.costo >= 0)) &&
    (a.imagen === undefined || a.imagen === "" ||
      (typeof a.imagen === "string" && a.imagen.startsWith("data:image/")))
  );
}

// Copia solo los campos conocidos (ignora cualquier dato extra que traiga el archivo)
function limpiarImportado(a) {
  const texto = (v) => (typeof v === "string" ? v.trim() : "");
  return normalizar({
    id: a.id,
    nombre: texto(a.nombre),
    categoria: texto(a.categoria),
    sku: texto(a.sku),
    cantidad: a.cantidad,
    minimo: a.minimo || 0,
    costo: a.costo || 0,
    precio: a.precio,
    imagen: a.imagen || "",
  });
}

// Revisa una venta importada, igual que esArticuloValido revisa los articulos
function esVentaValida(v) {
  return (
    v !== null &&
    typeof v === "object" &&
    typeof v.id === "string" &&
    typeof v.fecha === "string" && !Number.isNaN(Date.parse(v.fecha)) &&
    typeof v.total === "number" && v.total >= 0 &&
    (v.vendedor === undefined || typeof v.vendedor === "string") &&
    (v.comisionPct === undefined || (typeof v.comisionPct === "number" && v.comisionPct >= 0 && v.comisionPct <= 100)) &&
    (v.comisionPagada === undefined || !Number.isNaN(Date.parse(v.comisionPagada))) &&
    (v.numero === undefined || (Number.isInteger(v.numero) && v.numero > 0)) &&
    (v.cliente === undefined || typeof v.cliente === "string") &&
    (v.anulada === undefined || typeof v.anulada === "boolean") &&
    (v.fechaAnulacion === undefined ||
      (typeof v.fechaAnulacion === "string" && !Number.isNaN(Date.parse(v.fechaAnulacion)))) &&
    (v.fiado === undefined || typeof v.fiado === "boolean") &&
    (v.fechaPagado === undefined || !Number.isNaN(Date.parse(v.fechaPagado))) &&
    (v.abonos === undefined || (Array.isArray(v.abonos) && v.abonos.every(
      (p) => p && typeof p.monto === "number" && p.monto > 0 && !Number.isNaN(Date.parse(p.fecha))))) &&
    Array.isArray(v.items) &&
    v.items.every(
      (i) =>
        i !== null &&
        typeof i === "object" &&
        typeof i.nombre === "string" &&
        Number.isInteger(i.cantidad) && i.cantidad > 0 &&
        typeof i.precio === "number" && i.precio >= 0 &&
        (i.costo === undefined || (typeof i.costo === "number" && i.costo >= 0)) &&
        (i.precioLista === undefined || (typeof i.precioLista === "number" && i.precioLista >= 0)) &&
        (i.rebaja === undefined || (typeof i.rebaja === "number" && i.rebaja >= 0))
    )
  );
}

function limpiarVenta(v) {
  const texto = (x) => (typeof x === "string" ? x.trim() : "");
  const limpia = {
    id: v.id,
    fecha: v.fecha,
    total: v.total,
    items: v.items.map((i) => {
      const item = { id: texto(i.id), nombre: texto(i.nombre), cantidad: i.cantidad, precio: i.precio };
      if (typeof i.costo === "number") item.costo = i.costo; // las ventas viejas no lo tienen
      if (typeof i.precioLista === "number") item.precioLista = i.precioLista;
      if (typeof i.rebaja === "number") item.rebaja = i.rebaja;
      return item;
    }),
  };
  if (texto(v.vendedor)) limpia.vendedor = texto(v.vendedor);
  if (typeof v.comisionPct === "number") limpia.comisionPct = v.comisionPct;
  if (v.comisionPagada) limpia.comisionPagada = v.comisionPagada;
  if (v.numero) limpia.numero = v.numero;
  if (texto(v.cliente)) limpia.cliente = texto(v.cliente);
  if (v.fiado === true) {
    limpia.fiado = true;
    limpia.abonos = (v.abonos || []).map((p) => ({ fecha: p.fecha, monto: p.monto }));
    if (v.fechaPagado) limpia.fechaPagado = v.fechaPagado;
  }
  if (v.anulada === true) {
    limpia.anulada = true;
    if (v.fechaAnulacion) limpia.fechaAnulacion = v.fechaAnulacion;
  }
  return limpia;
}

// Lee y revisa un archivo de respaldo. Devuelve { articulos, ventas } ya limpios, o null si no sirve.
async function leerRespaldo(archivo) {
  let datos;
  try {
    datos = JSON.parse(await archivo.text());
  } catch {
    alert("El archivo no es un respaldo valido.");
    return null;
  }

  // Un respaldo de piezas no puede entrar en telefonos, ni al reves (los viejos son de telefonos)
  const origen = (datos && datos.inventario) || "telefonos";
  if (origen !== INVENTARIO) {
    alert("Ese respaldo es de " + origen + ". Cambia a esa pestaña y vuelve a intentarlo.");
    return null;
  }
  if (ES_PIEZAS && Array.isArray(datos.categorias)) datos.categorias.filter((x) => typeof x === "string" && x).forEach(sumarCategoria);
  const lista = datos && datos.articulos;
  const listaVentas = (datos && datos.ventas) || []; // los respaldos viejos no traen ventas
  if (
    !Array.isArray(lista) || !lista.every(esArticuloValido) ||
    !Array.isArray(listaVentas) || !listaVentas.every(esVentaValida)
  ) {
    alert("El archivo no tiene el formato de un respaldo de este inventario.");
    return null;
  }
  return {
    articulos: lista.map(limpiarImportado),
    ventas: listaVentas.map(limpiarVenta),
    vendedores: limpiarVendedores(datos.vendedores), // los respaldos viejos no la traen
  };
}

// Despues de guardar, se vuelve a leer todo de la base y se redibuja
async function recargarTodo() {
  articulos = (await cargarArticulos()).map(normalizar);
  ventas = await cargarVentas();
  llenarCategorias();
  dibujar();
  dibujarCaja(); // tambien limpia del carrito lo que ya no exista
}

// COMBINAR: suma lo del respaldo a lo que ya hay (si un articulo ya existe, se actualiza)
async function importarRespaldo(archivo) {
  const respaldo = await leerRespaldo(archivo);
  if (!respaldo) return;

  const mensaje =
    "Se importaran " + respaldo.articulos.length + " articulos y " + respaldo.ventas.length + " ventas.\n\n" +
    "Los que ya existan se reemplazaran con los del respaldo y los demas se conservan.\n\n" +
    "Si quieres que la app quede exactamente igual al respaldo, usa Restaurar (reemplazar todo). Continuar?";
  if (!confirm(mensaje)) return;

  await guardarTodo(respaldo.articulos, respaldo.ventas);
  guardarVendedores(limpiarVendedores([...leerVendedores(), ...respaldo.vendedores]));
  await recargarTodo();
  alert("Respaldo importado: " + respaldo.articulos.length + " articulos y " + respaldo.ventas.length + " ventas.");
}

// REEMPLAZAR: borra lo que hay y deja la app exactamente igual al respaldo
async function restaurarRespaldo(archivo) {
  const respaldo = await leerRespaldo(archivo);
  if (!respaldo) return;

  const hayDatos = articulos.length > 0 || ventas.length > 0;
  const mensaje =
    "RESTAURAR Y REEMPLAZAR TODO\n\n" +
    "Se borrara lo que hay ahora (" + articulos.length + " articulos y " + ventas.length + " ventas) y quedara " +
    "exactamente lo del respaldo (" + respaldo.articulos.length + " articulos y " + respaldo.ventas.length + " ventas).\n\n" +
    (hayDatos ? "Antes de borrar se descargara una copia de lo que tienes ahora, por seguridad.\n\n" : "") +
    "Continuar?";
  if (!confirm(mensaje)) return;

  if (hayDatos) descargarRespaldo("respaldo-antes-de-restaurar-"); // red de seguridad

  try {
    await reemplazarTodo(respaldo.articulos, respaldo.ventas);
  } catch {
    alert("No se pudo restaurar. No se hizo ningun cambio.");
    return;
  }
  // Un respaldo viejo no trae vendedores: en ese caso se conservan los actuales
  if (respaldo.vendedores.length > 0) guardarVendedores(respaldo.vendedores, "");
  await recargarTodo();
  alert("Respaldo restaurado: " + respaldo.articulos.length + " articulos y " + respaldo.ventas.length + " ventas.");
}

botonExportar.addEventListener("click", exportarRespaldo);
document.getElementById("exportar-csv").addEventListener("click", exportarCSV);

// El menu se cierra al usar un boton o al tocar fuera de el
menuRespaldo.addEventListener("click", (evento) => {
  if (evento.target.closest("button")) menuRespaldo.open = false;
});
document.addEventListener("click", (evento) => {
  if (!menuRespaldo.contains(evento.target)) menuRespaldo.open = false;
});
// Un mismo selector de archivos sirve para las dos opciones; se recuerda cual se eligio
let modoImportacion = "combinar";
botonImportar.addEventListener("click", () => {
  modoImportacion = "combinar";
  archivoRespaldo.click();
});
botonRestaurar.addEventListener("click", () => {
  modoImportacion = "reemplazar";
  archivoRespaldo.click();
});
archivoRespaldo.addEventListener("change", async () => {
  const archivo = archivoRespaldo.files[0];
  archivoRespaldo.value = ""; // permite elegir el mismo archivo otra vez
  if (!archivo) return;
  if (modoImportacion === "reemplazar") await restaurarRespaldo(archivo);
  else await importarRespaldo(archivo);
});

// ===== 9. APP INSTALABLE (PWA) =====
const botonInstalar = document.getElementById("instalar");
const ayudaIos = document.getElementById("ayuda-ios");
let eventoInstalar = null;

// Es true cuando la app ya se abrio desde el icono instalado
const yaInstalada =
  (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
  navigator.standalone === true;

// Chrome avisa cuando la app se puede instalar; guardamos el aviso para usarlo al tocar el boton
window.addEventListener("beforeinstallprompt", (evento) => {
  evento.preventDefault();
  eventoInstalar = evento;
  botonInstalar.hidden = false;
});

botonInstalar.addEventListener("click", async () => {
  if (!eventoInstalar) return;
  eventoInstalar.prompt();
  await eventoInstalar.userChoice;
  eventoInstalar = null;
  botonInstalar.hidden = true;
});

window.addEventListener("appinstalled", () => {
  botonInstalar.hidden = true;
});

// iPhone no tiene boton de instalar: se muestra el camino manual
const esIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
ayudaIos.hidden = !(esIos && !yaInstalada);

// Registra el service worker (permite abrir la app sin internet)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

// ===== 11. PESTAÑAS, CATEGORIAS Y FIADOS =====
const campoFiado = document.getElementById("caja-fiado");
const campoAbono = document.getElementById("caja-abono");
const dialogoPendientes = document.getElementById("dialogo-pendientes");
campoFiado.addEventListener("change", () => { campoAbono.hidden = !campoFiado.checked; });

document.body.classList.toggle("piezas", ES_PIEZAS);
if (ES_PIEZAS) document.getElementById("nuevo").textContent = "+ Nueva pieza";
for (const boton of document.querySelectorAll("[data-inventario]")) {
  boton.setAttribute("aria-pressed", String(boton.dataset.inventario === INVENTARIO));
  boton.addEventListener("click", () => {
    if (boton.dataset.inventario === INVENTARIO) return;
    localStorage.setItem("inventario_activo", boton.dataset.inventario);
    location.reload(); // recarga la misma pagina con la otra base de datos
  });
}

const botonCategoria = document.getElementById("categoria-nueva");
botonCategoria.hidden = !ES_PIEZAS;
botonCategoria.addEventListener("click", () => {
  const nombre = (prompt("Nombre de la categoria:") || "").trim().slice(0, 40);
  if (!nombre) return;
  const existente = CATEGORIAS.find((c) => c.toLowerCase() === nombre.toLowerCase()) || nombre;
  sumarCategoria(existente);
  llenarCategorias();
  campoCategoria.value = existente;
});

// Lo que falta por pagar de una venta fiada
function saldo(v) {
  const pagado = (v.abonos || []).reduce((s, p) => s + p.monto, 0);
  return Math.max(0, Math.round((v.total - pagado) * 100) / 100);
}
const porCobrar = () => ventas.filter((v) => v.fiado && !v.anulada && saldo(v) > 0);
const totalPorCobrar = () => porCobrar().reduce((s, v) => s + saldo(v), 0);

function dibujarPendientes() {
  const deudas = porCobrar().sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  document.getElementById("pen-total").textContent =
    "Te deben $" + formatoDinero(totalPorCobrar()) + " (" + deudas.length + " pendientes)";
  const lista = document.getElementById("pen-lista");
  lista.replaceChildren(...deudas.map((v) => {
    const poner = (etiqueta, texto) => {
      const e = document.createElement(etiqueta);
      e.textContent = texto;
      return e;
    };
    const barra = document.createElement("progress");
    barra.max = v.total;
    barra.value = v.total - saldo(v);
    const tarjeta = poner("article", "");
    tarjeta.className = "venta deuda";
    tarjeta.append(
      poner("strong", v.cliente + ": $" + formatoDinero(saldo(v))),
      poner("small", formatoFecha(v.fecha) + ". " + v.items.map((i) => i.cantidad + " x " + i.nombre).join(", ")),
      barra,
      poner("small", "Total $" + formatoDinero(v.total) + ", pagado $" + formatoDinero(v.total - saldo(v))),
      crearBoton("Abonar", "", () => abonar(v)),
      crearBoton("Ver factura", "secundario", () => abrirFactura(v))
    );
    return tarjeta;
  }));
  if (deudas.length === 0) lista.textContent = "Nadie te debe nada por ahora.";
}

async function abonar(v) {
  const texto = prompt("Cuanto paga " + v.cliente + "? Debe $" + formatoDinero(saldo(v)), saldo(v));
  if (texto === null) return;
  const monto = Math.round(Number(texto.replace(/,/g, "")) * 100) / 100;
  if (!(monto > 0) || monto > saldo(v)) return alert("Escribe un monto entre 0.01 y " + formatoDinero(saldo(v)));
  const fecha = new Date().toISOString();
  const nueva = { ...v, abonos: [...v.abonos, { fecha, monto }] };
  if (saldo(nueva) === 0) nueva.fechaPagado = fecha;
  try {
    await guardarTodo([], [nueva]);
  } catch {
    return alert("No se pudo guardar el abono.");
  }
  ventas[ventas.findIndex((x) => x.id === v.id)] = nueva;
  dibujar();
  dibujarPendientes();
}

document.getElementById("abrir-pendientes").addEventListener("click", () => {
  dibujarPendientes();
  dialogoPendientes.showModal();
});
document.getElementById("cerrar-pendientes").addEventListener("click", () => dialogoPendientes.close());

// ===== 10. INICIO =====
async function iniciar() {
  mostrarUltimoRespaldo();
  llenarCategorias();
  dibujarVendedores();
  if (!ES_PIEZAS) await migrarDeLocalStorage();
  articulos = (await cargarArticulos()).map(normalizar);
  ventas = await cargarVentas();
  llenarCategorias();
  dibujar();
}
iniciar();