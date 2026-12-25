// ===== 8. COMPRAS: proveedores y ordenes de compra =====

let caraCompras = "ordenes";
const totalCompra = (c) => sumar(c.items, (i) => i.costo * i.cantidad);
const numeroCompra = (c) => "C-" + (c.serie || "") + String(c.numero).padStart(4, "0");
const ESTADOS_COMPRA = { pendiente: ["Pendiente", "ambar"], recibida: ["Recibida", "verde"], cancelada: ["Cancelada", "gris"] };

VISTAS.compras = {
  titulo: "Compras", ico: "compras", permiso: "compras",
  dibujar(cont) {
    const caja = h("div", { clase: "rejilla" });
    const acciones = h("div", { clase: "acciones-vista" });
    const pintar = () => {
      if (caraCompras === "ordenes") {
        acciones.replaceChildren(boton("+ Nueva orden", "", () => editarCompra()), boton("Pedir lo que falta", "secundario", pedirFaltantes));
        listaPorPartes(caja, [...db.compras].sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha)), (c) => {
          const p = buscar("proveedores", c.proveedorId);
          return h("article", { clase: "ficha" },
            h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, p?.nombre || c.proveedor), h("small", null, numeroCompra(c) + ", " + formatoDia(c.fecha))), pastilla(...ESTADOS_COMPRA[c.estado])),
            h("ul", null, c.items.map((i) => h("li", null, i.cantidad + " x " + i.nombre + " a " + moneda(i.costo)))),
            h("p", null, h("strong", null, "Total " + moneda(totalCompra(c))), " ", c.pagada ? pastilla("Pagada", "verde") : c.estado !== "cancelada" && pastilla("Sin pagar", "rojo") || ""),
            h("div", { clase: "acciones" },
              c.estado === "pendiente" && boton("Recibir mercancia", "", () => recibirCompra(c)),
              c.estado !== "cancelada" && !c.pagada && boton("Pagar", "secundario", () => pagarCompra(c)),
              c.estado === "pendiente" && p?.telefono && boton("Enviar pedido", "secundario", () => abrirWhatsApp(p.telefono, "Hola, le escribimos de " + cfg.negocio.nombre + ". Queremos pedir:\n" + c.items.map((i) => "- " + i.cantidad + " x " + i.nombre).join("\n"))),
              c.estado === "pendiente" && boton("Editar", "secundario", () => editarCompra(c)),
              c.estado === "pendiente" && !c.pagada && boton("Cancelar", "secundario peligro", async () => {
                if (await confirmar("Cancelar la orden " + numeroCompra(c) + "?", "Cancelar orden", true)) { await guardar({ compras: [{ ...c, estado: "cancelada" }] }); refrescar(); }
              })));
        }, "Todavia no hay ordenes de compra.");
      } else {
        acciones.replaceChildren(boton("+ Nuevo proveedor", "", () => editarProveedor()));
        listaPorPartes(caja, [...db.proveedores].sort(porNombre), (p) => {
          const suyas = db.compras.filter((c) => c.proveedorId === p.id && c.estado !== "cancelada");
          return h("article", { clase: "ficha" }, h("div", { clase: "ficha-cabeza" }, h("div", null, h("strong", null, p.nombre), h("small", null, [p.contacto, p.telefono].filter(Boolean).join(", ") || "Sin contacto"))),
            p.notas && h("p", { clase: "comentario" }, p.notas), h("small", null, plural(suyas.length, "orden", "ordenes") + ", " + moneda(sumar(suyas, totalCompra)) + ". Se le debe " + moneda(sumar(suyas.filter((c) => !c.pagada && c.estado === "recibida"), totalCompra))),
            h("div", { clase: "acciones" }, p.telefono && boton("WhatsApp", "verde", () => abrirWhatsApp(p.telefono, "Hola, le escribimos de " + cfg.negocio.nombre + ". "), "whatsapp"), boton("Editar", "secundario", () => editarProveedor(p))));
        }, "Todavia no hay proveedores.");
      }
    };
    agregar(cont, pestanas([["ordenes", "Ordenes de compra"], ["proveedores", "Proveedores"]], caraCompras, (v) => { caraCompras = v; pintar(); }), acciones, caja);
    pintar();
    return pintar;
  },
};

