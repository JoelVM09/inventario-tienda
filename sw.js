// Service worker: permite que la app abra sin internet.
// Estrategia "red primero": siempre intenta traer la version nueva y solo usa
// la copia guardada cuando no hay conexion. Asi las actualizaciones llegan solas.

const CACHE = "vm-movil-v10";
const BASICOS = ["./", "index.html", "catalogo.html", "style.css", "manifest.json", "logo.jpeg", "icon-192.png",
  ...["1-util", "2-datos", "3-inventario", "4-caja", "5-ventas", "6-reparaciones", "7-clientes", "8-compras", "9-compat-notas", "10-reportes", "11-ajustes", "12-nube", "13-app", "14-lista-compat", "15-taller", "16-clientes-extra", "17-dinero-extra", "18-correcciones", "19-por-probar", "20-cotizar-pantalla", "21-forros", "22-facturas", "catalogo"].map((n) => "js/" + n + ".js")];

// Al instalarse, guarda los archivos basicos
self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          // new URL(url, self.location) vuelve absoluta la ruta, sin importar donde este publicada la app
          BASICOS.map((url) => new Request(new URL(url, self.location).href, { cache: "reload" }))
        )
      )
      .then(() => self.skipWaiting())
  );
});

// Al activarse, borra copias de versiones anteriores y toma el control de la pagina
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (evento) => {
  const peticion = evento.request;
  if (peticion.method !== "GET") return;
  if (new URL(peticion.url).origin !== self.location.origin) return;

  evento.respondWith(
    // "no-cache" obliga a preguntarle al servidor si hay version nueva
    // (si no, el navegador podria darnos una copia vieja de hasta 10 minutos)
    fetch(peticion, { cache: "no-cache" })
      .then((respuesta) => {
        if (respuesta.ok) {
          const copia = respuesta.clone();
          caches.open(CACHE).then((cache) => cache.put(peticion, copia));
        }
        return respuesta;
      })
      .catch(async () => {
        // Sin conexion: se usa la copia guardada
        const guardada = await caches.match(peticion, { ignoreSearch: true });
        if (guardada) return guardada;
        if (peticion.mode === "navigate") return caches.match("index.html");
        return Response.error();
      })
  );
});