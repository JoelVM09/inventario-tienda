// ===== 12. NUBE: cuentas y sincronizacion entre equipos (Supabase) =====
// Como funciona: cada cambio se guarda primero en este equipo y queda anotado en "salida".
// sincronizar() sube lo anotado y baja lo que hicieron los demas. Sin internet, se sube despues.
// Los permisos los revisa el servidor (ver supabase/migrations), no solo esta pantalla.


// ----- Conexion -----
class ErrorNube extends Error { constructor(texto, estado) { super(texto); this.estado = estado; } } // estado 0 = sin internet
async function llamarNube(ruta, { metodo = "POST", cuerpo, token, tipo = "application/json", espera = 30000, cache } = {}) {
  let r;
  try {
    r = await fetch(NUBE.url + ruta, {
      method: metodo, signal: AbortSignal.timeout(espera), cache: "no-store",
      headers: { apikey: NUBE.clave, ...(token ? { Authorization: "Bearer " + token } : {}), ...(cuerpo === undefined ? {} : { "Content-Type": tipo }), ...(cache ? { "Cache-Control": cache } : {}) },
      body: cuerpo === undefined ? undefined : cuerpo instanceof Blob ? cuerpo : JSON.stringify(cuerpo),
    });
  } catch { throw new ErrorNube("No hay conexion con la nube.", 0); }
  if (r.ok) return r;
  const d = await r.json().catch(() => ({}));
  const e = new ErrorNube(d.error_description || d.msg || d.message || d.error || "Error " + r.status, r.status);
  e.codigo = d.error_code || d.code || d.statusCode || d.error;
  throw e;
}

const enTurno = (nombre, fn) => (navigator.locks ? navigator.locks.request(nombre, fn) : fn()); // una sola pestaña a la vez
const guardarSesion = (datos) => { Object.assign(sesion, datos); localStorage.setItem("vm_sesion", JSON.stringify(sesion)); };
const deToken = (d) => ({ acceso: d.access_token, renovar: d.refresh_token, vence: Date.now() + (d.expires_in || 3600) * 1000 });
let sesionVencida = false;

async function tokenActual() {
  if (sesion.vence - 60000 > Date.now()) return sesion.acceso;
  return enTurno("vm_token", async () => {
    const otra = JSON.parse(localStorage.getItem("vm_sesion") || "null"); // quizas otra pestaña ya lo renovo
    if (otra && otra.uid === sesion.uid) Object.assign(sesion, otra);
    if (sesion.vence - 60000 > Date.now()) return sesion.acceso;
    try {
      guardarSesion(deToken(await (await llamarNube("/auth/v1/token?grant_type=refresh_token", { cuerpo: { refresh_token: sesion.renovar } })).json()));
    } catch (e) {
      if (e.estado >= 400 && e.estado < 500 && e.estado !== 429) sesionVencida = true;
      throw e;
    }
    return sesion.acceso;
  });
}
async function funcionNube(nombre, datos, espera) {
  return (await llamarNube("/rest/v1/rpc/" + nombre, { cuerpo: datos, token: await tokenActual(), espera })).json();
}

async function entrarNube(correo, clave) {
  let d;
  try { d = await (await llamarNube("/auth/v1/token?grant_type=password", { cuerpo: { email: correo, password: clave } })).json(); } catch (e) {
    throw e.estado === 400 ? new Error("El correo o la contraseña no son correctos.") : e.estado === 429 ? new Error("Demasiados intentos. Espera unos minutos.") : e;
  }
  const cuentas = JSON.parse(localStorage.getItem("vm_cuentas") || "{}");
  localStorage.setItem("vm_sesion", JSON.stringify({ uid: d.user.id, correo: d.user.email, persona: cuentas[d.user.id] || "", ...deToken(d) }));
}

