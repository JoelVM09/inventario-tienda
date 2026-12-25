// ===== 1. UTILIDADES: piezas pequeñas que usan todos los demas archivos =====

// ----- Crear elementos de pantalla -----
// h("button", { clase: "secundario", onclick: fn }, "Texto") crea <button class="secundario">Texto</button>
// El texto siempre entra como texto (nunca como HTML), asi un nombre raro no puede romper la pagina.
function h(etiqueta, props, ...hijos) {
  const e = document.createElement(etiqueta);
  const p = props || {};
  for (const [clave, valor] of Object.entries(p)) {
    if (valor === undefined || valor === null || valor === false || clave === "value") continue;
    if (clave === "clase") e.className = valor;
    else if (clave === "estilo") e.style.cssText = valor;
    else if (clave === "data") Object.assign(e.dataset, valor);
    else if (clave.startsWith("on")) e.addEventListener(clave.slice(2), valor);
    else e.setAttribute(clave, valor === true ? "" : valor);
  }
  e.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  if (p.value !== undefined && p.value !== null) e.value = p.value; // al final: un <select> necesita sus opciones primero
  return e;
}

// Dibujos de los iconos (lineas SVG). Para agregar uno, copia sus trazos aqui.
const ICONOS = {
  panel: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  inventario: "M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  caja: "M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h3",
  reparar: "M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8 6.2 21l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.8-.4-.4-2.8z",
  mas: "M4 6h16M4 12h16M4 18h16",
  ventas: "M12 8v4l3 2M3.05 11a9 9 0 1 1 .5 4M3 4v7h7",
  clientes: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  dinero: "M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 12h.01M18 12h.01",
  compras: "M1 4h14v12H1zM15 9h4l4 4v3h-8zM5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4",
  compat: "M7 2h7v14H7zM10 20h9V7M10 5h1",
  notas: "M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h6",
  reportes: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  comisiones: "M19 5L5 19M7.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M16.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  ajustes: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  buscar: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-5-5",
  camara: "M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  lugar: "M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.500 7 12 7 12zM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5",
  comentario: "M4 4h16v12H9l-5 4z",
  alerta: "M12 3L2 20h20zM12 10v4M12 17h.01",
  salir: "M9 21H4V3h5M15 8l4 4-4 4M19 12H9",
  flecha: "M9 5l7 7-7 7",
  nube: "M12 3v12M7 10l5 5 5-5M4 20h16",
  imprimir: "M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6z",
  whatsapp: "M3.500 20.500l1.300-4.200A8.500 8.500 0 1 1 8 19.300zM9 8.500c-.5 3 3 6.800 6.200 6.300l.8-1.600-2-1.100-1 .8c-1-.4-1.700-1.200-2-2.100l.9-.9-.9-2z",
};
function icono(nombre) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ico");
  svg.setAttribute("aria-hidden", "true");
  const trazo = document.createElementNS("http://www.w3.org/2000/svg", "path");
  trazo.setAttribute("d", ICONOS[nombre] || "");
  svg.append(trazo);
  return svg;
}

const boton = (texto, clase, alHacerClic, ico) =>
  h("button", { type: "button", clase, onclick: alHacerClic }, ico && icono(ico), texto);

