# Inventario para tienda de celulares

Programa de inventario sencillo que funciona directo en el navegador. No necesita servidor, instalacion ni internet para usarse.

## Que puede hacer

- Guardar, editar y eliminar articulos (nombre, categoria, SKU opcional, cantidad, precio e imagen)
- Estados automaticos: **Disponible**, **Stock bajo** (segun el minimo de cada articulo) y **Agotado** (cantidad 0)
- Caja: arma un carrito, finaliza la compra y el stock se resta solo; muestra lo vendido hoy y este mes
- Historial de ventas, con opcion de anular una venta (las unidades vuelven al inventario)
- Botones + y - para ajustar la cantidad rapido
- Buscador, filtros por estado y categoria, y orden por nombre, cantidad o precio
- Alerta cuando hay articulos con stock bajo o agotados
- Valor total del inventario
- Exportar la lista a CSV para abrirla en Excel
- Respaldo: exportar todo a un archivo e importarlo despues

## Como usarlo

1. Descarga o clona este repositorio.
2. Abre `index.html` en tu navegador (doble clic).

O usa la version publicada en GitHub Pages, si el repositorio la tiene activada.

## Importante: donde se guardan los datos

Los datos se guardan **dentro del navegador** (IndexedDB), en el dispositivo donde lo usas. Esto significa que:

- Cada persona que abra el programa tiene su propio inventario, vacio al inicio.
- Si se borran los datos del navegador, el inventario se pierde.
- Los datos de un navegador o equipo no aparecen en otro.

Por eso conviene usar **Exportar respaldo** con frecuencia y guardar el archivo en otro lugar. Para pasar el inventario a otro equipo, exporta el respaldo en el primero e importalo en el segundo.

No subas tus archivos de respaldo a un repositorio publico: contienen tu inventario y tus precios.

## Personalizar

- **Categorias:** edita la lista `CATEGORIAS` al inicio de `app.js`.
- **Colores:** edita las variables al inicio de `style.css`.

## Estructura

| Archivo      | Funcion                                      |
|--------------|----------------------------------------------|
| `index.html` |# Inventario para tienda de celulares

Programa de inventario sencillo que funciona directo en el navegador. No necesita servidor, instalacion ni internet para usarse.

## Que puede hacer

- Guardar, editar y eliminar articulos (nombre, categoria, SKU opcional, cantidad, precio e imagen)
- Estados automaticos: **Disponible**, **Stock bajo** (segun el minimo de cada articulo) y **Agotado** (cantidad 0)
- Caja: arma un carrito, finaliza la compra y el stock se resta solo; muestra lo vendido hoy y este mes
- Historial de ventas, con opcion de anular una venta (las unidades vuelven al inventario)
- Botones + y - para ajustar la cantidad rapido
- Buscador, filtros por estado y categoria, y orden por nombre, cantidad o precio
- Alerta cuando hay articulos con stock bajo o agotados
- Valor total del inventario
- Exportar la lista a CSV para abrirla en Excel
- Respaldo: exportar todo a un archivo e importarlo despues
- Instalable como app (PWA) y funciona sin conexion

## Como usarlo

1. Descarga o clona este repositorio.
2. Abre `index.html` en tu navegador (doble clic).

O usa la version publicada en GitHub Pages, si el repositorio la tiene activada.

## Importante: donde se guardan los datos

Los datos se guardan **dentro del navegador** (IndexedDB), en el dispositivo donde lo usas. Esto significa que:

- Cada persona que abra el programa tiene su propio inventario, vacio al inicio.
- Si se borran los datos del navegador, el inventario se pierde.
- Los datos de un navegador o equipo no aparecen en otro.

Por eso conviene usar **Exportar respaldo** con frecuencia y guardar el archivo en otro lugar. Para pasar el inventario a otro equipo, exporta el respaldo en el primero e importalo en el segundo.

No subas tus archivos de respaldo a un repositorio publico: contienen tu inventario y tus precios.

## Personalizar

- **Categorias:** edita la lista `CATEGORIAS` al inicio de `app.js`.
- **Colores:** edita las variables al inicio de `style.css`.

## Estructura

| Archivo      | Funcion                                      |
|--------------|----------------------------------------------|
| `index.html` | Estructura de la pagina                      |
| `style.css`  | Apariencia                                   |
| `app.js`     | Logica: almacenamiento, reglas, caja, historial y respaldo |
| `manifest.json` | Datos de la app instalable (nombre, colores, iconos) |
| `sw.js`      | Service worker: permite abrir la app sin internet |
| `icon-*.png`, `apple-touch-icon.png` | Iconos de la app | Estructura de la pagina                      |
| `style.css`  | Apariencia                                   |
| `app.js`     | Logica: almacenamiento, reglas, pantalla y respaldo |