// ----- Que cambio: solo se sube la diferencia, para no pisar lo que hizo otro equipo -----
const SECRETOS = { articulos: ["estado"], ordenes: ["clave"], equipo: ["pin", "sal", "recuperacion"], fotos: ["data"] };
const LISTAS_NUBE = { articulos: ["imeis"], ventas: ["abonos", "devoluciones", "historial"], ordenes: ["pagos", "historial", "piezas", "fotos", "externos"], clientes: ["interacciones", "puntosAjustes"], donantes: ["partes"] };
// Texto igual para dos objetos iguales, sin importar el orden de sus campos
const canon = (x) => (Array.isArray(x) ? "[" + x.map((y) => canon(y ?? null)).join() + "]"
  : x && typeof x === "object" ? "{" + Object.keys(x).filter((k) => x[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canon(x[k])).join() + "}" : JSON.stringify(x ?? null));
const sinCosto = (x) => { if (!x || typeof x !== "object") return canon(x); const { costo, ...r } = x; return canon(r); };

function publico(t, r) {
  const { id, actualizado, ...d } = r;
  for (const k of SECRETOS[t] || []) delete d[k];
  return d;
}
function diferencia(t, antes, ahora) {
  const a = publico(t, antes), b = publico(t, ahora);
  const op = { t, id: ahora.id };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (canon(a[k]) === canon(b[k])) continue;
    if (b[k] === undefined) (op.q ||= []).push(k);
    else if ((t === "articulos" || t === "forros") && k === "cantidad" && typeof a[k] === "number") (op.mas ||= {})[k] = b[k] - a[k];
    else if (LISTAS_NUBE[t]?.includes(k) && Array.isArray(b[k])) {
      const quedan = (a[k] || []).map(canon);
      const mas = b[k].filter((x) => { const n = quedan.indexOf(canon(x)); if (n >= 0) quedan.splice(n, 1); return n < 0; });
      const menos = quedan.map((x) => JSON.parse(x));
      if (mas.length || menos.length) (op.l ||= {})[k] = { mas, menos };
    } else (op.p ||= {})[k] = b[k];
  }
  return op.p || op.q || op.mas || op.l ? op : null;
}
// Lo mismo que hace private.fusionar en el servidor
function unirCambio(r, op) {
  const d = { ...r, ...op.p };
  for (const k of op.q || []) delete d[k];
  for (const [k, n] of Object.entries(op.mas || {})) d[k] = (d[k] || 0) + n;
  for (const [k, c] of Object.entries(op.l || {})) {
    const l = [...(d[k] || [])];
    for (const x of c.menos) { const n = l.findIndex((y) => sinCosto(y) === sinCosto(x)); if (n >= 0) l.splice(n, 1); }
    d[k] = [...l, ...c.mas];
  }
  return d;
}

// Si mientras alguien llenaba un formulario llego un cambio de otro equipo, aqui queda la version que estaba viendo
const versiones = new Map();
function recordarVersion(t, r) {
  if (!r?.actualizado) return;
  versiones.set(t + "/" + r.id + "/" + r.actualizado, r);
  if (versiones.size > 3000) versiones.delete(versiones.keys().next().value);
}

let ultimoLote = 0;
function prepararLotes(cambios, nuevos, borrar) {
  const ops = [];
  const extra = [];
  for (const [t, regs] of Object.entries(cambios)) {
    if (t === "copias") continue;
    regs.forEach((original, n) => {
      const r = nuevos[t][n];
      if (t === "meta") {
        if (r.id === "config") { const op = diferencia("config", { ...cfg, id: "config" }, r); if (op) ops.push(op); }
        return;
      }
      const actual = t === "fotos" ? null : buscar(t, r.id);
      if (t === "ordenes") r.conClave = r.clave ? true : !enTaller(r) || actual?.clave ? false : !!actual?.conClave;
      if (!actual) { ops.push({ t, id: r.id, n: true, p: publico(t, r) }); if (t === "fotos" && r.data) extra.push({ id: "foto-" + r.id, foto: r.id }); return; }
      const base = versiones.get(t + "/" + r.id + "/" + original.actualizado) || actual;
      const op = diferencia(t, base, r);
      if (op) ops.push(op);
      if (base !== actual) { // se une con lo que llego mientras tanto
        const u = unirCambio(actual, op || {});
        if (t === "ordenes") u.clave = r.clave || (enTaller(u) ? actual.clave : null);
        nuevos[t][n] = { ...(t === "articulos" ? normalizar(u) : u), actualizado: r.actualizado };
      }
    });
  }
  for (const [t, ids] of Object.entries(borrar)) if (t !== "meta" && t !== "copias") for (const id of ids) ops.push({ t, id, b: true });
  const lotes = [];
  for (let i = 0; i < ops.length; i += 300) { // una venta es un solo paquete; solo un respaldo grande se parte
    ultimoLote = Math.max(ultimoLote + 1, Date.now());
    lotes.push({ id: String(ultimoLote).padStart(15, "0") + "-" + crypto.getRandomValues(new Uint32Array(2)).join(""), ops: ops.slice(i, i + 300) });
  }
  return [...lotes, ...extra];
}