// ----- Numeros, dinero y fechas -----
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100; // redondea a centavos
const sumar = (lista, fn) => r2(lista.reduce((s, x) => s + (fn(x) || 0), 0));
const numero = (texto) => {
  const n = parseFloat(String(texto ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const formatoDinero = (n) => n.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneda = (n) => (n < 0 ? "-" : "") + "$" + formatoDinero(Math.abs(n || 0)); // -50 -> "-$50.00"
const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);

const DIA = 86400000;
const ahoraISO = () => new Date().toISOString();
// Fecha del dispositivo como "2026-12-21" (sin dato: hoy)
function fechaLocal(iso) {
  const f = iso ? new Date(iso) : new Date();
  return f.getFullYear() + "-" + String(f.getMonth() + 1).padStart(2, "0") + "-" + String(f.getDate()).padStart(2, "0");
}
const formatoFecha = (iso) => new Date(iso).toLocaleString("es-DO", {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
});
// Los campos de fecha guardan "2026-12-21"; se agrega la hora para que no salga el dia anterior
const formatoDia = (f) => new Date(f.length === 10 ? f + "T12:00:00" : f).toLocaleDateString("es-DO", {
  day: "numeric", month: "short", year: "numeric",
});
const diasDesde = (iso) => Math.floor((Date.now() - Date.parse(iso)) / DIA);
const sumarDias = (iso, dias) => new Date(Date.parse(iso) + dias * DIA).toISOString();

// ----- Texto -----
// Quita acentos y mayusculas, para que "bateria" encuentre "Batería"
const simple = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
// Todas las palabras escritas deben aparecer, en cualquier orden
function coincide(busqueda, ...campos) {
  const palabras = simple(busqueda).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return true;
  const texto = simple(campos.join(" "));
  return palabras.every((p) => texto.includes(p));
}
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base", numeric: true });
const separarComas = (t) => [...new Set(String(t || "").split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean))];
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function esperar(fn, ms = 160) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ----- Avisos y ventanas -----
let temporizadorAviso = null;
function mostrarAviso(texto) {
  const aviso = document.getElementById("aviso");
  aviso.textContent = texto;
  // popover: se ve por encima de cualquier ventana abierta
  if (aviso.showPopover) { if (aviso.matches(":popover-open")) aviso.hidePopover(); aviso.showPopover(); }
  aviso.classList.add("visible");
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => {
    aviso.classList.remove("visible");
    if (aviso.hidePopover && aviso.matches(":popover-open")) aviso.hidePopover();
  }, 3500);
}

// Abre una ventana. "protegida" pregunta antes de cerrar si ya se escribio algo
function ventana({ titulo, cuerpo, ancho, protegida, alCerrar }) {
  let sucia = false;
  const dlg = h("dialog", { clase: "ventana " + (ancho || ""), "aria-label": titulo });
  const cerrar = () => { sucia = false; if (dlg.open) dlg.close(); };
  const intentarCerrar = async () => {
    if (protegida && sucia && !(await confirmar("Hay datos sin guardar. Cerrar y perderlos?", "Descartar", true))) return;
    cerrar();
  };
  dlg.append(
    h("div", { clase: "ventana-cabecera" }, h("h2", null, titulo),
      h("button", { type: "button", clase: "cerrar", "aria-label": "Cerrar", onclick: intentarCerrar }, "\u00d7")),
    h("div", { clase: "ventana-cuerpo" }, cuerpo)
  );
  dlg.addEventListener("input", () => { sucia = true; });
  dlg.addEventListener("cancel", (ev) => { // tecla Escape o boton Atras del telefono
    if (ev.target === dlg && protegida && sucia) { ev.preventDefault(); intentarCerrar(); }
  });
  let abajo = false; // solo cierra si el clic empezo y termino en el fondo (no al seleccionar texto)
  dlg.addEventListener("pointerdown", (ev) => { abajo = ev.target === dlg; });
  dlg.addEventListener("click", (ev) => { if (ev.target === dlg && abajo) intentarCerrar(); });
  dlg.addEventListener("close", () => { dlg.remove(); if (alCerrar) alCerrar(); });
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, cerrar };
}

function preguntar(titulo, contenido, botones) {
  return new Promise((resolver) => {
    let respuesta = null;
    const v = ventana({
      titulo, ancho: "chica",
      cuerpo: [contenido, h("div", { clase: "acciones-form" }, botones.map(([texto, clase, valor]) =>
        boton(texto, clase, () => {
          respuesta = typeof valor === "function" ? valor() : valor;
          v.cerrar();
        })))],
      alCerrar: () => resolver(respuesta),
    });
  });
}
const parrafos = (texto) => texto.split("\n").filter(Boolean).map((t) => h("p", { clase: "texto" }, t));
const avisar = (texto, titulo = "Aviso") => preguntar(titulo, parrafos(texto), [["Entendido", "", true]]);
const confirmar = (texto, si = "Continuar", peligro = false) =>
  preguntar("Confirmar", parrafos(texto), [[si, peligro ? "rojo" : "", true], ["Cancelar", "secundario", false]]).then(Boolean);
