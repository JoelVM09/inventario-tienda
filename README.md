# VM Movil

App de inventario, caja y reparaciones para una tienda de celulares. Funciona en el navegador, se instala como app y sirve sin internet. No necesita servidor.

## Que puede hacer

- **Panel:** ingresos del dia, reparaciones en curso y avisos que se tocan para ir directo al problema
- **Inventario** de Tienda y Piezas: ubicacion, comentarios, fotos con la camara, variantes, combos, telefonos por IMEI, piezas recuperadas, etiquetas con codigo de barras, conteo fisico e historial de movimientos
- **Caja:** carrito que no se pierde, rebajas, fiados, forma de pago, devuelta, lector de codigo de barras
- **Caja y gastos:** apertura, cierre, cuadre, entradas, retiros y gastos
- **Ventas:** facturas, devoluciones, garantias, anulaciones y pagos pendientes
- **Reparaciones:** ingreso con IMEI, falla, fotos, accesorios, pruebas, clave, firma y anticipo; estados, piezas del inventario, historial, entrega y garantia
- **Clientes:** historial, clasificacion, notas y recordatorios
- **Compras:** proveedores, ordenes de compra y recepcion de mercancia
- **Compatibilidad:** que covers, protectores y piezas comparten varios modelos
- **Notas** con formato, para imprimir o abrir en Word
- **Reportes** con ganancia real y Excel, y **comisiones** de vendedores y tecnicos
- **WhatsApp:** abre el mensaje ya escrito (equipo listo, recordatorio, cobro, recibo)
- **Equipo con PIN** y permisos para dueño, vendedor y tecnico
- **Respaldos** automaticos y manuales

## Como usarlo

Abre `index.html` en el navegador, o usa la version publicada en GitHub Pages.

## Importante: donde se guardan los datos

Los datos viven **dentro del navegador de cada aparato**. No se comparten entre equipos, y se pierden si se borran los datos del navegador. En Ajustes, Respaldos:

- **Descargar respaldo:** guarda todo en un archivo.
- **Elegir carpeta** (Chrome o Edge en computadora): guarda un archivo por dia. Si eliges la carpeta de Google Drive, se sube sola a la nube.
- **Copias internas:** para deshacer un error. No protegen si se pierde el aparato.

No subas los respaldos a un repositorio publico: tienen los datos de tus clientes.

## Archivos

| Archivo | Funcion |
|---|---|
| `index.html` | Estructura de la pagina; cada pantalla se dibuja desde `js/` |
| `style.css` | Apariencia. Los colores estan al inicio |
| `js/1-util.js` | Herramientas: ventanas, formularios, fechas, Excel, codigo de barras, firma |
| `js/2-datos.js` | Base de datos, configuracion y reglas de negocio |
| `js/3-inventario.js` a `js/11-ajustes.js` | Una pantalla o grupo de pantallas por archivo |
| `js/12-app.js` | Panel, menu y arranque |
| `sw.js`, `manifest.json` | App instalable y uso sin internet |
| `logo.jpeg`, `icon-*.png`, `apple-touch-icon.png` | Logo e iconos |

Para publicar hay que subir **todos** los archivos, incluida la carpeta `js`.
