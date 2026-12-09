// Service worker: permite que la app abra sin internet.
// Estrategia "red primero": siempre intenta traer la version nueva y solo usa
// la copia guardada cuando no hay conexion. Asi las actualizaciones llegan solas.

const CACHE = "vm-movil-v1";
const BASICOS = ["./", "index.html", "style.css", "app.js", "manifest.json"];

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