// Devuelve el texto escrito, o null si se cancela
function pedir(titulo, etiqueta, valor = "", props = {}) {
  const entrada = h("input", { type: "text", maxlength: 120, value: valor, ...props });
  const p = preguntar(titulo, h("label", null, etiqueta, entrada), [["Aceptar", "", () => entrada.value.trim()], ["Cancelar", "secundario", null]]);
  entrada.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); entrada.closest("dialog").querySelector(".acciones-form button").click(); }
  });
  entrada.focus();
  entrada.select();
  return p;
}

// ----- Formularios -----
const campo = (etiqueta, control, ayuda) => h("label", null, etiqueta, control, ayuda && h("small", null, ayuda));
const entrada = (name, value, props) => h("input", { type: "text", name, value: value ?? "", maxlength: 120, autocomplete: "off", ...props });
const entradaDinero = (name, value, props) => entrada(name, value, { type: "number", inputmode: "decimal", min: 0, step: "0.01", ...props });
const entradaEntero = (name, value, props) => entrada(name, value, { type: "number", inputmode: "numeric", min: 0, step: 1, ...props });
const area = (name, value, props) => h("textarea", { name, rows: 3, maxlength: 2000, value: value ?? "", ...props });
// opciones: ["texto", ...] o [["valor", "Texto"], ...]
const lista = (name, opciones, value, props) => h("select", { name, value, ...props },
  opciones.map((o) => (Array.isArray(o) ? h("option", { value: o[0] }, o[1]) : h("option", { value: o }, o))));
const marca = (name, texto, marcado, props) =>
  h("label", { clase: "marca" }, h("input", { type: "checkbox", name, checked: !!marcado, ...props }), h("span", null, texto));
// Modelos de telefono, agregados uno por uno. En el formulario salen como "modelos", separados por coma.
function campoModelos(valor, ayuda) {
  let puestos = separarComas(valor);
  const oculto = h("input", { type: "hidden", name: "modelos" });
  const texto = h("input", { type: "text", maxlength: 500, autocomplete: "off", list: "modelos-conocidos", enterkeyhint: "done", placeholder: "iPhone 11", "aria-label": "Agregar modelo" });
  const caja = h("div", { clase: "pastillas" });
  const anotar = () => { oculto.value = [...puestos, ...separarComas(texto.value)].join(", "); }; // lo escrito sin tocar Agregar tambien cuenta
  const pintar = () => {
    caja.replaceChildren(...puestos.map((m) => h("button", { type: "button", clase: "pastilla quitable", "aria-label": "Quitar " + m, onclick: () => {
      puestos = puestos.filter((x) => x !== m);
      pintar();
      oculto.dispatchEvent(new Event("input", { bubbles: true })); // para que la ventana avise si se cierra sin guardar
    } }, m, h("b", null, "\u00d7"))));
    anotar();
  };
  const poner = (modelos) => {
    for (const m of modelos) if (!puestos.some((x) => claveModelo(x) === claveModelo(m))) puestos.push(m);
    pintar();
  };
  const tomar = () => { const m = separarComas(texto.value); texto.value = ""; poner(m); texto.focus(); };
  texto.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); tomar(); } });
  texto.addEventListener("input", () => { if (/[,;]\s*$/.test(texto.value)) tomar(); else anotar(); });
  pintar();
  const conocidos = [...new Set([...db.compat.flatMap((c) => c.modelos), ...db.articulos.flatMap((a) => separarComas(a.modelos))])].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const nodo = h("div", { clase: "campo" }, h("span", null, "Modelos compatibles"), caja, h("div", { clase: "con-boton" }, texto, boton("Agregar", "secundario", tomar)),
    h("datalist", { id: "modelos-conocidos" }, conocidos.map((m) => h("option", { value: m }))), oculto, ayuda && h("small", null, ayuda));
  return { nodo, poner, vacio: () => oculto.value === "" };
}
const dos = (...hijos) => h("div", { clase: "fila-2" }, hijos);
const seccion = (titulo, ...hijos) => h("fieldset", null, h("legend", null, titulo), hijos);

