# VM Movil: contexto del proyecto

Lee este archivo antes de ayudar con cualquier cambio. Resume lo que se decidio y construyo en el chat original.

## Que es

App web de **inventario y caja** para UNA tienda de celulares y accesorios, usada por un solo empleado. Es HTML, CSS y JavaScript puro (sin frameworks ni servidor). Se publica en GitHub Pages y se puede instalar como app (PWA). Moneda: pesos, formato `es-DO` (1,234.50).

## Como trabajar conmigo (preferencias del usuario)

- Responder en **español, sin acentos** (la letra ñ si se puede usar).
- El usuario esta aprendiendo: **explicar el codigo nuevo de forma sencilla** para poder modificarlo solo.
- Cambios pequeños y probados. Entregar solo los archivos modificados y decir cuales subir a GitHub.
- Antes de editar, revisar el codigo actual de los archivos del proyecto; no inventar nombres de funciones ni ids.
- Avisar de riesgos para los datos antes de tocar su estructura.
- Ser honesto sobre lo que no se pudo probar (por ejemplo, el aspecto visual en un telefono real).

## Archivos

| Archivo | Para que sirve |
|---|---|
| `index.html` | Estructura: barra, resumen, inventario, filtros, tarjetas y las ventanas (`<dialog>`): formulario, caja, ganancias, historial |
| `style.css` | Estilos. Colores en variables al inicio (`:root`), con modo oscuro |
| `app.js` | Toda la logica (ver secciones abajo) |
| `sw.js` | Service worker: modo sin conexion, estrategia "red primero" con `cache: "no-cache"` |
| `manifest.json` | Datos de la app instalable |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` | Iconos (azul con "VM") |
| `README.md` | Descripcion para GitHub. Mantenerlo actualizado al agregar funciones |

### Secciones de `app.js`
1 Almacen (IndexedDB) · 2 Reglas · 3 Pantalla (tarjetas, formulario) · 4 Eventos · 5 Caja (carrito y ventas) · 6 Historial (ver y anular ventas) · 7 Ganancias · 8 Respaldo (exportar, importar, restaurar, CSV) · 9 App instalable (PWA) · 10 Inicio

## Datos

Base IndexedDB `inventario_bd`, **version 2**, con dos tablas (clave `id`): `articulos` y `ventas`.

**Articulo:** `id, nombre, categoria, sku, cantidad, minimo, costo, precio, imagen, estado`
- `costo` = precio de compra; `precio` = precio de venta.
- `imagen` es un texto (data URL JPEG reducido a 400 px).
- `estado` se calcula: `agotado` (cantidad 0), `bajo` (cantidad <= minimo), `disponible`.
- Las categorias son una lista fija (`CATEGORIAS` en app.js): Celulares, Fundas y protectores, Cargadores, Cables, Audifonos, Baterias, Pantallas y repuestos, Herramientas, Otros.

**Venta:** `id, fecha (ISO), total, items[{id, nombre, cantidad, precio, costo, precioLista?, rebaja?}], anulada?, fechaAnulacion?, numero?, cliente?, vendedor?, comisionPct?, comisionPagada?`

**Respaldo (.json):** `{ app, version: 2, fecha, articulos, ventas }`. Los respaldos viejos (sin ventas o sin costo) deben seguir importandose.

## Reglas de negocio importantes

- Los datos viven **solo en el navegador del dispositivo**. No hay sincronizacion entre equipos. El respaldo es la proteccion.
- Cada venta guarda el **precio y el costo del momento**; cambiar un articulo despues no altera ventas pasadas.
- **Rebajas:** `precio` es el precio final por unidad; `precioLista` el original y `rebaja` la diferencia en pesos. No cambian el articulo.
- Pendiente (pedido del usuario): pestaña de comisiones y factura hecha; sin impuestos por ahora.
- **Vendedores:** lista de nombres en `localStorage` (`inventario_vendedores`), incluida en el respaldo. Sin contraseñas.
- **Comisiones:** `COMISION_PCT` (40) de la ganancia de cada producto; sin ganancia es 0. Se calculan por mes, no se borran. Ventas sin `comisionPct` no cuentan; las anuladas tampoco.
- **Anular** una venta no la borra: la marca, devuelve las unidades al stock y deja de contar en los totales.
- Ganancia de una venta = suma de (precio - costo) x cantidad. Si la venta es anterior a existir el costo, la ganancia es `null` (no se inventa): cuenta en la venta bruta pero no en la ganancia, y la app avisa.
- "Venta bruta" = lo vendido. "Ganancia neta" = venta bruta menos el costo de la mercancia (no descuenta alquiler, luz ni otros gastos).
- **Importar (combinar)** suma a lo existente; **Restaurar (reemplazar todo)** deja la app igual al respaldo y antes descarga una copia de lo que habia.
- Las operaciones que tocan varias cosas usan **una sola transaccion** (`guardarTodo`, `reemplazarTodo`): todo o nada. Si algo falla, se cancela completo.
- Todo respaldo importado se **valida** antes de aceptarlo (`esArticuloValido`, `esVentaValida`).
- No hay botones de `-` y `+` en las tarjetas (para evitar cambios accidentales); la cantidad se edita en el formulario. El carrito de la caja si los tiene.

## Despliegue

- GitHub Pages, subiendo los archivos sueltos a la raiz del repositorio (con la interfaz web).
- Si la pagina no se actualiza: Ctrl+F5, probar en incognito, o esperar 1 a 3 minutos a que termine la publicacion (pestaña Actions).
- Las rutas son relativas (`./`) para funcionar en una subcarpeta de github.io.
- La app instalada en iPhone suele guardar sus datos aparte de Safari: mover el inventario con respaldo e importar.

## Como se probo

Con scripts de Node usando `jsdom` y `fake-indexeddb` (simulan el navegador y la base de datos): carrito, ventas, anulaciones, ganancias, respaldo, restaurar, service worker y boton de instalar. Se pueden recrear cuando haga falta. La parte visual en un telefono real la revisa el usuario.

## Decisiones tomadas

- Una sola tienda y un solo empleado: **sin login ni roles por ahora**.
- Sin lector de codigo de barras por ahora. El SKU es opcional.
- Interfaz mobile-first, azul, con tarjetas y formulario en ventana emergente.

## Ideas pendientes

- Historial de movimientos de stock (quien cambio que y cuando).
- Login y roles, y varias tiendas (requeriria un servicio externo como Supabase).
- Compartir datos entre dispositivos (tambien requiere servicio externo).
- Lector de codigo de barras con la camara.
- Poder corregir el costo de ventas antiguas.
- Valor de inventario por categoria.

## Al modificar

- Si cambia la estructura de los datos: normalizar en `normalizar()`, validar en el respaldo, subir la version de la base solo si se agregan tablas, y probar con datos viejos.
- Si se agregan archivos que deban funcionar sin conexion, incluirlos en `BASICOS` de `sw.js`.
- Actualizar `README.md` y este archivo cuando cambie algo importante.
## Piezas y fiados

- Pestañas Telefonos / Piezas (`inventario_activo` en localStorage; la pagina se recarga). Bases separadas: `inventario_bd` y `piezas_bd`. Vendedores compartidos.
- Comision: 40% telefonos, 50% piezas. Categorias de piezas editables (`piezas_categorias`).
- Fiado: venta con `fiado`, `abonos[{fecha,monto}]`, `fechaPagado`. La comision cuenta al terminar de pagar.
- Cada pestaña tiene su propio respaldo (campo `inventario`).