// ----- Sincronizar -----
const nube = { estado: "", pendientes: 0, ultima: 0, importado: true, espera: 0, fallos: 0 };
let cicloActual = null;
let avisoPronto = 0;
const pronto = () => { clearTimeout(avisoPronto); avisoPronto = setTimeout(() => sincronizar(), 250); pintarNube(); };
function sincronizar() {
  if (!sesion || sesionVencida) return Promise.resolve(false);
  if (!cicloActual) cicloActual = enTurno("vm_sync", ciclo).finally(() => { cicloActual = null; });
  return cicloActual;
}
async function ciclo() {
  try {
    nube.estado = "subiendo"; pintarNube();
    let guardada = (await leer("meta", "nube")) || { rev: 0, firma: null };
    let { rev, firma } = guardada;
    let todo = null; // filas acumuladas cuando hay que bajar todo de nuevo
    for (;;) {
      const lotes = [];
      let peso = 0;
      for (const l of (await leer("salida")).filter((x) => x.ops)) { // salen en orden, hasta unos 2 MB por viaje
        const p = JSON.stringify(l.ops).length;
        if (lotes.length && (peso + p > 2e6 || lotes.length >= 50)) break;
        peso += p; lotes.push(l);
      }
      const r = await funcionNube("sincronizar", { p_lotes: lotes, p_desde: rev, p_firma: firma });
      if (r.error === "sin_acceso") { await accesoQuitado(); return false; }
      if (r.error) throw new ErrorNube(r.error, 500);
      nube.importado = r.importado;
      if (r.persona !== sesion.persona) {
        guardarSesion({ persona: r.persona });
        localStorage.setItem("vm_cuentas", JSON.stringify({ ...JSON.parse(localStorage.getItem("vm_cuentas") || "{}"), [sesion.uid]: r.persona }));
      }
      if (r.rechazados.length) { // el servidor no lo acepto: se deshace aqui bajando todo otra vez
        const malos = r.rechazados.map((x) => x.id);
        await transaccion(["salida"], (almacen) => [...malos, ...r.hechos].forEach((id) => almacen("salida").delete(id)));
        avisar("La nube no acepto " + plural(malos.length, "cambio", "cambios") + " y se deshizo en este equipo:\n" + [...new Set(r.rechazados.map((x) => x.error))].join("\n") + "\n" +
          lotes.filter((l) => malos.includes(l.id)).map(describirLote).filter(Boolean).join("\n"), "Cambio no guardado");
        rev = 0; firma = null; todo = null;
        continue;
      }
      if (r.todo) todo = [];
      if (todo) todo.push(...r.filas);
      if (todo && r.mas) {
        await transaccion(["salida"], (almacen) => r.hechos.forEach((id) => almacen("salida").delete(id)));
        rev = r.rev; firma = r.firma;
        continue;
      }
      const marca = { id: "nube", rev: r.rev, firma: r.firma };
      if (await aplicarFilas(todo || r.filas, !!todo, r.hechos, marca)) { guardada = marca; }
      todo = null; // si entro un cambio local mientras tanto, se sube primero y se vuelve a pedir
      ({ rev, firma } = guardada);
      if (!r.mas && !(await leer("salida")).some((x) => x.ops)) break;
    }
    Object.assign(nube, { estado: "bien", ultima: Date.now(), fallos: 0, espera: 0 });
    subirFotos();
    return true;
  } catch (e) {
    console.warn("Nube:", e.message);
    nube.fallos++;
    nube.espera = Date.now() + Math.min(60000, 5000 * 2 ** nube.fallos);
    nube.estado = sesionVencida ? "entrar" : e.estado === 0 ? "sin" : "error";
    return false;
  } finally { pintarNube(); }
}
const describirLote = (l) => l.ops.map((o) => {
  if (o.t === "ventas" && o.n) return "Venta " + numeroFactura(o.p) + " de " + moneda(o.p.total);
  if (o.t === "ordenes" && o.n) return "Orden " + folio(o.p);
  return o.t === "movimientos" || o.t === "dinero" ? "" : (buscar(o.t, o.id)?.nombre || "");
}).filter(Boolean).join(", ");

