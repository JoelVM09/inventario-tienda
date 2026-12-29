// ===== 10. REPORTES: ganancia real, productos mas vendidos, servicios, equipo y Excel =====

// Todos los numeros de un periodo, calculados en un solo lugar para que siempre cuadren entre si
function calcularReporte(periodo) {
  const rango = rangoPeriodo(periodo);
  const ventas = db.ventas.filter((v) => !v.anulada && enRango(v.fecha, rango));
  // una reparacion cuenta el dia que se entrega (o se cancela, si dejo un cobro de diagnostico)
  const ordenes = db.ordenes.filter((o) => !enTaller(o) && o.fechaEntrega && enRango(o.fechaEntrega, rango));
  const gastos = [...db.dinero.filter((d) => d.tipo === "gasto" && !d.anulado), ...perdidasPrueba()].filter((d) => enRango(d.fecha, rango)); // las piezas que salieron malas cuentan como gasto
  const r = {
    ventas, ordenes, gastos,
    ingresoVentas: sumar(ventas, netoVenta), ingresoOrdenes: sumar(ordenes, (o) => o.precio),
    gananciaVentas: sumar(ventas, gananciaDeVenta), gananciaOrdenes: sumar(ordenes, gananciaOrden),
    sinCosto: ventas.filter((v) => gananciaDeVenta(v) === null),
    totalGastos: sumar(gastos, (d) => -d.monto),
    comisiones: r2(sumar(ventas, comisionVenta) + sumar(ordenes, (o) => (o.estado === "entregado" ? comisionOrden(o) : 0))),
  };
  r.ingresos = r2(r.ingresoVentas + r.ingresoOrdenes);
  r.bruta = r2(r.gananciaVentas + r.gananciaOrdenes);
  r.costo = r2(r.ingresos - sumar(r.sinCosto, netoVenta) - r.bruta);
  r.real = r2(r.bruta - r.totalGastos - r.comisiones);

  // Lo mismo, separado: lo que dejan los accesorios, los telefonos y el taller. Una pieza instalada desde la caja es del taller.
  const nueva = () => ({ ingresos: 0, bruta: 0, comisiones: 0, gastos: 0, neta: 0 });
  r.areas = porAreas(nueva);
  const mas = (area, campo, n) => { r.areas[area][campo] = r2(r.areas[area][campo] + n); };
  for (const v of ventas) {
    const conCosto = gananciaDeVenta(v) !== null;
    for (const i of v.items) {
      const area = areaItem(v, i), vendido = r2(i.precio * (i.cantidad - (i.devueltas || 0)));
      mas(area, "ingresos", vendido);
      if (conCosto) mas(area, "bruta", r2(vendido - costoItem(i)));
      mas(area, "comisiones", comisionItem(v, i)?.comision || 0);
    }
  }
  for (const o of ordenes) { mas("reparaciones", "ingresos", o.precio); mas("reparaciones", "bruta", gananciaOrden(o)); if (o.estado === "entregado") mas("reparaciones", "comisiones", comisionOrden(o)); }
  for (const g of gastos) for (const [area, n] of Object.entries(areasDinero(g))) mas(area, "gastos", -n);
  for (const a of Object.values(r.areas)) a.neta = r2(a.bruta - a.comisiones - a.gastos);

  // De donde sale la ganancia final, renglon por renglon (ver verDesglose)
  const d = r.desglose = { ventas: 0, celulares: 0, reparaciones: 0, devoluciones: 0, mercancia: 0, piezas: sumar(ordenes, costoPiezas), sinCosto: 0 };
  d.reparaciones = r.ingresoOrdenes;
  for (const v of ventas) {
    const conCosto = gananciaDeVenta(v) !== null;
    for (const i of v.items) {
      const area = areaItem(v, i), devueltas = i.devueltas || 0;
      d[area] = r2(d[area] + i.precio * i.cantidad);
      d.devoluciones = r2(d.devoluciones + i.precio * devueltas);
      if (!conCosto) d.sinCosto = r2(d.sinCosto + i.precio * (i.cantidad - devueltas)); // no se sabe cuanto costo: no cuenta en la ganancia
      else if (area !== "reparaciones") d.mercancia = r2(d.mercancia + costoItem(i));
      else d.piezas = r2(d.piezas + costoItem(i));
    }
  }

  r.telefonosDeAntes = ventas.some((v) => v.items.some((i) => areaItem(v, i) === "ventas" && esCelular(i)));

  // Agrupa sumando: agrupar(lista, clave, { campo: funcion })
  const agrupar = (lista, clave, campos) => {
    const m = new Map();
    for (const x of lista) {
      const k = clave(x) || "Sin dato";
      const g = m.get(k) || { nombre: k };
      for (const [c, fn] of Object.entries(campos)) g[c] = r2((g[c] || 0) + (fn(x) || 0));
      m.set(k, g);
    }
    return [...m.values()];
  };
  const items = ventas.flatMap((v) => v.items.map((i) => ({ ...i, v })));
  const quedan = (i) => i.cantidad - (i.devueltas || 0);
  const camposItem = { unidades: quedan, monto: (i) => i.precio * quedan(i), ganancia: (i) => (typeof i.costo === "number" ? i.precio * quedan(i) - costoItem(i) : 0) };
  r.productos = agrupar(items, (i) => i.nombre, camposItem).filter((p) => p.unidades > 0).sort((a, b) => b.unidades - a.unidades || b.monto - a.monto);
  r.categorias = agrupar(items, (i) => i.categoria || buscar("articulos", i.id)?.categoria, camposItem).filter((c) => c.unidades > 0).sort((a, b) => b.monto - a.monto);
  // una orden con varias fallas cuenta en cada servicio, y su ganancia se reparte segun el precio de cada una
  const hechos = ordenes.filter((o) => o.estado === "entregado").flatMap((o) => { const t = trabajosOrden(o); return t.map((x) => ({ servicio: x.servicio, precio: x.precio, ganancia: (gananciaOrden(o) * (o.precio ? x.precio / o.precio : 1 / t.length)) })); });
  r.servicios = agrupar(hechos, (x) => x.servicio, { cantidad: () => 1, monto: (x) => x.precio, ganancia: (x) => x.ganancia }).sort((a, b) => b.ganancia - a.ganancia);
  r.vendedores = agrupar(ventas, (v) => v.vendedor || "Sin vendedor", { cantidad: () => 1, monto: netoVenta, ganancia: gananciaDeVenta, comision: (v) => sumar(v.items, (i) => (i.tecnico ? 0 : comisionItem(v, i)?.comision)) }).sort((a, b) => b.monto - a.monto);
  // Trabajo del taller: reparaciones entregadas y piezas instaladas desde la caja
  const trabajos = [...ordenes.filter((o) => o.estado === "entregado").map((o) => ({ tecnico: o.tecnico, cantidad: 1, monto: o.precio, ganancia: gananciaOrden(o), comision: comisionOrden(o) })),
    ...items.filter((i) => i.tecnico && quedan(i) > 0).map((i) => ({ tecnico: i.tecnico, cantidad: quedan(i), monto: camposItem.monto(i), ganancia: camposItem.ganancia(i), comision: comisionItem(i.v, i)?.comision }))];
  r.tecnicos = agrupar(trabajos, (x) => x.tecnico || "Sin asignar", { cantidad: (x) => x.cantidad, monto: (x) => x.monto, ganancia: (x) => x.ganancia, comision: (x) => x.comision }).sort((a, b) => b.monto - a.monto);
  r.clientes = agrupar([...ventas.filter((v) => v.cliente).map((v) => [v.cliente, netoVenta(v)]), ...ordenes.map((o) => [o.cliente, o.precio])], (x) => x[0].trim(), { cantidad: () => 1, monto: (x) => x[1] }).sort((a, b) => b.monto - a.monto);
  r.porGasto = agrupar(gastos, (d) => d.categoria, { monto: (d) => -d.monto }).sort((a, b) => b.monto - a.monto);

  // Ingresos por dia (o por mes, si el periodo es largo)
  const dias = [...ventas.map((v) => [v.fecha, netoVenta(v)]), ...ordenes.map((o) => [o.fechaEntrega, o.precio])];
  const inicio = rango[0] > 0 ? rango[0] : dias.length ? dias.reduce((m, d) => Math.min(m, Date.parse(d[0])), Date.now()) : Date.now();
  const fin = Math.min(rango[1] - 1, Date.now());
  const porMes = fin - inicio > 62 * DIA;
  const clave = (iso) => fechaLocal(iso).slice(0, porMes ? 7 : 10);
  const m = new Map();
  if (rango[0] <= Date.now()) for (let d = new Date(inicio), n = 0; n < 4000 && (d.getTime() <= fin || clave(d) === clave(new Date(fin))); d.setDate(d.getDate() + 1), n++) m.set(clave(d), 0);
  for (const [f, n] of dias) m.set(clave(f), r2((m.get(clave(f)) || 0) + n));
  r.serie = [...m].map(([k, n]) => ({ nombre: porMes ? new Date(k + "-15T12:00:00").toLocaleDateString("es-DO", { month: "short", year: "numeric" }) : formatoDia(k), monto: n }));
  return r;
}