function editarProveedor(p) {
  const f = formulario({
    titulo: p ? "Editar proveedor" : "Nuevo proveedor",
    campos: [campo("Nombre", entrada("nombre", p?.nombre, { required: true })), dos(campo("Telefono", entrada("telefono", p?.telefono, { type: "tel", maxlength: 30 })), campo("Persona de contacto", entrada("contacto", p?.contacto))),
      campo("Notas", area("notas", p?.notas, { placeholder: "Que vende, dias de entrega, condiciones" }))],
    extra: p && boton("Eliminar", "secundario peligro", async () => {
      if (await confirmar('Eliminar a "' + p.nombre + '"?\nSus ordenes de compra se conservan.', "Eliminar", true)) { await guardar({}, { proveedores: [p.id] }); refrescar(); f.cerrar(); }
    }),
    async alGuardar(d) { await guardar({ proveedores: [{ ...(p || { id: nuevoId() }), ...d }] }); refrescar(); },
  });
}

async function editarCompra(c, itemsIniciales) {
  if (db.proveedores.length === 0) { await avisar("Primero agrega un proveedor."); caraCompras = "proveedores"; navegar(); return editarProveedor(); }
  const items = (c?.items || itemsIniciales || []).map((i) => ({ ...i }));
  const nuevos = new Map(); // productos creados aqui: se guardan junto con la orden, todo o nada
  const caja = h("div", { clase: "lista" });
  const poner = (a, cantidad, costo) => { items.push({ id: a.id, nombre: nombreCompleto(a), cantidad, costo }); pintar(); caja.dispatchEvent(new Event("input", { bubbles: true })); };
  const pintar = () => caja.replaceChildren(...items.map((i, n) => h("div", { clase: "renglon" }, (nuevos.get(i.id) || buscar("articulos", i.id))?.imagen && foto(nuevos.get(i.id) || buscar("articulos", i.id), "mini"), h("span", null, i.nombre, nuevos.has(i.id) && h("small", null, "Producto nuevo")),
    h("input", { type: "number", min: 1, step: 1, value: i.cantidad, "aria-label": "Cantidad de " + i.nombre, onchange: (ev) => { i.cantidad = Math.max(1, Math.round(numero(ev.target.value))); pintar(); } }),
    h("input", { type: "number", min: 0, step: "0.01", value: i.costo, "aria-label": "Costo de " + i.nombre, onchange: (ev) => { i.costo = r2(Math.max(0, numero(ev.target.value))); pintar(); } }),
    boton("Quitar", "secundario", () => { items.splice(n, 1); pintar(); }))), h("p", { clase: "nota" }, "Cantidad y costo de cada unidad. Total: " + moneda(totalCompra({ items }))));
  pintar();
  formulario({
    titulo: c ? "Editar " + numeroCompra(c) : "Nueva orden de compra", ancho: "media",
    campos: [campo("Proveedor", lista("proveedorId", [...db.proveedores].sort(porNombre).map((p) => [p.id, p.nombre]), c?.proveedorId)), caja,
      boton("+ Agregar articulo", "secundario", async () => {
        const a = await elegirArticulo({ titulo: "Que vas a comprar", filtro: (x) => !items.some((i) => i.id === x.id), detalle: (x) => "Quedan " + x.cantidad + ", ultimo costo " + moneda(x.costo) });
        if (a) poner(a, Math.max(1, a.minimo * 2 - a.cantidad), a.costo);
      }),
      puede("editar") ? boton("+ Producto nuevo", "secundario", () => productoNuevo((a, cantidad) => {
        const ya = items.find((i) => i.id === a.id);
        if (ya) { ya.cantidad += cantidad; return pintar(); }
        if (!buscar("articulos", a.id)) nuevos.set(a.id, a);
        poner(a, cantidad, a.costo);
      }, [...nuevos.values()].filter((a) => items.some((i) => i.id === a.id)))) : h("p", { clase: "nota" }, "Si el articulo es nuevo, pide al dueño que lo cree en Inventario."), campo("Nota", entrada("nota", c?.nota))],
    async alGuardar(d) {
      if (items.length === 0) { await avisar("Agrega al menos un articulo."); return false; }
      const crear = items.filter((i) => nuevos.has(i.id)).map((i) => ({ ...nuevos.get(i.id), costo: i.costo }));
      await guardar({ ...(crear.length && { articulos: crear }), compras: [{ ...(c || { id: nuevoId(), numero: siguiente("compras", "numero"), ...conSerie(), fecha: ahoraISO(), estado: "pendiente" }), ...d, proveedor: buscar("proveedores", d.proveedorId)?.nombre || "", items }] });
      refrescar();
    },
  });
}