// Guarda lo que llego. Devuelve false si habia cambios locales sin subir (para no pisarlos)
async function aplicarFilas(filas, todo, hechos, marca) {
  if (filas.length === 0 && hechos.length === 0 && !todo) {
    const antes = await leer("meta", "nube");
    if (antes && antes.rev === marca.rev) return true;
  }
  const registros = filas.map((f) => {
    if (f.b) return { t: f.t, id: f.id, b: true };
    const r = { ...f.d, id: f.id, actualizado: "r" + f.r };
    if (f.t === "ordenes" && enTaller(r) && buscar("ordenes", f.id)?.clave) r.clave = buscar("ordenes", f.id).clave;
    return { t: f.t, id: f.id, r };
  });
  let aplicado = false;
  await transaccion([...TABLAS, "fotos", "meta", "salida"], (almacen) => {
    almacen("salida").getAll().onsuccess = (ev) => {
      for (const id of hechos) almacen("salida").delete(id);
      if (ev.target.result.some((x) => x.ops && !hechos.includes(x.id))) return;
      aplicado = true;
      if (todo) for (const t of TABLAS) almacen(t).clear();
      for (const { t, id, b, r } of registros) {
        if (t === "config") { if (!b) almacen("meta").put({ ...r, id: "config" }); }
        else if (t === "fotos" && !b) almacen("fotos").get(id).onsuccess = (e2) => almacen("fotos").put({ ...r, data: e2.target.result?.data });
        else if (t === "fotos" || TABLAS.includes(t)) { if (b) almacen(t).delete(id); else almacen(t).put(r); }
      }
      almacen("meta").put(marca);
    };
  });
  if (!aplicado) return false;

  let cambio = todo;
  if (todo) await cargarTodo();
  else {
    const porTabla = {};
    for (const x of registros) (porTabla[x.t] ||= new Map()).set(x.id, x);
    for (const [t, m] of Object.entries(porTabla)) {
      if (t === "config") { aplicarConfig(m.get("config")?.r); cambio = true; continue; }
      if (!db[t]) continue;
      const lista = [];
      const igual = (a, b) => canon(publico(t, a)) === canon(publico(t, b));
      const listo = (r) => (t === "articulos" ? normalizar(r) : r);
      for (const viejo of db[t]) {
        const x = m.get(viejo.id);
        if (!x) { lista.push(viejo); continue; }
        m.delete(viejo.id);
        recordarVersion(t, viejo);
        if (x.b) { cambio = true; continue; }
        const r = listo(x.r);
        if (!igual(viejo, r)) cambio = true;
        lista.push(r);
      }
      for (const x of m.values()) if (!x.b) { lista.push(listo(x.r)); cambio = true; }
      db[t] = lista;
      indices.delete(t);
    }
  }
  if (cambio) {
    ultimoCambio = Date.now();
    avisarOtrasPestanas();
    limpiarCuentas();
    if (usuario) { // cambio de rol o de permisos: se actualiza el menu
      const rol = usuario.rol;
      usuario = buscar("equipo", sesion.persona) || usuario;
      if (rol !== usuario.rol || !visibles().includes(vistaActual.id)) navegar();
      else { dibujarMenu(); refrescar(); }
    }
  }
  return true;
}

// Quien ya no trabaja aqui tampoco debe dejar su copia en este equipo
function limpiarCuentas() {
  const cuentas = JSON.parse(localStorage.getItem("vm_cuentas") || "{}");
  if (!db.equipo.length) return;
  for (const [uid, persona] of Object.entries(cuentas)) {
    const p = buscar("equipo", persona);
    if (uid === sesion.uid || (p && p.activo !== false)) continue;
    indexedDB.deleteDatabase("vm_nube_" + uid);
    delete cuentas[uid];
  }
  localStorage.setItem("vm_cuentas", JSON.stringify(cuentas));
}
async function accesoQuitado() {
  const tablas = [...TABLAS, "fotos", "copias", "meta"];
  await transaccion(tablas, (almacen) => tablas.forEach((t) => almacen(t).clear()));
  localStorage.removeItem("vm_sesion"); localStorage.removeItem("vm_carrito");
  sessionStorage.setItem("vm_mensaje", "Tu acceso esta desactivado. Habla con el dueño.");
  location.reload();
}

