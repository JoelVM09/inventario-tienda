# VM Movil: contexto del proyecto

Lee este archivo antes de ayudar con cualquier cambio.

## Que es

App de **inventario, caja y reparaciones** para UNA tienda de celulares. HTML, CSS y JavaScript puro, sin librerias ni servidor. Se publica en GitHub Pages y se instala como app (PWA). Moneda: pesos, formato `es-DO`.

## Como trabajar conmigo (preferencias del usuario)

- Responder en **español, sin acentos** (la ñ si se usa). Los textos de la app tambien van sin acentos.
- El usuario esta aprendiendo: explicar de forma sencilla.
- Desde diciembre de 2026 autoriza **cambios grandes**. Su condicion: no dañar la app por cumplir una idea; si algo no cabe, decirlo.
- Avisar de riesgos para los datos y ser honesto sobre lo que no se pudo probar.

## Como esta organizado

Los archivos de `js/` se cargan en orden (1 a 12) como scripts normales, no modulos, para que `index.html` abra tambien con doble clic. Comparten el mismo espacio de nombres: no repetir nombres globales.

- Cada pantalla se registra en `VISTAS.nombre = { titulo, ico, permiso, dibujar(cont, param) }`. `dibujar` devuelve la funcion que la actualiza.
- La direccion decide la pantalla: `#/reparaciones/ID`. `navegar()` cambia de pantalla y `refrescar()` actualiza la actual.
- `h(etiqueta, props, ...hijos)` crea elementos; el texto nunca entra como HTML.
- `ventana`, `formulario`, `confirmar`, `avisar` y `pedir` reemplazan los dialogos del navegador.

## Datos

Base IndexedDB `vm_movil_bd`, version 1. `db.articulos`, `db.ventas`, etc. son la copia en memoria.

- **Guardar siempre con `guardar({ tabla: [copia] }, { tabla: [ids a borrar] })`**: una sola transaccion, todo o nada. Pasar copias (`{ ...a, precio: 5 }`), nunca cambiar el original.
- **Cambios de stock siempre con `moverStock()`**: valida existencias y crea el movimiento.
- **Todo dinero se anota con `anotarDinero()`** en la tabla `dinero`: de ahi sale el cuadre de caja.
- La configuracion es `cfg` (valores por defecto en `DEFECTOS`) y se guarda con `guardarConfig()`.
- Tablas: articulos, ventas, clientes, ordenes, dinero, turnos, movimientos, proveedores, compras, combos, compat, notas, equipo, fotos, copias, meta.

**Migracion:** `migrar()` copia una sola vez `inventario_bd` y `piezas_bd` (version anterior). Esas bases NO se borran. Los id repetidos de piezas llevan `p-` delante.

**Respaldo:** `{ app, version: 3, fecha, config, ...tablas }`. Los de version 1 y 2 se siguen aceptando, solo para combinar. No incluye claves de telefonos ni PIN. Todo se revisa con `REVISAR` antes de entrar: si agregas un campo, agrega su revision.

## Reglas de negocio

- Cada venta guarda precio, costo y porcentaje de comision **del momento**.
- Anular y devolver no borran: marcan la venta y anotan la salida de dinero. Usar `netoVenta`, `gananciaDeVenta` y `saldoVenta`, nunca `v.total` directo.
- Una devolucion que vuelve al stock no cuesta; una unidad dañada si cuenta como perdida. En fiados, primero baja la deuda.
- Ventas sin costo guardado: ganancia `null`. No se inventa.
- Reparaciones: `precio` es el total al cliente; ganancia = precio menos costo de piezas. Cuentan el dia que se entregan.
- Comision: tienda 40%, piezas 50%, tecnicos 0% hasta que el usuario lo defina. Lo fiado y las reparaciones cuentan al terminar de pagarse.
- Ganancia real = ganancia bruta menos gastos menos comisiones. Las compras de mercancia no son gasto (ya cuentan como costo).
- Recibir una compra actualiza el costo con el promedio ponderado.
- La clave del telefono se borra al entregar o cancelar.
- Los PIN ordenan quien ve que; no son seguridad fuerte, porque los datos estan en el aparato.

## Pendiente (necesita servicio en internet)

Recomendado: **Supabase** (cuenta del usuario). Google Drive sirve para respaldos, no para que varios equipos trabajen a la vez.

- Compartir datos entre equipos y sincronizar al volver el internet. Cada registro ya guarda `actualizado`. OJO: el stock no se puede sincronizar con "gana el ultimo"; hay que sumar movimientos.
- Permisos reales por usuario, consulta en linea para el cliente, WhatsApp automatico y notificaciones.

## Probar y publicar

- `.claude/launch.json` tiene un servidor local de prueba (puerto 5178). Usa datos aparte de los reales.
- GitHub Pages: subir todo, incluida la carpeta `js`. Si agregas un archivo, ponerlo en `index.html` y en `BASICOS` de `sw.js`.
- No probado en telefono real: camara, firma con el dedo, impresora de etiquetas y tickets.
