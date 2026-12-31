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

Los archivos de `js/` se cargan en orden (ver `index.html`; `13-app.js` va al final) como scripts normales, no modulos, para que `index.html` abra tambien con doble clic. Comparten el mismo espacio de nombres: no repetir nombres globales.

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
- Tablas: articulos, ventas, clientes, ordenes, dinero, turnos, movimientos, proveedores, compras, combos, compat, notas, equipo, fotos, espera, suspendidas, cotizaciones, donantes, fijos, precios, plantillas, forros, copias, meta. Una tabla nueva pide: subir `BD_VERSION`, agregarla en `TABLAS`, en `REVISAR` y en el servidor (`private.tablas`, `ver` y `permitido`).

**Migracion:** `migrar()` copia una sola vez `inventario_bd` y `piezas_bd` (version anterior). Esas bases NO se borran. Los id repetidos de piezas llevan `p-` delante.

**Respaldo:** `{ app, version: 3, fecha, config, ...tablas }`. Los de version 1 y 2 se siguen aceptando, solo para combinar. No incluye claves de telefonos ni PIN. Todo se revisa con `REVISAR` antes de entrar: si agregas un campo, agrega su revision.

## Reglas de negocio

- Cada venta guarda precio, costo y porcentaje de comision **del momento**.
- Anular y devolver no borran: marcan la venta y anotan la salida de dinero. Usar `netoVenta`, `gananciaDeVenta` y `saldoVenta`, nunca `v.total` directo.
- Una devolucion que vuelve al stock no cuesta; una unidad dañada si cuenta como perdida. En fiados, primero baja la deuda.
- Ventas sin costo guardado: ganancia `null`. No se inventa.
- Reparaciones: `precio` es el total al cliente; ganancia = precio menos piezas y menos lo que cobran otros talleres. Cuentan el dia que se entregan.
- Comision: el vendedor gana 40% de la ganancia en accesorios (`cfg.comision.telefonos`, nombre viejo) y 20% en telefonos (`cfg.comision.celulares`). El tecnico gana 50% (`cfg.comision.instalacion`) de la ganancia de cada pieza que instala y de cada reparacion. Lo fiado y las reparaciones cuentan al terminar de pagarse.
- El precio de una pieza es **con instalacion**. En la caja hay que elegir quien la instala; el articulo vendido guarda `tecnico` y `comisionPct`. Con "Sin instalacion" no da comision a nadie.
- La comision del vendedor se marca pagada en la venta (`comisionPagada`); la del tecnico, en el articulo vendido. Usar `itemPagado` y `algunaComisionPagada`.
- Las ventas de piezas hechas antes de diciembre de 2026 conservan la comision del vendedor. Una reparacion abierta con 0% toma el porcentaje actual al entregarse.
- **Consumibles** (estaño, flux, pinzas...) son articulos con `inventario: "consumibles"`: no se venden, no entran en compras, combos ni reparaciones (`seVende(a)`). Su compra se puede anotar como gasto, y solo asi baja la ganancia.
- **La caja cuenta solo el efectivo de accesorios y lo general** (`parteCaja`); el de telefonos y el de reparaciones van aparte (`fueraDeCaja`) y no entran en apertura ni cierre. En una factura mixta cada parte va a su lado. Un turno se cierra como se abrio: sin `soloVentas` cuenta todo junto, y sin `sinCelulares` todavia cuenta los telefonos.
- La caja se abre con un toque usando lo contado en el ultimo cierre (si ese cierre ya era solo de accesorios), y se cierra con un toque si cuadra.
- **Corregir movimientos** (`editarMovimiento`): monto solo en gasto, entrada y retiro; los demas salen de su documento. La forma de pago cambia tambien en la venta u orden. De una caja cerrada solo se cambia el detalle. Cada cambio queda en `ediciones`.
- **Comisiones redondas:** se paga hacia abajo en multiplos de `cfg.comision.multiplo` (10; 0 = exacto). Lo que sobra queda para el proximo pago y no se guarda como saldo: cada pago lleva `persona`, `ganado` y `pagado`, y `guardadoComision` suma la diferencia. Lo pagado aparte se anota con metodo `interno` y monto 0.
- Pagar una comision pregunta de donde sale el dinero; lo de accesorios se descuenta de la caja abierta.
- El vendedor de una venta hecha solo lo cambia el dueño, y su comision vuelve a quedar por pagar.
- Entregar una reparacion con saldo pendiente: solo el dueño (`esDueno()`). Lo exige la app, no el servidor.
- **Garantia de accesorios:** `cfg.garantias.diasAccesorio` (3), sin contar domingos (`sinDomingos` en lo vendido). Protectores: ninguna. `cfg.garantias.accesorios` quedo para celulares y piezas sin instalar.
- **Codigo (SKU):** se pone solo (`nuevoSku`), con la letra del equipo. No se crean dos articulos con el mismo inventario, nombre, variante y condicion (`articuloIgual`); los repetidos de antes no se tocan solos.
- **Combo general** (forro de cierto precio + protector normal o de privacidad): esta en `combos` con `general` e `items: []`, id fijo `gen-<forro>-<protector>`. Sin precio puesto se cobra la suma. Excluirlo donde se listen combos normales.
- Orden del taller (`pesoOrden`): urgentes, en proceso, recibidos y al fondo los listos.
- Ganancia real = ganancia bruta menos gastos menos comisiones. Las compras de mercancia no son gasto (ya cuentan como costo).
- Recibir una compra actualiza el costo con el promedio ponderado. Un producto creado desde la orden se guarda junto con ella, con cantidad 0.
- **Dinero por area** (`AREAS`): ventas, celulares, reparaciones y general. Es una cuenta, no otra gaveta. `areasDinero(d)` dice de cual es cada movimiento y `saldoFondos()` suma desde el ultimo registro de tipo `fondo`. Una orden de compra es de una sola area; si no alcanza avisa, pero deja seguir. Consumibles y piezas son de reparaciones.
- **Area de telefonos:** cada telefono vendido lleva `area: "celulares"`. Los de antes del 29 de diciembre de 2026 no la llevan y siguen en ventas con su 40%. Usar `areaItem(v, i)` para lo vendido y `areaArticulo(a)` para el inventario. Una devolucion o anulacion guarda `partes`: sale del area de lo que se devolvio.
- **Color y GB** van en cada IMEI (`a.imeis`: `{ imei, color, gb }`) y al vender se copian en `telefonos` del articulo vendido. Un precio distinto es otro articulo.
- **Piezas por probar** (`js/19-por-probar.js`): estan en `donantes` con `prueba: true`, para que un tecnico las pueda probar sin permiso de inventario. Usar `pruebas()`, y excluirlas donde se listen donantes. No son inventario hasta aprobarlas. Comprarlas es un pago `compra`, no gasto; la que sale mala cuenta como gasto calculado (`perdidasPrueba`), que no se guarda en `dinero`. Devuelta al proveedor no cuenta hasta saber que respondio.
- **Cotizar pantallas** (`js/20-cotizar-pantalla.js`): cotizacion de tipo `pantalla` con `opciones`; no tiene total. Los mensajes estan en `cfg.pantallas` y son lo unico de la app **con acentos y dibujos**, porque van al cliente. Al confirmar, la orden lleva 3 dias de garantia, o 0 si es sin garantia.
- **Biblioteca de forros** (`js/21-forros.js`, tabla `forros`): una foto es un forro, aparte del inventario. **Nunca crear un articulo por diseño**: cada foto apunta en `articulo` a un forro general ("Forro de 200"), de donde salen el precio y la existencia. Al vender, el item lleva `forro` y `detalle`: baja el general y `bajarForros` quita la foto; anular, devolver o cambiar la devuelve con `volverForros`. Las vendidas se borran solas a los 30 dias. Las fotos van al bucket **publico** `forros` (`<id>.jpg`), no a la base ni al respaldo.
- **Buscar articulos y forros:** usar `encuentra(texto, ...campos)`, no `coincide`: cada palabra escrita debe empezar una palabra ("j" trae J2 y J5), y "IP 15" vale como "iPhone 15". `hallarForros` separa los del modelo exacto (`fotos`) de los que solo se parecen (`parecidos`), para no vender un forro de 15 Pro como de 15. La caja y el inventario buscan tambien en la biblioteca, porque los forros con modelo no son articulos.
- **Forros por marca y serie:** `MARCAS`, `SERIES`, `marcaDe` y `serieDe` estan en `js/1-util.js` y los usa tambien el catalogo. Una marca o serie nueva se agrega ahi.
- **Contar forros:** una foto puede ser de varios iguales. Usar `unidadesForros(lista)`, nunca `lista.length` (eso son diseños). `forrosPorModelo` junta en un renglon solo los que se registraron con los mismos modelos; no unir los demas: en la tienda hay forros de 16 Pro Max y de 17 Pro Max que son distintos, y unos pocos anotados para los dos. `conteoForros()` compara por precio contra los articulos Cover del inventario.
- **Editar factura** (`js/22-facturas.js`, solo el dueño): conserva numero y fecha. La diferencia se anota HOY en `dinero` con tipo `correccion`, una por area, y en `v.ajustes`; un cierre hecho no cambia. En una fiada solo cambia la deuda, y si habia pagado de mas va un abono negativo. No se edita si ya tiene devoluciones o cambios.
- **Factura en foto o PDF** (`botonesEnviar`): se dibuja en un lienzo con los datos que `hojaRecibo` deja en `hoja.recibo`. Si cambia el recibo impreso, revisar `dibujarRecibo`.
- Los movimientos con metodo `interno` (`traspaso`, `fondo`) no son dinero que entra o sale: no cuentan en la caja ni en reportes.
- `calcularReporte().areas`: la suma de las tres netas siempre es igual a `r.real`.
- Forma de pago: usar `metodos()` y `nombreMetodo()`. Un banco se guarda como `transf:Popular`.
- **Varias fallas:** `o.trabajos`; `o.precio` es la suma. Leer con `trabajosOrden(o)`, que sirve para ordenes viejas. Varios equipos juntos: `o.grupo` y `o.sub` (R-00005-2).
- Un accesorio vendido al entregar es una venta normal con `ordenId`. Un cambio por otro producto es una devolucion mas una venta con `cambioDe` y `credito`. Las dos se arman con `armarVenta()`.
- **Puntos:** no se guarda el saldo, se calcula (`todosLosPuntos()` para una lista, `detallePuntos(id)` para uno). No se usan hasta juntar `cfg.puntos.minimo` (100). El recibo, el WhatsApp, la foto y el PDF los dicen con `puntosRecibo`. Cada venta guarda `puntosCada` y `puntosUsados` del momento.
- **Gastos fijos:** el gasto lleva id `fijo-<id>-<fecha>` para que dos equipos no lo dupliquen. Los de efectivo nunca se registran solos.
- Los diagnosticos que trae la app (`PLANTILLAS_BASE`) tienen id fijo: editar uno guarda otro con el mismo id.
- Al eliminar a una persona, sus ventas y reparaciones conservan el nombre. En la nube se borra tambien su cuenta.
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