// ----- Fotos de reparaciones: se guardan aparte porque pesan mas -----
let subiendoFotos = false;
async function subirFotos() {
  if (subiendoFotos) return;
  subiendoFotos = true;
  try {
    for (const x of (await leer("salida")).filter((s) => s.foto)) {
      const f = await leer("fotos", x.foto);
      try {
        if (f?.data) await llamarNube("/storage/v1/object/fotos/" + encodeURIComponent(x.foto), { cuerpo: await (await fetch(f.data)).blob(), tipo: f.data.slice(5, f.data.indexOf(";")), token: await tokenActual(), espera: 60000 });
      } catch (e) {
        const repetida = String(e.codigo) === "409" || e.codigo === "Duplicate" || e.estado === 409;
        if (!repetida && (e.estado === 0 || e.estado >= 500 || e.estado === 401 || (x.intentos || 0) < 5)) {
          if (e.estado) await transaccion(["salida"], (almacen) => almacen("salida").put({ ...x, intentos: (x.intentos || 0) + 1 }));
          break;
        }
      }
      await transaccion(["salida"], (almacen) => almacen("salida").delete(x.id));
    }
  } finally { subiendoFotos = false; pintarNube(); }
}
async function leerFoto(id) {
  const f = await leer("fotos", id);
  if (!f || f.data || !sesion) return f;
  try {
    const b = await (await llamarNube("/storage/v1/object/authenticated/fotos/" + encodeURIComponent(id), { metodo: "GET", token: await tokenActual() })).blob();
    const data = await new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(b); });
    await transaccion(["fotos"], (almacen) => almacen("fotos").put({ ...f, data }));
    return { ...f, data };
  } catch { return null; } // sin internet, o todavia no la sube el otro equipo
}

// ----- Estado que se ve en pantalla -----
async function pintarNube() {
  if (!sesion) return;
  const salida = await leer("salida").catch(() => []);
  nube.pendientes = salida.length;
  const n = nube.pendientes;
  const [texto, color] = nube.estado === "entrar" ? ["Entra otra vez", "rojo"] : nube.estado === "error" ? ["No se pudo subir", "rojo"]
    : nube.estado === "sin" || !navigator.onLine ? ["Sin internet" + (n ? ", " + n + " por subir" : ""), "ambar"] : n ? [n + " por subir", "ambar"] : ["Al dia", "verde"];
  for (const e of document.querySelectorAll(".estado-nube")) { e.hidden = false; e.className = "estado-nube " + color; e.textContent = texto; }
}
async function tocarNube() {
  if (sesionVencida) return pantallaCuenta({ correo: sesion.correo, volver: true });
  const bien = await sincronizar();
  mostrarAviso(bien ? "Todo esta al dia" : nube.estado === "sin" ? "Sin internet. Los cambios se guardan aqui y suben solos." : "No se pudo subir. Se volvera a intentar solo.");
}

function vigilarNube() {
  const toca = () => { if (document.visibilityState === "visible" && navigator.onLine && Date.now() > nube.espera) sincronizar(); };
  setInterval(toca, 10000);
  window.addEventListener("online", () => { nube.espera = 0; toca(); });
  window.addEventListener("offline", () => { nube.estado = "sin"; pintarNube(); });
  window.addEventListener("focus", toca);
  document.addEventListener("visibilitychange", toca);
}

// Cada equipo tiene un nombre interno y una letra para sus facturas
async function registrarEquipo() {
  if (!localStorage.getItem("vm_equipo")) localStorage.setItem("vm_equipo", crypto.randomUUID ? crypto.randomUUID() : nuevoId() + nuevoId() + nuevoId());
  const s = await funcionNube("registrar_equipo", { p_id: localStorage.getItem("vm_equipo") });
  if (typeof s === "string") localStorage.setItem("vm_serie", s);
}

// ----- Pantallas de entrada -----
function mostrarEntrada(...hijos) {
  const pantalla = document.getElementById("entrada");
  pantalla.replaceChildren();
  agregar(pantalla, ...hijos);
  pantalla.hidden = false;
  document.getElementById("app").hidden = true;
}
const logoEntrada = () => h("img", { src: cfg.negocio.logo || LOGO, alt: cfg.negocio.nombre });
const campoClave = (nombre, texto, tipo) => campo(texto, h("input", { type: "password", name: nombre, required: true, minlength: tipo === "new-password" ? 8 : 1, maxlength: 72, autocomplete: tipo }));