// La ganancia final, paso por paso. Se abre tocando la ganancia del mes en el panel o en el reporte.
const lineasDesglose = (r) => [
  ["Ingresos por ventas", r.desglose.ventas], ...(r.desglose.celulares ? [["Ingresos por telefonos", r.desglose.celulares]] : []), ["Ingresos por reparaciones", r.desglose.reparaciones], ["Costos de mercancia", -r.desglose.mercancia], ["Costos de piezas utilizadas", -r.desglose.piezas],
  ["Gastos operativos", -r.totalGastos], ["Comisiones", -r.comisiones], ["Devoluciones", -r.desglose.devoluciones], ...(r.desglose.sinCosto ? [["Ventas sin precio de compra (no se sabe su ganancia)", -r.desglose.sinCosto]] : []),
];
function verDesglose(periodo) {
  const caja = h("div", { clase: "apilado" });
  const pintar = () => {
    const r = calcularReporte(periodo);
    rellenar(caja, h("div", { clase: "cuentas" }, lineasDesglose(r).map(([n, monto]) => h("p", null, n, h("b", { clase: monto < 0 ? "malo" : "" }, moneda(monto || 0)))),
      h("p", { clase: "fuerte" }, "Ganancia final", h("b", { clase: r.real < 0 ? "malo" : "bueno" }, moneda(r.real)))),
      h("p", { clase: "nota" }, "Las piezas instaladas desde la caja cuentan como reparaciones. Las comisiones cuentan cuando se ganan, aunque todavia no se hayan pagado."),
      r.porGasto.length > 0 && h("details", { clase: "mas-datos" }, h("summary", null, "Ver los gastos"), h("div", { clase: "cuentas" }, r.porGasto.map((g) => h("p", null, g.nombre, h("b", null, moneda(g.monto)))))));
  };
  ventana({ titulo: "De donde sale la ganancia", cuerpo: [selectorPeriodo(periodo, pintar), caja] });
  pintar();
}

