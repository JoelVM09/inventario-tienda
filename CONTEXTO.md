# VM Movil: contexto del proyecto

Lee este archivo antes de ayudar con cualquier cambio.

## Que es

App de **inventario, caja y reparaciones** para UNA tienda de celulares. HTML, CSS y JavaScript puro, sin librerias. Se publica en GitHub Pages y se instala como app (PWA). Los datos se comparten entre equipos con Supabase (proyecto `vm-movil`, en la cuenta del usuario). El usuario administra el sistema; el dueño de la tienda es otra persona de confianza. Moneda: pesos, formato `es-DO`.

## Como trabajar conmigo (preferencias del usuario)

- Responder en **español, sin acentos** (la ñ si se usa). Los textos de la app tambien van sin acentos.
- El usuario esta aprendiendo: explicar de forma sencilla.
- Desde diciembre de 2026 autoriza **cambios grandes**. Su condicion: no dañar la app por cumplir una idea; si algo no cabe, decirlo.
- Avisar de riesgos para los datos y ser honesto sobre lo que no se pudo probar.

## Como esta organizado

Los archivos de `js/` se cargan en orden (1 a 14) como scripts normales, no modulos, para que `index.html` abra tambien con doble clic. Comparten el mismo espacio de nombres: no repetir nombres globales.

- Cada pantalla se registra en `VISTAS.nombre = { titulo, ico, permiso, dibujar(cont, param) }`. `dibujar` devuelve la funcion que la actualiza.
- La direccion decide la pantalla: `#/reparaciones/ID`. `navegar()` cambia de pantalla y `refrescar()` actualiza la actual.
- `h(etiqueta, props, ...hijos)` crea elementos; el texto nunca entra como HTML.
- `ventana`, `formulario`, `confirmar`, `avisar` y `pedir` reemplazan los dialogos del navegador.

## Datos

Base IndexedDB: `vm_movil_bd` sin nube, y `vm_nube_<cuenta>` para cada cuenta que entra en el equipo. `db.articulos`, `db.ventas`, etc. son la copia en memoria.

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
- Comision: el vendedor gana 40% de la ganancia en Tienda. El tecnico gana 50% (`cfg.comision.instalacion`) de la ganancia de cada pieza que instala y de cada reparacion. Lo fiado y las reparaciones cuentan al terminar de pagarse.
- El precio de una pieza es **con instalacion**. En la caja hay que elegir quien la instala; el articulo vendido guarda `tecnico` y `comisionPct`. Con "Sin instalacion" no da comision a nadie.
- La comision del vendedor se marca pagada en la venta (`comisionPagada`); la del tecnico, en el articulo vendido. Usar `itemPagado` y `algunaComisionPagada`.
- Las ventas de piezas hechas antes de diciembre de 2026 conservan la comision del vendedor. Una reparacion abierta con 0% toma el porcentaje actual al entregarse.
- **Consumibles** (estaño, flux, pinzas...) son articulos con `inventario: "consumibles"`: no se venden, no entran en compras, combos ni reparaciones (`seVende(a)`). Su compra se puede anotar como gasto, y solo asi baja la ganancia.
- La caja se abre con un toque usando lo contado en el ultimo cierre, y se cierra con un toque si cuadra.
- Ganancia real = ganancia bruta menos gastos menos comisiones. Las compras de mercancia no son gasto (ya cuentan como costo).
- Recibir una compra actualiza el costo con el promedio ponderado. Un producto creado desde la orden se guarda junto con ella, con cantidad 0.
- La clave del telefono se borra al entregar o cancelar.
- Sin nube, los PIN solo ordenan quien ve que. Con nube, los permisos los revisa el servidor.

## Nube (js/12-nube.js y supabase/)

- `guardar()` anota en la tabla `salida` solo **la diferencia** (`diferencia()`): campos nuevos, sumas de cantidad y elementos agregados a listas (abonos, pagos, historial...). El servidor la une (`private.fusionar`). Nunca subir el registro entero: pisaria lo de otro equipo.
- `unirCambio()` en JS y `private.fusionar` en SQL hacen lo mismo: si cambia una, cambia la otra. Una lista a la que se agregan elementos debe estar en `LISTAS_NUBE`.
- `sincronizar()` sube y baja en una sola llamada: tras cada cambio, cada 10 segundos con la app a la vista y al volver el internet.
- Todos los datos estan en `private.registros` (tabla, id, datos). Las tablas estan cerradas: solo se entra por las funciones de `public`. `private.ver` decide que ve cada rol y `private.permitido` que puede cambiar. **Una tabla o permiso nuevo se agrega en los dos.**
- Quien no ve costos los recibe como `null`; al vender, el servidor pone el costo verdadero.
- No suben: claves de telefonos, PIN (`SECRETOS`). Las fotos van al bucket privado `fotos`.
- Cada equipo numera con su letra (`serie`): B-000012, R-B00003. El principal no lleva letra.
- La cantidad puede quedar negativa si dos equipos venden la ultima unidad sin internet: el panel avisa.
- El registro esta cerrado con un disparador en `auth.users`: tampoco se pueden crear usuarios desde el panel de Supabase, solo con codigo.
- Los cambios de la base van en un archivo nuevo de `supabase/migrations`. La clave `sb_publishable` puede ser publica; la `secret` jamas va en el codigo.

## Compatibilidad

- Dos secciones (`SECCIONES_COMPAT`): accesorios y piezas. `Pieza` es el tipo unico que habia antes: se sigue mostrando en piezas.
- Un grupo de piezas puede llevar `articulos: [ids]`, las piezas del inventario que sirven para esos modelos.
- Pantallas y baterias se sugieren solas por el modelo; un flex u otra pieza, solo si esta enlazada (puede ser cualquier cosa).
- En accesorios, "A15 5G" tambien encuentra "A15". En piezas no: por dentro son distintos.

## Lista sugerida de compatibilidad (js/14-lista-compat.js)

- Fuentes (diciembre de 2026): cristales segun la lista del fabricante Mietubl (mietubl.com/News/389.html), combouniversal.com, sandipsarkar.com, magboss.pl y Belkin; covers segun tiendas que venden uno mismo para varios modelos.
- El numero de cada grupo es cuantas fuentes lo dicen: 2 = dos o mas, 1 = una sola. No poner grupos sin fuente ni piezas.
- Quedaron fuera por contradicciones: covers A35/A55, A05/A05s, A15/A25, iPhone 15/16 y Redmi 9A/10A.
- El id sale del tipo y de los dos primeros modelos (`sug-...`): **no cambiar esos dos en un grupo ya publicado**, o volveria a salir como nuevo.
- Una sugerencia no se borra: se marca `descartado` para que no vuelva a cargarse.

## Notas

- Deshacer y rehacer son propios (`historialNota`): los del navegador comparten historial con el buscador.
- El resaltado del buscador usa `CSS.highlights`: no cambia el texto, asi nunca se guarda en la nota.

## Pendiente

- Consulta en linea para el cliente, WhatsApp automatico y notificaciones a tecnicos.

## Probar y publicar

- `.claude/launch.json` tiene un servidor local de prueba (puerto 5178). Usa datos aparte de los reales.
- GitHub Pages: subir todo, incluida la carpeta `js`. Si agregas un archivo, ponerlo en `index.html` y en `BASICOS` de `sw.js`.
- No probado en telefono real: camara, firma con el dedo, impresora de etiquetas y tickets.