## Catalogo publico (catalogo.html)

- Pagina aparte: solo carga `1-util.js` y `catalogo.js`. Nada de lo que use de `1-util.js` puede depender de `db`.
- "Forros por modelo" (enlace `?ver=forros`) arma marca, modelo y diseños con el campo Modelos compatibles. Cada diseño es una foto de la biblioteca (tabla `forros`) o un articulo con modelo escrito. Si hay biblioteca, los forros generales no salen ahi.
- Lo unico que se ve sin cuenta son las funciones `public.catalogo()` y `catalogo_fotos()`, y solo si `cfg.catalogo.activo`. **Nunca agregar ahi costos, cantidades, IMEI, codigos ni datos de personas.** (El codigo de un forro de la biblioteca si va: es para pedirlo.)

## Compatibilidad

- Dos secciones (`SECCIONES_COMPAT`): accesorios y piezas. `Pieza` es el tipo unico que habia antes: se sigue mostrando en piezas.
- Un grupo de piezas puede llevar `articulos: [ids]`, las piezas del inventario que sirven para esos modelos.
- Pantallas, baterias y los flex con tipo claro (audio, encendido, pin, Main, pantalla) se sugieren solos por el modelo; `Flex` y `Otra pieza`, solo si estan enlazados (pueden ser cualquier cosa).
- Los tipos de pieza que agrega la tienda no se guardan aparte: son los que usan sus grupos (`tiposPropios`). Usar `tiposPieza()` y `esTipo()`, no comparar el tipo directo.
- **Sugerir cuando no hay** (`sugeridos`): en la caja, el inventario y al escoger piezas. Solo grupos verificados.
- Las piezas con dos o mas modelos escritos salen solas como grupo (`gruposDePiezas`): se calcula al mostrar, no se guarda.
- En accesorios, "A15 5G" tambien encuentra "A15". En piezas no: por dentro son distintos.