// Un producto que todavia no esta en el inventario. Entra con cantidad 0: las unidades se suman al recibir la orden.
function productoNuevo(alListo, recienCreados) {
  const categoria = lista("categoria", []);
  const donde = lista("inventario", [["telefonos", INVENTARIOS.telefonos], ["piezas", INVENTARIOS.piezas]], invActivo === "piezas" ? "piezas" : "telefonos");
  const textoPrecio = h("span");
  const cambiar = () => {
    categoria.replaceChildren(h("option", { value: "" }, "Selecciona"), ...cfg.categorias[donde.value].map((x) => h("option", { value: x }, x)));
    textoPrecio.textContent = nombrePrecio(donde.value);
  };
  donde.addEventListener("change", cambiar);
  categoria.required = true;
  cambiar();
  let imagen = "";
  const vista = h("div", { clase: "vista" });
  const pintarFoto = () => {
    vista.replaceChildren(...(imagen ? [h("img", { src: imagen, alt: "Foto del producto" }), boton("Quitar imagen", "secundario", () => { imagen = ""; pintarFoto(); })] : []));
    vista.dispatchEvent(new Event("input", { bubbles: true })); // para que avise si se cierra sin guardar
  };
  formulario({
    titulo: "Producto nuevo", guardar: "Agregar a la orden",
    campos: [
      campo("Nombre", entrada("nombre", "", { required: true, maxlength: 80 })),
      dos(campo("Donde va", donde), campo("Categoria", categoria)),
      dos(campo("Cantidad a pedir", entradaEntero("cantidad", 1, { required: true, min: 1 })), campo("Costo de cada uno", entradaDinero("costo", "", { required: true }))),
      dos(campo(textoPrecio, entradaDinero("precio", ""), "Puedes ponerlo despues."), campo("Stock minimo", entradaEntero("minimo", 0))),
      campo("Variante", entrada("variante", "", { maxlength: 60, placeholder: "Negro, 128 GB" })),
      h("div", { clase: "campo" }, h("span", null, "Foto (opcional)"), botonesFoto(async (archivo) => { imagen = await reducirImagen(archivo); pintarFoto(); }), vista),
      marca("porImei", "Vender por IMEI (telefonos)", false),
      h("p", { clase: "nota" }, "Se crea en el inventario con cantidad 0 al guardar la orden. Las unidades entran cuando la recibas."),
    ],
    async alGuardar(d) {
      const cantidad = Math.max(1, Math.round(numero(d.cantidad)));
      const nuevo = normalizar({ id: nuevoId(), nombre: d.nombre, inventario: d.inventario, categoria: d.categoria, variante: d.variante, imagen, cantidad: 0, minimo: Math.max(0, Math.round(numero(d.minimo))),
        costo: r2(numero(d.costo)), precio: r2(numero(d.precio)), porImei: d.porImei });
      const igual = [...db.articulos, ...recienCreados].find((a) => a.inventario === nuevo.inventario && simple(nombreCompleto(a)) === simple(nombreCompleto(nuevo)));
      if (igual) {
        if (!(await confirmar('Ya existe "' + nombreCompleto(igual) + '" en ' + INVENTARIOS[igual.inventario] + ". Se pide ese, sin crear otro." + (imagen ? "\nLa foto que elegiste no se usa: cambiala en Inventario, Editar." : ""), "Usar el que existe"))) return false;
        return alListo(igual, cantidad);
      }
      alListo(nuevo, cantidad);
    },
  });
}