// Columnas por dia. Al pasar el mouse o tocar una, arriba se lee su fecha y su monto.
function graficaDias(serie, titulo) {
  const max = Math.max(...serie.map((s) => s.monto), 1);
  const lectura = h("output", { clase: "grafica-lectura" });
  const normal = () => { lectura.textContent = "Total " + moneda(sumar(serie, (s) => s.monto)); };
  normal();
  const leerColumna = (s) => () => { lectura.textContent = s.nombre + ": " + moneda(s.monto); };
  return h("figure", { clase: "grafica" }, h("figcaption", null, h("strong", null, titulo), lectura),
    h("div", { clase: "grafica-zona", onpointerleave: normal }, h("span", { clase: "grafica-max" }, moneda(max === 1 ? 0 : max)),
      h("div", { clase: "columnas-dias" }, serie.map((s) => h("button", { type: "button", "aria-label": s.nombre + ", " + moneda(s.monto), onpointerenter: leerColumna(s), onfocus: leerColumna(s), onclick: leerColumna(s) },
        h("i", { estilo: "height:" + (s.monto > 0 ? Math.max(1.5, (s.monto / max) * 100) : 0) + "%" }))))),
    serie.length > 0 && h("div", { clase: "grafica-eje" }, h("span", null, serie[0].nombre), serie.length > 1 && h("span", null, serie[serie.length - 1].nombre)));
}