// Un formulario que muestra el error debajo en vez de una ventana
function formularioEntrada(titulo, texto, campos, si, alEnviar, ...extra) {
  const error = h("p", { clase: "malo", role: "alert" });
  const listo = h("button", { type: "submit", clase: "rojo grande" }, si);
  const form = h("form", null, logoEntrada(), titulo && h("h2", null, titulo), texto && h("p", { clase: "nota" }, texto), campos, error, listo, extra);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    listo.disabled = true; error.textContent = "";
    try { await alEnviar(Object.fromEntries(new FormData(form))); } catch (e) { error.textContent = e.message; listo.disabled = false; }
  });
  return form;
}
function pantallaCuenta({ correo = "", volver = false } = {}) {
  const mensaje = sessionStorage.getItem("vm_mensaje");
  sessionStorage.removeItem("vm_mensaje");
  const regresar = volver && boton("Volver", "enlace", () => { document.getElementById("entrada").hidden = true; document.getElementById("app").hidden = false; });
  mostrarEntrada(formularioEntrada("", mensaje, [
    campo("Correo", entrada("correo", correo || localStorage.getItem("vm_correo") || "", { type: "email", required: true, autocomplete: "username", readonly: !!correo })), campoClave("clave", "Contraseña", "current-password"),
  ], "Entrar", async (d) => {
    await entrarNube(d.correo.trim(), d.clave);
    localStorage.setItem("vm_correo", d.correo.trim());
    location.reload();
  }, boton("Tengo un codigo de acceso", "enlace", () => pantallaCodigo({ volver })), regresar));
}
function pantallaCodigo({ volver }) {
  mostrarEntrada(formularioEntrada("Usar mi codigo", "Sirve para entrar por primera vez, o para cambiar la contraseña si la olvidaste. La contraseña la pones tu y nadie mas la ve.", [
    campo("Codigo", entrada("codigo", "", { required: true, maxlength: 20, placeholder: "XXXX-XXXX-XXXX", autocapitalize: "characters" })), campo("Tu correo", entrada("correo", "", { type: "email", required: true, autocomplete: "username" })),
    campoClave("clave", "Contraseña nueva (minimo 8)", "new-password"), campoClave("otra", "Repite la contraseña", "new-password"),
  ], "Crear y entrar", async (d) => {
    if (d.clave !== d.otra) throw new Error("Las dos contraseñas no son iguales.");
    await llamarNube("/functions/v1/cuentas", { cuerpo: { codigo: d.codigo, correo: d.correo.trim(), clave: d.clave } });
    await entrarNube(d.correo.trim(), d.clave);
    localStorage.setItem("vm_correo", d.correo.trim());
    location.reload();
  }, boton("Volver", "enlace", () => pantallaCuenta({ volver }))));
}
async function salirNube() {
  await sincronizar();
  const n = (await leer("salida")).length;
  if (n && !(await confirmar("Hay " + plural(n, "cambio", "cambios") + " sin subir. Quedan guardados en este equipo y suben cuando vuelvas a entrar con tu cuenta.", "Salir igual"))) return;
  llamarNube("/auth/v1/logout?scope=local", { token: sesion.acceso }).catch(() => {});
  localStorage.removeItem("vm_sesion"); localStorage.removeItem("vm_carrito"); sessionStorage.removeItem("vm_avisado");
  setTimeout(() => location.reload(), 150);
}

// Primera vez en este equipo: baja todo antes de mostrar la app. Devuelve false si no se pudo.
async function prepararNube() {
  ultimoLote = Math.max(0, ...(await leer("salida")).filter((x) => x.ops).map((x) => parseInt(x.id, 10) || 0));
  if (localStorage.getItem("vm_serie") === null || !(await leer("meta", "nube"))) {
    mostrarEntrada(h("form", null, logoEntrada(), h("h2", null, "Bajando los datos de la tienda"), h("p", { clase: "nota" }, "Solo tarda la primera vez en este equipo.")));
    let motivo = "";
    try { await registrarEquipo(); } catch (e) { motivo = e.message; }
    const bien = !motivo && (await sincronizar());
    if (!sesion || !localStorage.getItem("vm_sesion")) return false; // sin acceso: se esta recargando
    if (!bien) {
      mostrarEntrada(h("form", null, logoEntrada(), h("h2", null, "No se pudieron bajar los datos"), h("p", { clase: "nota" }, motivo || "Revisa el internet e intenta otra vez."),
        boton("Intentar otra vez", "rojo grande", () => location.reload()), boton("Entrar con otra cuenta", "enlace", () => { localStorage.removeItem("vm_sesion"); location.reload(); })));
      return false;
    }
  }
  return true;
}