function datosDe(form) {
  const datos = {};
  for (const c of form.elements) {
    if (!c.name) continue;
    datos[c.name] = c.type === "checkbox" ? c.checked : c.value.trim();
  }
  return datos;
}

// Ventana con formulario. alGuardar(datos) puede devolver false para dejarla abierta.
function formulario({ titulo, campos, guardar = "Guardar", ancho, alGuardar, alCerrar, extra }) {
  const enviar = h("button", { type: "submit" }, guardar);
  const form = h("form", null, campos, h("div", { clase: "acciones-form" }, enviar, extra));
  const v = ventana({ titulo, cuerpo: form, ancho, protegida: true, alCerrar });
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (enviar.disabled) return; // evita guardar dos veces por un doble toque
    enviar.disabled = true;
    try {
      if ((await alGuardar(datosDe(form), form)) !== false) v.cerrar();
    } catch (error) {
      await avisar("No se pudo guardar. No se hizo ningun cambio.\n" + (error?.message || ""));
    } finally {
      enviar.disabled = false;
    }
  });
  return { ...v, form };
}

// Muestra una lista larga por partes: solo dibuja lo necesario (mucho mas rapido con cientos de articulos)
function listaPorPartes(contenedor, elementos, dibujarUno, vacio, porParte = 40) {
  let puestos = 0;
  contenedor.replaceChildren();
  if (elementos.length === 0) return contenedor.append(h("p", { clase: "vacio" }, vacio));
  const mas = boton("Ver mas", "secundario ver-mas", () => poner());
  const poner = () => {
    mas.remove();
    contenedor.append(...elementos.slice(puestos, puestos + porParte).map(dibujarUno));
    puestos += porParte;
    if (puestos < elementos.length) {
      mas.textContent = "Ver mas (" + (elementos.length - puestos) + ")";
      contenedor.append(mas);
    }
  };
  poner();
}

// Fila de botones para elegir una sola opcion
function pestanas(opciones, elegida, alCambiar) {
  const caja = h("div", { clase: "pestanas", role: "group" });
  for (const [valor, texto] of opciones) {
    caja.append(h("button", {
      type: "button", "aria-pressed": String(valor === elegida), data: { valor },
      onclick: (ev) => {
        for (const b of caja.children) b.setAttribute("aria-pressed", String(b === ev.currentTarget));
        alCambiar(valor);
      },
    }, texto));
  }
  return caja;
}
const dato = (etiqueta, valor, clase) => h("div", { clase: "dato " + (clase || "") }, h("span", null, etiqueta), h("strong", null, valor));
const pastilla = (texto, color) => h("span", { clase: "pastilla " + (color || "") }, texto);

// ----- Imagenes -----
function reducirImagen(archivo, maximo = 400, calidad = 0.8) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, maximo / Math.max(img.width, img.height));
      const lienzo = h("canvas");
      lienzo.width = Math.round(img.width * escala);
      lienzo.height = Math.round(img.height * escala);
      const ctx = lienzo.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(url);
      resolver(lienzo.toDataURL("image/jpeg", calidad));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error("No se pudo leer la imagen.")); };
    img.src = url;
  });
}
// Dos botones: abrir la camara directamente o elegir una foto guardada
function botonesFoto(alElegir, varias) {
  const crear = (texto, ico, camara) => {
    const input = h("input", { type: "file", accept: "image/*", clase: "solo-lectores", capture: camara && "environment", multiple: varias && !camara });
    input.addEventListener("change", async () => {
      const archivos = [...input.files];
      input.value = "";
      for (const a of archivos) {
        try { await alElegir(a); } catch (e) { await avisar("No se pudo usar esa imagen. Prueba con otra.\n" + e.message); }
      }
    });
    return h("label", { clase: "archivo" }, input, icono(ico), texto);
  };
  return h("div", { clase: "fila-2" }, crear("Tomar foto", "camara", true), crear("Elegir imagen", "nube", false));
}
const verFoto = (src, titulo = "Foto") => ventana({ titulo, ancho: "grande", cuerpo: h("img", { src, alt: titulo, clase: "foto-grande" }) });