## Lista sugerida de compatibilidad (js/14-lista-compat.js)

- Fuentes (diciembre de 2026): cristales segun la lista del fabricante Mietubl (mietubl.com/News/389.html), combouniversal.com, sandipsarkar.com, magboss.pl y Belkin; covers segun tiendas que venden uno mismo para varios modelos.
- El numero de cada grupo es cuantas fuentes lo dicen: 2 = dos o mas, 1 = una sola. No poner grupos sin fuente ni piezas.
- Quedaron fuera por contradicciones: covers A35/A55, A05/A05s, A15/A25, iPhone 15/16 y Redmi 9A/10A.
- El id sale del tipo y de los dos primeros modelos (`sug-...`): **no cambiar esos dos en un grupo ya publicado**, o volveria a salir como nuevo.
- Una sugerencia no se borra de la base: se marca `descartado`, y si la eliminan o la unen a otra, tambien `borrado` (no se muestra en ningun lado). Asi no vuelve a cargarse.
- Unir grupos repetidos siempre lo decide una persona: que dos grupos compartan un modelo no prueba que todos se sirvan entre si.

## Notas

- Deshacer y rehacer son propios (`historialNota`): los del navegador comparten historial con el buscador.
- El resaltado del buscador usa `CSS.highlights`: no cambia el texto, asi nunca se guarda en la nota.

## Pendiente

- (Hecho el 29 de diciembre de 2026: `0004_forros.sql` y `0005_fotos_forros.sql` ya estan aplicadas en el proyecto real.) Siempre primero la base y despues GitHub.
- (Hecho el 26 de diciembre de 2026: `0003_taller_y_ventas.sql` ya esta aplicado en el proyecto real.)
- Consulta en linea de una reparacion para el cliente, WhatsApp automatico y notificaciones con la app cerrada. Los avisos (abandonados, gastos, espera) solo se ven al abrir el panel.

## Probar y publicar

- `.claude/launch.json` tiene un servidor local de prueba (puerto 5178). Usa datos aparte de los reales.
- GitHub Pages: subir todo, incluida la carpeta `js`. Si agregas un archivo, ponerlo en `index.html` y en `BASICOS` de `sw.js`.
- No probado en telefono real: camara, firma con el dedo, impresora de etiquetas y tickets, y lector de QR.