// Barras horizontales con el valor escrito al lado
function barras(titulo, filas, valor, texto, vacio = "Sin datos en este periodo.", cuantas = 8) {
  const max = Math.max(...filas.map(valor), 0.01);
  return h("section", { clase: "ficha" }, h("h3", null, titulo), filas.length === 0 && h("p", { clase: "nota" }, vacio),
    filas.slice(0, cuantas).map((f) => h("div", { clase: "barra" }, h("span", null, f.nombre), h("b", null, texto(f)), h("i", { estilo: "width:" + Math.max(0, (valor(f) / max) * 100) + "%" }))),
    filas.length > cuantas && h("small", null, "Y " + (filas.length - cuantas) + " mas en el Excel."));
}

// Ganancia neta de cada area, una al lado de la otra. Las tres menos lo general dan la ganancia real.
function gananciaPorArea(r) {
  const columna = (titulo, a) => h("section", { clase: "ficha" }, h("h3", null, titulo), h("div", { clase: "resultado-grande" }, h("span", null, "Ganancia neta"), h("strong", { clase: a.neta < 0 ? "malo" : "" }, moneda(a.neta))),
    h("div", { clase: "cuentas" }, h("p", null, "Ingresos", h("b", null, moneda(a.ingresos))), h("p", null, "Ganancia bruta", h("b", null, moneda(a.bruta))), h("p", null, "Comisiones", h("b", null, moneda(-a.comisiones))), h("p", null, "Gastos propios", h("b", null, moneda(-a.gastos)))));
  return [h("div", { clase: "columnas" }, columna("Accesorios y ventas", r.areas.ventas), columna("Telefonos", r.areas.celulares), columna("Reparaciones y piezas", r.areas.reparaciones)),
    r.telefonosDeAntes && h("p", { clase: "nota" }, "Los telefonos vendidos antes de separar esta area siguen contados en Accesorios y ventas."),
    r.areas.general.gastos !== 0 && h("p", { clase: "nota" }, "Gastos generales, que no son de una sola parte: " + moneda(r.areas.general.gastos) + ". Ganancia real = " + moneda(r.areas.ventas.neta) + " + " + moneda(r.areas.celulares.neta) + " + " + moneda(r.areas.reparaciones.neta) + " - " + moneda(r.areas.general.gastos) + ".")];
}

const periodoReporte = { tipo: "mes" };
VISTAS.reportes = {
  titulo: "Reportes", ico: "reportes", permiso: "reportes",
  dibujar(cont) {
    const caja = h("div");
    const pintar = () => {
      const r = calcularReporte(periodoReporte);
      const dinero = (f) => moneda(f.monto);
      const conGanancia = (f) => moneda(f.ganancia) + " (" + plural(f.cantidad, "vez", "veces") + ")";
      rellenar(caja,
        h("section", { clase: "resultado" },
          h("div", { clase: "resultado-grande" }, h("span", null, "Ganancia real"), h("strong", { clase: r.real < 0 ? "malo" : "" }, moneda(r.real)), h("small", null, "Lo que queda despues de mercancia, gastos y comisiones"), boton("Ver de donde sale", "secundario", () => verDesglose({ ...periodoReporte }))),
          h("div", { clase: "cuentas" }, h("p", null, "Ventas (" + r.ventas.length + ")", h("b", null, moneda(r.ingresoVentas))), h("p", null, "Reparaciones entregadas (" + r.ordenes.filter((o) => o.estado === "entregado").length + ")", h("b", null, moneda(r.ingresoOrdenes))),
            h("p", null, "Costo de mercancia y piezas", h("b", null, moneda(-r.costo))), h("p", { clase: "fuerte" }, "Ganancia bruta", h("b", null, moneda(r.bruta))),
            h("p", null, "Gastos", h("b", null, moneda(-r.totalGastos))), h("p", null, "Comisiones", h("b", null, moneda(-r.comisiones))), h("p", { clase: "fuerte" }, "Ganancia real", h("b", null, moneda(r.real))))),
        gananciaPorArea(r),
        r.sinCosto.length > 0 && h("p", { clase: "nota-aviso" }, icono("alerta"), plural(r.sinCosto.length, "venta no tiene", "ventas no tienen") + " precio de compra guardado: suman en ingresos, pero no en la ganancia."),
        graficaDias(r.serie, "Ingresos por " + (r.serie.length && !/\d+ /.test(r.serie[0].nombre) ? "mes" : "dia")),
        h("div", { clase: "columnas" },
          barras("Productos mas vendidos", r.productos, (f) => f.unidades, (f) => plural(f.unidades, "unidad", "unidades") + ", " + moneda(f.monto)),
          barras("Servicios mas rentables", r.servicios, (f) => f.ganancia, conGanancia),
          barras("Ventas por categoria", r.categorias, (f) => f.monto, dinero), barras("Ventas por vendedor", r.vendedores, (f) => f.monto, dinero),
          barras("Reparaciones e instalaciones por tecnico", r.tecnicos, (f) => f.monto, (f) => moneda(f.monto) + " (" + f.cantidad + ")"), barras("Mejores clientes", r.clientes, (f) => f.monto, dinero),
          barras("Gastos por categoria", r.porGasto, (f) => f.monto, dinero, "Sin gastos en este periodo.")));
    };
    agregar(cont, selectorPeriodo(periodoReporte, pintar), h("div", { clase: "acciones-vista" }, boton("Descargar Excel", "", () => excelReporte(calcularReporte(periodoReporte)), "nube")), caja);
    pintar();
    return pintar;
  },
};