async function pedirFaltantes() {
  const faltan = db.articulos.filter((a) => seVende(a) && a.estado !== "disponible" && !db.compras.some((c) => c.estado === "pendiente" && c.items.some((i) => i.id === a.id))).sort(porNombre);
  if (faltan.length === 0) return avisar("No hay articulos agotados o con stock bajo que no esten ya pedidos.");
  editarCompra(null, faltan.map((a) => ({ id: a.id, nombre: nombreCompleto(a), cantidad: Math.max(1, a.minimo * 2 - a.cantidad), costo: a.costo })));
}

function recibirCompra(c) {
  formulario({
    titulo: "Recibir " + numeroCompra(c), guardar: "Sumar al inventario", ancho: "media",
    campos: [h("p", { clase: "nota" }, "Confirma lo que llego de verdad. El precio de compra se actualiza con el promedio entre lo que tenias y lo que llego."),
      c.items.map((i, n) => {
        const a = buscar("articulos", i.id);
        return h("fieldset", null, h("legend", null, i.nombre + (a ? "" : " (ya no existe)")), a && dos(campo("Llegaron", entradaEntero("n" + n, i.cantidad, { required: true })), campo("Costo por unidad", entradaDinero("c" + n, i.costo, { required: true }))),
          a?.porImei && campo("IMEI recibidos", area("i" + n, "", { rows: 3, maxlength: 20000, placeholder: "Un IMEI por linea" })));
      })],
    async alGuardar(d) {
      const cambios = [], items = [];
      for (const [n, i] of c.items.entries()) {
        const a = buscar("articulos", i.id);
        const cantidad = Math.round(numero(d["n" + n])), costo = r2(numero(d["c" + n]));
        if (!a || cantidad <= 0) continue;
        const poner = a.porImei ? separarComas(d["i" + n]) : [];
        if (a.porImei && poner.length !== cantidad) { await avisar(i.nombre + ": escribe " + plural(cantidad, "IMEI", "IMEI") + ", hay " + poner.length + "."); return false; }
        const repetido = poner.find((x) => db.articulos.some((y) => y.imeis.some((z) => z.imei === x)));
        if (repetido) { await avisar("El IMEI " + repetido + " ya esta en el inventario."); return false; }
        const promedio = a.cantidad > 0 && a.costo > 0 ? r2((a.cantidad * a.costo + cantidad * costo) / (a.cantidad + cantidad)) : costo;
        cambios.push({ id: a.id, cantidad, poner, costo: promedio });
        items.push({ ...i, cantidad, costo });
      }
      if (cambios.length === 0) { await avisar("No hay nada que recibir."); return false; }
      const m = moverStock(cambios, "Compra " + numeroCompra(c));
      // si llego menos de lo pedido, la orden queda con lo que llego: es lo que se debe pagar
      const nueva = { ...buscar("compras", c.id), items, estado: "recibida", fechaRecibida: ahoraISO() };
      await guardar({ articulos: m.articulos, movimientos: m.movimientos, compras: [nueva] });
      refrescar();
      mostrarAviso("Mercancia sumada al inventario");
      if (!nueva.pagada && (await confirmar("Registrar ahora el pago de " + moneda(totalCompra(nueva)) + "?", "Pagar"))) pagarCompra(nueva);
    },
  });
}

async function pagarCompra(c) {
  const como = await preguntar("Pagar " + moneda(totalCompra(c)), h("p", { clase: "texto" }, "De donde sale el dinero?"), [["Efectivo de la caja", "", "efectivo"], ["Transferencia", "", "transferencia"], ["Tarjeta", "", "tarjeta"], ["Cancelar", "secundario", null]]);
  if (!como) return;
  await guardar({ compras: [{ ...buscar("compras", c.id), pagada: ahoraISO() }], dinero: [anotarDinero("compra", -totalCompra(c), como, "Compra " + numeroCompra(c) + " a " + (c.proveedor || "proveedor"), { ref: c.id })] });
  refrescar();
  mostrarAviso("Pago registrado");
}
