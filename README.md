# VM Movil

App de inventario, caja y reparaciones para una tienda de celulares. Funciona en el navegador, se instala como app y sirve sin internet. Con una cuenta de la tienda, varios equipos comparten los mismos datos (Supabase).

## Que puede hacer

- **Panel:** ingresos del dia, reparaciones en curso y avisos que se tocan para ir directo al problema
- **Inventario** de Tienda, Piezas y Consumibles del taller: cambio rapido de cantidad, ubicacion, comentarios, fotos con la camara, variantes, combos, telefonos por IMEI, piezas recuperadas, etiquetas con codigo de barras o QR, conteo por partes (sin cerrar la tienda) e historial de movimientos
- **Caja:** carrito que no se pierde, piezas con instalacion y el tecnico que las pone, rebajas, fiados, forma de pago (con los bancos), devuelta, puntos, garantia por venta, lector de codigo de barras. Se puede suspender una venta y recuperarla despues
- **Caja y gastos:** apertura y cierre de un toque, cuadre, entradas, retiros y gastos; gastos fijos con aviso o registro automatico; dinero de ventas y de reparaciones por separado
- **Ventas:** facturas, devoluciones, cambio de un producto por otro, anulaciones y pagos pendientes
- **Cotizaciones** de ventas y reparaciones: no tocan inventario ni dinero hasta confirmarse
- **Lista de espera:** a quien avisar cuando llegue algo, y alternativas que si hay cuando un articulo esta agotado
- **Reparaciones:** ingreso con IMEI, varias fallas con su precio, varios equipos en una orden, urgentes, fotos, accesorios, pruebas, clave, firma, deposito y anticipo; diagnosticos rapidos, control de calidad, envios a otro taller, pedidos especiales, accesorios al entregar, y avisos de equipos que vuelven o que nadie retira (30, 60 y 90 dias)
- **Donantes:** telefonos y placas para sacar piezas, con lo que ya se le saco a cada uno
- **Garantias** de reparaciones, de ventas y las que da el proveedor, con sus fechas
- **Clientes:** historial, clasificacion, notas, recordatorios, puntos y premio por recomendar
- **Compras:** proveedores, ordenes de compra (tambien de productos que aun no estan en el inventario), recepcion de mercancia y precios de cada proveedor comparados
- **Compatibilidad** en dos secciones: accesorios (covers y protectores) y piezas (pantallas, baterias, flex y otras) que sirven para varios modelos, con una lista sugerida de iPhone, Samsung, Xiaomi, Motorola, Tecno e Infinix para ir probando
- **Notas** con formato, buscador de palabras, deshacer y rehacer, para imprimir o abrir en Word
- **Catalogo para clientes** (`catalogo.html`): pagina publica con lo disponible para cada telefono y pedido por WhatsApp. Viene apagada: se activa en Ajustes y necesita la nube
- **Reportes** con ganancia real, separada entre ventas y reparaciones, y Excel; y **comisiones** de vendedores y tecnicos
- **WhatsApp:** abre el mensaje ya escrito (equipo listo, recordatorio, cobro, recibo)
- **Nube:** mismos datos en varios equipos, con cuenta y permisos para dueño, vendedor y tecnico
- **Respaldos** automaticos y manuales

## Como usarlo

Abre `index.html` en el navegador, o usa la version publicada en GitHub Pages.

## Importante: donde se guardan los datos

Cada equipo guarda su copia y la sincroniza con la nube. Sin internet se sigue trabajando, y los cambios suben al volver la conexion (el estado se ve arriba: "Al dia" o "por subir"). Las claves de los telefonos en reparacion **no** suben: se quedan en el equipo donde se anotaron.

Los respaldos siguen haciendo falta, porque el plan gratis de Supabase no los hace. En Ajustes, Respaldos:

- **Descargar respaldo:** guarda todo en un archivo.
- **Elegir carpeta** (Chrome o Edge en computadora): guarda un archivo por dia. Si eliges la carpeta de Google Drive, se sube sola a la nube.
- **Copias internas:** para deshacer un error. No protegen si se pierde el aparato.

No subas los respaldos a un repositorio publico: tienen los datos de tus clientes.

## Cuentas

Nadie puede registrarse solo. Cada persona entra la primera vez con un codigo de un solo uso (vence en 7 dias) y pone su propia contraseña.

- **Dueño:** quien administra Supabase abre el SQL Editor del proyecto y ejecuta `select private.codigo_dueno('Nombre del dueño');`. El mismo comando da un codigo nuevo si el dueño olvida la contraseña.
- **Empleados:** el dueño los agrega en Ajustes, Equipo y permisos, y toca Codigo.
- **Si alguien se va:** el dueño toca Editar y desmarca "Trabaja aqui actualmente", o "Eliminar del equipo" para borrar tambien su cuenta. Lo que hizo se conserva con su nombre.

## Archivos

| Archivo | Funcion |
|---|---|
| `index.html` | Estructura de la pagina; cada pantalla se dibuja desde `js/` |
| `style.css` | Apariencia. Los colores estan al inicio |
| `js/1-util.js` | Herramientas: ventanas, formularios, fechas, Excel, codigo de barras, firma |
| `js/2-datos.js` | Base de datos, configuracion y reglas de negocio |
| `js/3-inventario.js` a `js/11-ajustes.js` | Una pantalla o grupo de pantallas por archivo |
| `js/12-nube.js` | Cuentas y sincronizacion |
| `js/13-app.js` | Panel, menu y arranque |
| `js/14-lista-compat.js` | Lista sugerida de compatibilidad |
| `js/15-taller.js` | Control de calidad, diagnosticos, otros talleres, donantes y garantias |
| `js/16-clientes-extra.js` | Puntos, ventas suspendidas, cotizaciones, alternativas y lista de espera |
| `js/17-dinero-extra.js` | Dinero por area, gastos fijos y precios de proveedores |
| `catalogo.html`, `js/catalogo.js` | Catalogo publico |
| `supabase/` | Tablas, permisos y funcion de cuentas que corren en la nube |
| `sw.js`, `manifest.json` | App instalable y uso sin internet |
| `logo.jpeg`, `icon-*.png`, `apple-touch-icon.png` | Logo e iconos |

Para publicar hay que subir **todos** los archivos, incluida la carpeta `js`. Si hay un archivo nuevo en `supabase/migrations`, se aplica en Supabase **antes** de publicar.