function excelReporte(r) {
  const tabla = (nombre, titulos, filas) => ({ nombre, filas: [titulos, ...filas] });
  descargarExcel([
    tabla("Resumen", ["Concepto", "Monto"], [["Ventas", r.ingresoVentas], ["Reparaciones", r.ingresoOrdenes], ["Ingresos", r.ingresos], ["Costo de mercancia y piezas", r.costo], ["Ganancia bruta", r.bruta], ["Gastos", r.totalGastos], ["Comisiones", r.comisiones], ["Ganancia real", r.real]]),
    tabla("Detalle de la ganancia", ["Concepto", "Monto"], [...lineasDesglose(r), ["Ganancia final", r.real]]),
    tabla("Ganancia por area", ["Area", "Ingresos", "Ganancia bruta", "Comisiones", "Gastos", "Ganancia neta"], Object.entries(r.areas).map(([id, a]) => [AREAS[id], a.ingresos, a.bruta, a.comisiones, a.gastos, a.neta])),
    tabla("Ingresos por fecha", ["Fecha", "Ingresos"], r.serie.map((s) => [s.nombre, s.monto])),
    tabla("Ventas", ["Fecha", "Factura", "Cliente", "Vendedor", "Pago", "Articulos", "Total", "Ganancia", "Comision", "Debe"], r.ventas.map((v) => [formatoFecha(v.fecha), v.numero ? numeroFactura(v) : "", v.cliente, v.vendedor, nombreMetodo(v.metodo), v.items.map((i) => i.cantidad + " x " + i.nombre).join(", "), netoVenta(v), gananciaDeVenta(v) ?? "Sin costo", comisionVenta(v), saldoVenta(v)])),
    tabla("Reparaciones", ["Entregada", "Orden", "Cliente", "Equipo", "Servicio", "Tecnico", "Estado", "Precio", "Costo de piezas y otros talleres", "Ganancia", "Comision", "Debe"], r.ordenes.map((o) => [formatoFecha(o.fechaEntrega), folio(o), o.cliente, equipoTexto(o), o.servicio, o.tecnico, estadoOrden(o.estado)[1], o.precio, costoPiezas(o), gananciaOrden(o), comisionOrden(o), saldoOrden(o)])),
    tabla("Productos", ["Producto", "Unidades", "Vendido", "Ganancia"], r.productos.map((p) => [p.nombre, p.unidades, p.monto, p.ganancia])),
    tabla("Servicios", ["Servicio", "Cantidad", "Ingresos", "Ganancia"], r.servicios.map((p) => [p.nombre, p.cantidad, p.monto, p.ganancia])),
    tabla("Equipo", ["Nombre", "Trabajo", "Cantidad", "Monto", "Ganancia", "Comision"], [...r.vendedores.map((p) => [p.nombre, "Ventas", p.cantidad, p.monto, p.ganancia, p.comision]), ...r.tecnicos.map((p) => [p.nombre, "Reparaciones e instalaciones", p.cantidad, p.monto, p.ganancia, p.comision])]),
    tabla("Gastos", ["Fecha", "Categoria", "Detalle", "Pago", "Monto"], r.gastos.map((g) => [formatoFecha(g.fecha), g.categoria, g.detalle, nombreMetodo(g.metodo), -g.monto])),
  ], "reporte");
}