// ----- Subir a la nube, una sola vez, lo que ya habia en este equipo -----
function abrirLocal() { // la base de antes de la nube, sin crearla si no existe
  return new Promise((resolver, rechazar) => {
    let falta = false;
    const p = indexedDB.open(BD_LOCAL);
    p.onupgradeneeded = () => { falta = true; p.transaction.abort(); };
    p.onerror = (ev) => { ev.preventDefault(); if (falta) resolver(null); else rechazar(p.error); };
    p.onsuccess = () => resolver(p.result);
  });
}
async function leerLocal() {
  const bd = await abrirLocal();
  if (!bd) return null;
  const tablas = [...TABLAS, "fotos", "meta"].filter((t) => bd.objectStoreNames.contains(t)); // esa base pudo quedarse sin las tablas nuevas
  const d = Object.fromEntries(TABLAS.map((t) => [t, []]));
  try {
    await new Promise((ok, mal) => {
      const tx = bd.transaction(tablas);
      for (const t of tablas) tx.objectStore(t).getAll().onsuccess = (ev) => { d[t] = ev.target.result; };
      tx.oncomplete = ok; tx.onerror = () => mal(tx.error);
    });
  } finally { bd.close(); }
  d.config = d.meta.find((m) => m.id === "config");
  d.subido = d.meta.some((m) => m.id === "subido");
  d.hay = d.articulos.length + d.ventas.length + d.ordenes.length > 0;
  return d;
}
async function ofrecerSubida() {
  if (nube.importado || usuario?.rol !== "dueño") return;
  const d = await leerLocal();
  if (!d || !d.hay || d.subido) return;
  if (await confirmar("Este equipo tiene " + plural(d.articulos.length, "articulo", "articulos") + ", " + plural(d.ventas.length, "venta", "ventas") + " y " + plural(d.ordenes.length, "reparacion", "reparaciones") +
    ".\nSubelos solo si este es el equipo principal de la tienda: se hace una sola vez.\nAntes se descarga un respaldo, y los datos de este equipo no se borran.", "Subir a la nube")) await subirLocal(d);
}
async function subirLocal(d) {
  const { articulos, ventas, ordenes } = d;
  descargarArchivo(JSON.stringify({ app: "inventario", version: 3, fecha: ahoraISO(), config: unir(DEFECTOS, d.config), ...Object.fromEntries(TABLAS.map((t) => [t, d[t].map((r) => ({ ...r, ...Object.fromEntries((SECRETOS[t] || []).map((k) => [k, undefined])) }))])), fotos: d.fotos }),
    "respaldo-antes-de-la-nube-" + fechaLocal() + ".json", "application/json");
  const filas = [];
  const propio = simple(usuario.nombre);
  if (d.config) filas.push({ t: "config", id: "config", d: publico("config", unir(DEFECTOS, d.config)) });
  for (const t of [...TABLAS, "fotos"]) for (const r of d[t]) {
    if (t === "equipo" && simple(r.nombre) === propio) continue; // el dueño ya tiene su ficha en la nube
    filas.push({ t, id: r.id, d: { ...publico(t, t === "articulos" ? normalizar(r) : r), ...(t === "ordenes" && r.clave && enTaller(r) ? { conClave: true } : {}) } });
  }
  const barra = h("progress", { max: filas.length, value: 0 });
  const v = ventana({ titulo: "Subiendo a la nube", ancho: "chica", protegida: true, cuerpo: [h("p", { clase: "texto" }, "No cierres la app hasta que termine."), barra] });
  try {
    const equipo = localStorage.getItem("vm_equipo");
    for (let i = 0, inicio = true; i < filas.length || inicio; inicio = false) {
      const parte = [];
      for (let peso = 0; i < filas.length && parte.length < 400 && peso < 1.5e6; i++) { parte.push(filas[i]); peso += JSON.stringify(filas[i]).length; }
      await funcionNube("importar", { p_filas: parte, p_inicio: inicio, p_fin: i >= filas.length, p_equipo: equipo }, 60000);
      barra.value = i;
    }
    // Las fotos se copian a la base nueva y suben despues, sin detener a nadie
    await transaccion(["fotos", "salida", "meta"], (almacen) => {
      for (const f of d.fotos) if (f.data) { almacen("fotos").put(f); almacen("salida").put({ id: "foto-" + f.id, foto: f.id }); }
      almacen("meta").delete("nube");
      const carpeta = d.meta.find((m) => m.id === "carpeta"); // la carpeta de respaldo que ya se habia elegido
      if (carpeta) almacen("meta").put(carpeta);
    });
    await registrarEquipo();
    if (!(await sincronizar())) throw new Error("Los datos subieron, pero falta bajarlos. Se intentara otra vez solo.");
    // Las claves de los telefonos no viajan: se pasan de una base a la otra dentro de este equipo
    const conClave = d.ordenes.filter((o) => o.clave && enTaller(o) && buscar("ordenes", o.id));
    if (conClave.length) { await transaccion(["ordenes"], (almacen) => conClave.forEach((o) => almacen("ordenes").put({ ...buscar("ordenes", o.id), clave: o.clave }))); await cargarTodo(); }
    const bd = await abrirLocal();
    await new Promise((ok, mal) => { const tx = bd.transaction("meta", "readwrite"); tx.objectStore("meta").put({ id: "subido", fecha: ahoraISO() }); tx.oncomplete = ok; tx.onerror = () => mal(tx.error); });
    bd.close();
    v.cerrar();
    const bien = db.articulos.length === articulos.length && db.ventas.length === ventas.length && db.ordenes.length === ordenes.length;
    await avisar("En la nube hay " + plural(db.articulos.length, "articulo", "articulos") + ", " + plural(db.ventas.length, "venta", "ventas") + " y " + plural(db.ordenes.length, "reparacion", "reparaciones") + ". " +
      (bien ? "Coincide con lo que habia en este equipo." : "OJO: en este equipo habia " + articulos.length + ", " + ventas.length + " y " + ordenes.length + ". Revisa antes de seguir."), bien ? "Datos en la nube" : "Revisa los datos");
  } catch (e) {
    v.cerrar();
    await avisar("No se pudo terminar: " + e.message + "\nTus datos siguen completos en este equipo. Puedes intentarlo otra vez en Ajustes, Nube.");
  }
  navegar();
}

