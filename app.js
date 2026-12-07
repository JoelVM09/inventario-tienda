// ===== 1. ALMACEN: IndexedDB (unico lugar que sabe donde se guardan los datos) =====
const NOMBRE_BD = "inventario_bd";
const TABLA = "articulos";

let bdPromesa = null;

function abrirBD() {
  if (!bdPromesa) {
    bdPromesa = new Promise((resolver, rechazar) => {
      const peticion = indexedDB.open(NOMBRE_BD, 1);
      peticion.onupgradeneeded = () => {
        peticion.result.createObjectStore(TABLA, { keyPath: "id" });
      };
      peticion.onsuccess = () => resolver(peticion.result);
      peticion.onerror = () => rechazar(peticion.error);
    });
  }
  return bdPromesa;
}

async function hacer(modo, accion) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const transaccion = bd.transaction(TABLA, modo);
    const peticion = accion(transaccion.objectStore(TABLA));
    transaccion.oncomplete = () => resolver(peticion.result);
    transaccion.onerror = () => rechazar(transaccion.error);
  });
}

const cargarArticulos = () => hacer("readonly", (tabla) => tabla.getAll());
const guardarArticulo = (articulo) => hacer("readwrite", (tabla) => tabla.put(articulo));
const eliminarArticulo = (id) => hacer("readwrite", (tabla) => tabla.delete(id));

// Guarda una lista completa en una sola transaccion: o se guardan todos o ninguno
async function guardarVarios(lista) {
  const bd = await abrirBD();
  return new Promise((resolver, rechazar) => {
    const transaccion = bd.transaction(TABLA, "readwrite");
    const tabla = transaccion.objectStore(TABLA);
    for (const a of lista) tabla.put(a);
    transaccion.oncomplete = () => resolver();
    transaccion.onerror = () => rechazar(transaccion.error);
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
  "Fundas y protectores",
  "Cargadores",
  "Cables",
  "Audifonos",
  "Baterias",
  "Pantallas y repuestos",
  "Herramientas",
  "Otros",
];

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
  const completo = { categoria: "", sku: "", minimo: 0, imagen: "", ...a };
  // Si la categoria esta vacia o ya no existe en la lista, pasa a "Otros"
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
const statValor = document.getElementById("stat-valor");
const chipBajo = document.getElementById("chip-bajo");
const chipAgotado = document.getElementById("chip-agotado");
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

  const menos = crearBoton("-", "secundario", () => cambiarCantidad(a, -1));
  menos.disabled = a.cantidad === 0;
  menos.setAttribute("aria-label", "Restar uno a " + a.nombre);
  const mas = crearBoton("+", "secundario", () => cambiarCantidad(a, 1));
  mas.setAttribute("aria-label", "Sumar uno a " + a.nombre);
  const numero = document.createElement("span");
  numero.textContent = a.cantidad;
  const cantidad = document.createElement("div");
  cantidad.className = "cantidad";
  cantidad.append(menos, numero, mas);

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
  const valorTotal = articulos.reduce((suma, a) => suma + a.cantidad * a.precio, 0);
  statArticulos.textContent = articulos.length;
  statBajo.textContent = bajos;
  statAgotado.textContent = agotados;
  statValor.textContent = "$" + formatoDinero(valorTotal);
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

// Suma o resta unidades sin abrir el formulario (ventas y entradas rapidas)
async function cambiarCantidad(a, cambio) {
  a.cantidad = Math.max(0, a.cantidad + cambio);
  a.estado = calcularEstado(a.cantidad, a.minimo);
  // Si justo se esta editando este articulo, el formulario debe mostrar la cantidad nueva
  if (editandoId === a.id) document.getElementById("cantidad").value = a.cantidad;
  dibujar(); // primero se dibuja (respuesta inmediata) y luego se guarda
  await guardarArticulo(a);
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

// ===== 5. RESPALDO: exportar e importar =====
const CLAVE_RESPALDO = "inventario_ultimo_respaldo";
const botonExportar = document.getElementById("exportar");
const botonImportar = document.getElementById("importar");
const archivoRespaldo = document.getElementById("archivo-respaldo");
const textoRespaldo = document.getElementById("ultimo-respaldo");
const menuRespaldo = document.getElementById("menu-respaldo");

function fechaLocal() {
  const hoy = new Date();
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

function exportarRespaldo() {
  const datos = {
    app: "inventario",
    version: 1,
    fecha: new Date().toISOString(),
    articulos: articulos,
  };
  descargarArchivo(
    JSON.stringify(datos, null, 2),
    "respaldo-inventario-" + fechaLocal() + ".json",
    "application/json"
  );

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
  const filas = [["Nombre", "Categoria", "SKU", "Cantidad", "Stock minimo", "Precio", "Estado", "Valor"]];
  for (const a of visibles) {
    const valor = Math.round(a.cantidad * a.precio * 100) / 100;
    filas.push([a.nombre, a.categoria, a.sku, a.cantidad, a.minimo, a.precio, ETIQUETAS[a.estado], valor]);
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
    precio: a.precio,
    imagen: a.imagen || "",
  });
}

async function importarRespaldo(archivo) {
  let datos;
  try {
    datos = JSON.parse(await archivo.text());
  } catch {
    alert("El archivo no es un respaldo valido.");
    return;
  }

  const lista = datos && datos.articulos;
  if (!Array.isArray(lista) || !lista.every(esArticuloValido)) {
    alert("El archivo no tiene el formato de un respaldo de este inventario.");
    return;
  }

  const mensaje =
    "Se importaran " + lista.length + " articulos.\n\n" +
    "Los que ya existan se reemplazaran con los del respaldo y los demas se conservan. Continuar?";
  if (!confirm(mensaje)) return;

  await guardarVarios(lista.map(limpiarImportado));
  articulos = (await cargarArticulos()).map(normalizar);
  dibujar();
  alert("Respaldo importado: " + lista.length + " articulos.");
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
botonImportar.addEventListener("click", () => archivoRespaldo.click());
archivoRespaldo.addEventListener("change", async () => {
  const archivo = archivoRespaldo.files[0];
  archivoRespaldo.value = ""; // permite elegir el mismo archivo otra vez
  if (archivo) await importarRespaldo(archivo);
});

// ===== 6. INICIO =====
async function iniciar() {
  mostrarUltimoRespaldo();
  llenarCategorias();
  await migrarDeLocalStorage();
  articulos = (await cargarArticulos()).map(normalizar);
  dibujar();
}
iniciar();