// ----- Archivos -----
function descargarArchivo(contenido, nombreArchivo, tipo) {
  const url = URL.createObjectURL(contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo }));
  h("a", { href: url, download: nombreArchivo }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ----- WhatsApp -----
function telefonoWA(tel) {
  const n = String(tel || "").replace(/\D/g, "");
  return n.length === 10 ? cfg.prefijo + n : n; // 809 555 1234 -> 18095551234
}
async function abrirWhatsApp(tel, texto) {
  const n = telefonoWA(tel);
  if (n.length < 10) { await avisar("Este cliente no tiene un telefono valido."); return false; }
  window.open("https://wa.me/" + n + "?text=" + encodeURIComponent(texto), "_blank", "noopener");
  return true;
}
// "Hola {cliente}" + { cliente: "Ana" } -> "Hola Ana"
const llenarPlantilla = (texto, datos) => texto.replace(/\{(\w+)\}/g, (todo, clave) => datos[clave] ?? todo);

// ----- Codigo de barras (Code 128, juego B: letras, numeros y simbolos comunes) -----
const CODE128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 " +
  "131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 " +
  "213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 " +
  "112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 " +
  "421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112").split(" ");
function codigoBarras(texto) {
  const valores = [...texto].map((c) => c.charCodeAt(0) - 32);
  if (texto === "" || valores.some((v) => v < 0 || v > 94)) return null; // tiene letras que el codigo no admite (ñ, acentos)
  const control = valores.reduce((s, v, i) => s + v * (i + 1), 104) % 103;
  let x = 10, d = "";
  for (const v of [104, ...valores, control, 106]) {
    [...CODE128[v]].forEach((ancho, i) => {
      if (i % 2 === 0) d += "M" + x + " 0h" + ancho + "v40h-" + ancho + "z";
      x += Number(ancho);
    });
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 " + (x + 10) + " 40");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "barras");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  svg.append(p);
  return svg;
}

// ----- Excel (.xlsx): es un ZIP con textos adentro, aqui se arma sin librerias -----
// hojas: [{ nombre, filas: [["Titulo", ...], [valor, ...]] }]
function crearExcel(hojas) {
  const x = (t) => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const letra = (i) => (i >= 26 ? letra(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
  const hoja = (filas) => {
    const anchos = (filas[0] || []).map((_, c) => Math.min(45, Math.max(10, ...filas.slice(0, 200).map((f) => String(f[c] ?? "").length + 2))));
    return cab + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (anchos.length ? "<cols>" + anchos.map((a, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + a + '" customWidth="1"/>').join("") + "</cols>" : "") +
      "<sheetData>" + filas.map((fila, f) => '<row r="' + (f + 1) + '">' + fila.map((v, c) => {
        const ref = 'r="' + letra(c) + (f + 1) + '"';
        if (typeof v === "number" && Number.isFinite(v)) return "<c " + ref + (Number.isInteger(v) ? "" : ' s="2"') + "><v>" + v + "</v></c>";
        return "<c " + ref + ' t="inlineStr"' + (f === 0 ? ' s="1"' : "") + '><is><t xml:space="preserve">' + x(v ?? "") + "</t></is></c>";
      }).join("") + "</row>").join("") + "</sheetData></worksheet>";
  };
  const tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const relPaquete = "http://schemas.openxmlformats.org/package/2006/relationships";
  const archivos = {
    "[Content_Types].xml": cab + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + tipo + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + tipo + 'styles+xml"/>' +
      hojas.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + tipo + 'worksheet+xml"/>').join("") + "</Types>",
    "_rels/.rels": cab + '<Relationships xmlns="' + relPaquete + '"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": cab + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + rel + '"><sheets>' +
      hojas.map((q, i) => '<sheet name="' + x(q.nombre.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") + "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels": cab + '<Relationships xmlns="' + relPaquete + '">' +
      hojas.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") +
      '<Relationship Id="rId' + (hojas.length + 1) + '" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>',
    "xl/styles.xml": cab + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="4" applyNumberFormat="1"/></cellXfs></styleSheet>',
  };
  hojas.forEach((q, i) => { archivos["xl/worksheets/sheet" + (i + 1) + ".xml"] = hoja(q.filas); });
  return crearZip(archivos);
}

function crearZip(archivos) {
  const tabla = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const b of bytes) c = tabla[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const partes = [], indice = [];
  let lugar = 0;
  for (const [nombre, texto] of Object.entries(archivos)) {
    const n = new TextEncoder().encode(nombre);
    const d = new TextEncoder().encode(texto);
    const comun = new DataView(new ArrayBuffer(26)); // datos que se repiten en la cabecera y en el indice
    comun.setUint16(0, 20, true);
    comun.setUint16(2, 0x0800, true);
    comun.setUint16(8, 0x21, true); // fecha fija: 1 de enero de 1980
    comun.setUint32(10, crc(d), true);
    comun.setUint32(14, d.length, true);
    comun.setUint32(18, d.length, true);
    comun.setUint16(22, n.length, true);
    partes.push(new Uint8Array([0x50, 0x4b, 3, 4]), comun.buffer, n, d);
    const fin = new DataView(new ArrayBuffer(14));
    fin.setUint32(10, lugar, true);
    indice.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), comun.buffer, fin.buffer, n);
    lugar += 30 + n.length + d.length;
  }
  const tam = indice.reduce((s, p) => s + p.byteLength, 0);
  const cuantos = Object.keys(archivos).length;
  const cierre = new DataView(new ArrayBuffer(22));
  cierre.setUint32(0, 0x06054b50, true);
  cierre.setUint16(8, cuantos, true);
  cierre.setUint16(10, cuantos, true);
  cierre.setUint32(12, tam, true);
  cierre.setUint32(16, lugar, true);
  return new Blob([...partes, ...indice, cierre.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const descargarExcel = (hojas, nombre) => descargarArchivo(crearExcel(hojas), nombre + "-" + fechaLocal() + ".xlsx");

// ----- Firma con el dedo -----
function cuadroFirma() {
  const lienzo = h("canvas", { width: 600, height: 220, clase: "firma" });
  const ctx = lienzo.getContext("2d");
  let vacia = true;
  const limpiar = () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 600, 220); vacia = true; };
  limpiar();
  const punto = (ev) => {
    const r = lienzo.getBoundingClientRect();
    return [((ev.clientX - r.left) * 600) / r.width, ((ev.clientY - r.top) * 220) / r.height];
  };
  lienzo.addEventListener("pointerdown", (ev) => {
    lienzo.setPointerCapture(ev.pointerId);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#00042b";
    ctx.beginPath(); ctx.moveTo(...punto(ev));
  });
  lienzo.addEventListener("pointermove", (ev) => {
    if (!lienzo.hasPointerCapture(ev.pointerId)) return;
    ctx.lineTo(...punto(ev)); ctx.stroke(); vacia = false;
  });
  return { nodo: lienzo, limpiar, leer: () => (vacia ? "" : lienzo.toDataURL("image/png")) };
}

// ----- Pantallas de la app: cada archivo registra las suyas aqui -----
// { titulo, ico, permiso, dibujar(contenedor, parametro) } ; dibujar devuelve la funcion que la actualiza
const VISTAS = {};

// ----- Imprimir: copia un contenido a la hoja y abre la ventana de impresion -----
function imprimir(nodo, tamano = "auto", margen = "10mm") {
  const hoja = document.getElementById("impresion");
  hoja.replaceChildren(h("style", null, "@page { size: " + tamano + "; margin: " + margen + "; }"), nodo);
  // espera a que carguen las imagenes (el logo) antes de imprimir
  Promise.all([...hoja.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))).then(() => window.print());
}

// Como append y replaceChildren, pero ignoran los "false" (sirve para partes que dependen de un permiso)
const agregar = (cont, ...hijos) => cont.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
const rellenar = (cont, ...hijos) => { cont.replaceChildren(); agregar(cont, ...hijos); };