// ----- Equipo con cuentas -----
async function editarPersonaNube(p) {
  const f = formulario({
    titulo: p ? "Editar a " + p.nombre : "Agregar al equipo", ancho: "chica",
    campos: [!p && campo("Nombre", entrada("nombre", "", { required: true, maxlength: 40 })), campo("Rol", lista("rol", ROLES, p?.rol || "vendedor")),
      p && marca("activo", "Trabaja aqui actualmente", p.activo !== false), p && h("p", { clase: "nota" }, "Si lo desmarcas, pierde el acceso y la copia que tenga en su equipo se borra cuando se conecte.")],
    extra: p && p.id !== sesion.persona && boton("Eliminar del equipo", "secundario peligro", () => eliminarPersona(p, f)),
    async alGuardar(d) {
      if (!p && db.equipo.some((e) => simple(e.nombre) === simple(d.nombre))) { await avisar("Ya hay alguien con ese nombre."); return false; }
      if (p && p.id === sesion.persona && (d.rol !== "dueño" || !d.activo)) { await avisar("No puedes quitarte a ti mismo el acceso de dueño."); return false; }
      await guardar({ equipo: [{ ...(p ? buscar("equipo", p.id) : { id: nuevoId(), nombre: d.nombre }), rol: d.rol, activo: p ? d.activo : true }] });
      navegar();
    },
  });
}
async function darCodigo(p, tieneCuenta) {
  if (tieneCuenta && !(await confirmar(p.nombre + " ya tiene cuenta. Este codigo le permite poner una contraseña nueva.", "Crear codigo"))) return;
  try {
    if (!(await sincronizar())) throw new Error("Hace falta internet para crear el codigo.");
    const codigo = await funcionNube("crear_codigo", { p_persona: p.id });
    const enlace = location.origin + location.pathname;
    const texto = "Tu codigo para entrar a " + cfg.negocio.nombre + ": " + codigo + ". Abre " + enlace + " y toca \"Tengo un codigo de acceso\". Vence en 7 dias.";
    const v = ventana({ titulo: "Codigo para " + p.nombre, ancho: "chica", cuerpo: [h("p", { clase: "codigo-acceso" }, codigo), h("p", { clase: "texto" }, "Daselo solo a " + p.nombre + ". Sirve una vez y vence en 7 dias. La contraseña la pone esa persona."),
      h("div", { clase: "acciones" }, boton("Copiar mensaje", "", async () => { try { await navigator.clipboard.writeText(texto); mostrarAviso("Copiado"); } catch { mostrarAviso("No se pudo copiar. Escribelo a mano."); } }), boton("Listo", "secundario", () => v.cerrar()))] });
  } catch (e) { avisar(e.message); }
}
