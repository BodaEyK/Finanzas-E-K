/* ============================================================
   Un negocio en Excel: Resumen listo para leer y hojas de detalle
   (ventas, detalle, fiados, productos, compras, caja, préstamos y
   ajustes) con filtros, totales con fórmula y listas para imprimir.

   Con `mes` ('AAAA-MM') lo que pasó (ventas, compras, caja, ajustes)
   es de ese mes; lo que se debe, el stock y la caja son siempre a hoy.
   ============================================================ */

import { estado, nombreDe } from './estado.js';
import {
  datosNegocio, resumenNegocio, stockPorProducto, saldosClientes, cuentaCliente, movimientosCaja,
  cajaNegocio, prestamosNegocio, aportesCasa, diferenciaConteo,
} from './negocio.js';
import { nombreMes, hoyISO, soles } from './formato.js';
import { crearXlsxPro, descargar } from './excel.js';

const TERRACOTA = 'B85C44';
const MEDIO = { yape: 'Yape/Plin', efectivo: 'Efectivo' };
const PAGO_COMPRA = { efectivo: 'Efectivo', yape: 'Yape/Plin', casa: 'Plata de la casa', prestamo: 'Préstamo' };
const TIPO_STOCK = { perdida: 'Se perdió', consumo: 'Lo consumimos', conteo: 'Conté' };

const enMes = (fecha, mes) => !mes || fecha.slice(0, 7) === mes;
const ordenar = filas => [...filas].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || ''));
const fechaTexto = iso => iso.split('-').reverse().join('/');
const mayuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/* ---------- Piezas de estilo ---------- */
const sec = { letra: 'seccion', fondo: 'seccion' };
const cab = (alin) => ({ letra: 'blanca', fondo: 'terracota', ...(alin ? { alin } : {}) });
const tot = (fmt, extra = {}) => ({ letra: 'negrita', borde: 'total', ...(fmt ? { fmt } : {}), ...extra });

/**
 * Hoja de detalle: encabezado fijo con filtros, filas alternadas y una
 * fila de total con SUBTOTAL (se recalcula al filtrar).
 * columnas: [{ titulo, ancho, fmt, total: 'suma' | 'nada', estilo: (fila) => {letra} }]
 */
function hojaTabla({ nombre, columnas, filas, etiquetaTotal, pie, horizontal = false }) {
  const n = filas.length;
  const ultima = String.fromCharCode(64 + columnas.length);
  const derecha = c => ['soles', 'signo', 'entero', 'pct', 'fecha'].includes(c.fmt);
  const filasXls = [{ alto: 22, celdas: columnas.map(c => ({ v: c.titulo, e: cab() })) }];
  filas.forEach((f, r) => {
    const banda = r % 2 ? { fondo: 'banda' } : {};
    filasXls.push({
      celdas: columnas.map((c, i) => ({
        v: f[i],
        e: { fmt: c.fmt, ...(derecha(c) ? { alin: 'der' } : {}), ...banda, ...(c.estilo?.(f, f[i]) || {}) },
      })),
    });
  });
  const desde = 2, hasta = n + 1;
  filasXls.push({
    alto: 20,
    celdas: columnas.map((c, i) => {
      const col = String.fromCharCode(65 + i);
      if (i === 0) return { v: etiquetaTotal(n), e: tot() };
      if (c.total === 'suma') {
        const v = filas.reduce((s, f) => s + (Number(f[i]) || 0), 0);
        return { v, ...(n ? { f: `SUBTOTAL(9,${col}${desde}:${col}${hasta})` } : {}), e: tot(c.fmt, { alin: 'der' }) };
      }
      return { v: '', e: tot() };
    }),
  });
  return {
    // Cada columna mide al menos su título más el botón del filtro
    nombre, anchos: columnas.map(c => Math.max(c.ancho, Math.ceil(c.titulo.length * 1.15) + 4)), filas: filasXls,
    congelar: 1, filtro: `A1:${ultima}${n + 1}`, repetir: 1, pie, horizontal,
  };
}

/* ---------- El archivo ---------- */
export function exportarNegocio(negocioId, mes = null) {
  const d = datosNegocio(estado, negocioId);
  const negocio = d.negocio;
  if (!negocio) return;
  const hoy = hoyISO();
  const nombres = {};
  for (const c of d.clientes) nombres[c.id] = c.nombre;
  for (const p of d.productos) nombres[p.id] = p.nombre;
  const cliente = id => nombres[id] || (id ? 'Cliente' : 'Sin nombre');
  const stock = stockPorProducto(d);
  const costoDe = id => stock.get(id)?.costo || 0;
  const pie = `${negocio.nombre} · ${mes ? nombreMes(mes) : 'Todo el historial'}`;

  const ventas = ordenar(d.ventas.filter(v => enMes(v.fecha, mes)));
  const hojas = [
    hojaResumen(d, negocio, mes, hoy, stock, nombres, pie),
    hojaVentas(ventas, cliente, pie),
    hojaDetalle(ventas, cliente, costoDe, pie),
  ];
  if (negocio.permite_fiado || d.ajustes.length) hojas.push(hojaFiados(d, pie), hojaHistorial(d, mes, pie));
  hojas.push(hojaProductos(d, stock, pie));
  hojas.push(hojaCompras(d, mes, nombres, pie));
  hojas.push(hojaCaja(d, mes, nombres, pie));
  if (d.prestamos.length) hojas.push(hojaPrestamos(d, pie));
  if ((d.inventario || []).length) hojas.push(hojaAjustes(d, mes, nombres, pie));
  hojas[0].color = TERRACOTA;

  const limpio = negocio.nombre.replace(/[\\/:*?"<>|]/g, ' ').trim();
  descargar(crearXlsxPro(hojas), `${limpio} - ${mes ? mayuscula(nombreMes(mes)) : 'historial ' + hoy}.xlsx`);
}

/** Qué hojas lleva el archivo (para mostrarlo antes de descargar). */
export function hojasDelNegocio(negocioId) {
  const d = datosNegocio(estado, negocioId);
  const h = [
    ['Resumen', 'Ganancia, caja, fondos y ventas por producto'],
    ['Ventas', 'Una fila por venta, con totales'],
    ['Detalle', 'Cada producto vendido, con precio y costo'],
  ];
  if (d.negocio?.permite_fiado || d.ajustes.length) h.push(['Fiados', 'Quién debe y quién tiene a favor'], ['Historial', 'Fiados y abonos de cada cliente, con su saldo']);
  h.push(['Productos', 'Precio, costo, margen y stock'], ['Compras', 'Qué se compró y con qué se pagó'], ['Caja', 'Movimientos de efectivo y Yape, y cierres']);
  if (d.prestamos.length) h.push(['Préstamos', 'Cuánto se prestó y cuánto falta']);
  if ((d.inventario || []).length) h.push(['Ajustes', 'Pérdidas, consumo y conteos']);
  return h;
}

/* ---------- 1. Resumen ---------- */
function hojaResumen(d, negocio, mes, hoy, stock, nombres, pie) {
  const r = resumenNegocio(d, { mes });
  const caja = cajaNegocio(d, nombres);
  const casa = aportesCasa(d);
  const prest = prestamosNegocio(d);
  const prestado = d.prestamos.reduce((s, p) => s + p.monto_cent, 0);
  const debes = prest.reduce((s, p) => s + p.debe, 0);

  // Por producto: lo vendido en el período y su ganancia (precio − costo promedio)
  const porProducto = new Map();
  for (const v of d.ventas) if (enMes(v.fecha, mes)) for (const it of v.items) {
    const f = porProducto.get(it.producto_id) || { unidades: 0, ventas: 0, ganancia: 0 };
    f.unidades += it.cantidad;
    f.ventas += it.cantidad * it.precio_cent;
    f.ganancia += it.cantidad * (it.precio_cent - (stock.get(it.producto_id)?.costo || 0));
    porProducto.set(it.producto_id, f);
  }
  const productos = [...stock.values()]
    .filter(f => f.producto && (!f.producto.archivado || porProducto.has(f.producto.id)))
    .map(f => ({ ...f, ...(porProducto.get(f.producto.id) || { unidades: 0, ventas: 0, ganancia: 0 }) }))
    .sort((a, b) => b.ventas - a.ventas || a.producto.nombre.localeCompare(b.producto.nombre, 'es'));

  const bruta = productos.reduce((s, f) => s + f.ganancia, 0);
  // Ventas − costo − perdido = ganancia (la misma cuenta que la app)
  const costo = -(r.vendido - r.ganancia - r.perdido);

  const desde = ordenar(d.ventas)[0]?.fecha || hoy;
  const periodo = mes
    ? `Del 01/${mes.slice(5)}/${mes.slice(0, 4)} al ${fechaTexto(finDeMes(mes))}`
    : `Desde el ${fechaTexto(desde)} hasta hoy`;
  const ahora = new Date();
  const generado = `${fechaTexto(hoy)} ${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;

  const sinCaja = !caja.empieza;
  const lab = { letra: 'normal' };
  const din = (v, extra = {}) => ({ v, e: { fmt: 'soles', alin: 'der', ...extra } });
  const kpi = (etq, valor, eEtq = lab) => [{ v: etq, e: eEtq, span: 2 }, valor];
  const vacio = { v: '' };
  const cajaValor = (v, extra) => sinCaja ? { v: 'Sin contar', e: { letra: 'gris', alin: 'der' } } : din(v, extra);

  const filas = [
    { alto: 30, celdas: [{ v: `${negocio.nombre} · ${mes ? 'Reporte de ' + nombreMes(mes).toLowerCase() : 'Reporte completo'}`, e: { letra: 'titulo' }, span: 7 }] },
    { alto: 18, celdas: [{ v: `${periodo} · Generado el ${generado} con Finanzas E&K`, e: { letra: 'sub' }, span: 7 }] },
    { alto: 8, celdas: [] },
    { alto: 20, celdas: [{ v: mes ? 'RESULTADOS DEL MES' : 'RESULTADOS', e: sec, span: 3 }, vacio, { v: 'CAJA Y FONDOS (HOY)', e: sec, span: 3 }] },
    { celdas: [...kpi('Ventas', din(r.vendido)), vacio, ...kpi('Efectivo', cajaValor(caja.efectivo))] },
    { celdas: [...kpi('Costo de lo vendido', din(costo, { letra: 'rojo' })), vacio, ...kpi('Yape', cajaValor(caja.yape))] },
    { celdas: [...kpi('Perdido y consumo', din(-r.perdido, { letra: 'rojo' })), vacio, ...kpi('Total en caja', cajaValor(caja.total, { letra: 'negrita' }), { letra: 'negrita' })] },
    {
      alto: 20, celdas: [{ v: 'Ganancia', e: { letra: 'negrita', borde: 'total' }, span: 2 },
        { v: r.ganancia, f: 'C5+C6+C7', e: { fmt: 'soles', alin: 'der', letra: 'verdeN', borde: 'total' } }, vacio,
        ...kpi('Puso la casa', din(casa.total))],
    },
    { celdas: [...kpi('Margen', { v: r.vendido ? r.ganancia / r.vendido : '', f: 'IF(C5=0,"",C8/C5)', e: { fmt: 'pct', alin: 'der' } }), vacio, ...kpi('Prestado (mercadería)', din(prestado))] },
    {
      celdas: [...(negocio.permite_fiado ? kpi('Fiado por cobrar', din(r.porCobrar, { letra: 'ambar' })) : kpi('Cobrado', din(r.cobrado))),
        vacio, ...kpi('Debes en préstamos', din(debes, debes ? { letra: 'rojo' } : {}))],
    },
    { alto: 10, celdas: [] },
    { alto: 20, celdas: [{ v: mes ? 'VENTAS POR PRODUCTO' : 'VENTAS POR PRODUCTO (TODO)', e: sec, span: 7 }] },
    {
      alto: 22, celdas: [{ v: 'Producto', e: cab() }, { v: 'Vendidas', e: cab('der') }, { v: 'Ventas', e: cab('der') },
        { v: 'Ganancia', e: cab('der') }, { v: 'Margen', e: cab('der') }, { v: 'Stock', e: cab('der') }, { v: 'Estado', e: cab('centro') }],
    },
  ];
  const primera = filas.length + 1;
  productos.forEach((f, i) => {
    const fila = primera + i;
    const banda = i % 2 ? { fondo: 'banda' } : {};
    const min = f.producto.stock_minimo ?? 3;
    const estadoStock = f.stock <= 0 ? ['Agotado', 'rojoN', 'rojo'] : f.stock <= 1 ? ['Reponer', 'rojoN', 'rojo']
      : f.stock <= min ? ['Pocos', 'ambarN', 'ambar'] : ['OK', 'verdeN', 'verde'];
    filas.push({
      celdas: [
        { v: f.producto.nombre, e: { ...banda } },
        { v: f.unidades, e: { fmt: 'entero', alin: 'der', ...banda } },
        { v: f.ventas, e: { fmt: 'soles', alin: 'der', ...banda } },
        { v: Math.round(f.ganancia), e: { fmt: 'soles', alin: 'der', ...banda } },
        { v: f.ventas ? f.ganancia / f.ventas : '', f: `IF(C${fila}=0,"",D${fila}/C${fila})`, e: { fmt: 'pct', alin: 'der', ...banda } },
        { v: f.stock, e: { fmt: 'entero', alin: 'der', ...banda, ...(f.stock <= 1 ? { letra: 'rojoN' } : {}) } },
        negocio.usa_stock === 0 ? { v: '', e: banda } : { v: estadoStock[0], e: { alin: 'centro', letra: estadoStock[1], fondo: estadoStock[2] } },
      ],
    });
  });
  const ult = primera + Math.max(productos.length, 1) - 1;
  const suma = (col, v, fmt) => ({ v, ...(productos.length ? { f: `SUM(${col}${primera}:${col}${ult})` } : {}), e: tot(fmt, { alin: 'der' }) });
  const vendidas = productos.reduce((s, f) => s + f.unidades, 0);
  const totFila = ult + 1;
  filas.push({
    alto: 20, celdas: [
      { v: 'Total', e: tot() },
      suma('B', vendidas, 'entero'),
      suma('C', r.vendido, 'soles'),
      suma('D', Math.round(bruta), 'soles'),
      { v: r.vendido ? bruta / r.vendido : '', f: `IF(C${totFila}=0,"",D${totFila}/C${totFila})`, e: tot('pct', { alin: 'der' }) },
      suma('F', productos.reduce((s, f) => s + Math.max(0, f.stock), 0), 'entero'),
      { v: '', e: tot() },
    ],
  });
  if (r.perdido) filas.push({ celdas: [{ v: `La ganancia del resumen ya descuenta ${plural(r.unidadesPerdidas, 'unidad perdida o consumida', 'unidades perdidas o consumidas')} (al costo).`, e: { letra: 'sub' }, span: 7 }] });

  return {
    nombre: 'Resumen', anchos: [27, 11, 14, 13, 21, 9, 14], filas,
    barras: productos.length ? [`E${primera}:E${ult}`] : [], pie,
  };
}

const finDeMes = mes => {
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/* ---------- 2. Ventas ---------- */
function pagoDe(v) {
  const p = [];
  if (v.saldo_cent > 0) p.push('Saldo a favor');
  if (v.pagado_cent > 0) p.push(MEDIO[v.medio] || 'Pagado');
  if (v.fiado_cent > 0) p.push('Fiado');
  return p.join(' + ') || '—';
}
function hojaVentas(ventas, cliente, pie) {
  return hojaTabla({
    nombre: 'Ventas', pie,
    columnas: [
      { titulo: 'Fecha', ancho: 12, fmt: 'fecha' },
      { titulo: 'Cliente', ancho: 18 },
      { titulo: 'Productos', ancho: 38 },
      { titulo: 'Pagó con', ancho: 18, estilo: f => f[3].includes('Fiado') ? { letra: 'ambar' } : null },
      { titulo: 'Total', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'Fiado', ancho: 11, fmt: 'soles', total: 'suma', estilo: f => f[5] ? { letra: 'ambar' } : null },
      { titulo: 'Registró', ancho: 12 },
      { titulo: 'Notas', ancho: 24 },
    ],
    filas: ventas.map(v => [
      v.fecha, cliente(v.cliente_id), v.items.map(it => `${it.nombre} ×${it.cantidad}`).join(', '), pagoDe(v),
      v.total_cent, v.fiado_cent || '', nombreDe(v.creado_por), v.notas || '',
    ]),
    etiquetaTotal: n => `Total · ${plural(n, 'venta', 'ventas')}`,
  });
}

/* ---------- 3. Detalle ---------- */
function hojaDetalle(ventas, cliente, costoDe, pie) {
  const filas = [];
  for (const v of ventas) for (const it of v.items) {
    const costo = Math.round(it.cantidad * costoDe(it.producto_id));
    const sub = it.cantidad * it.precio_cent;
    filas.push([v.fecha, cliente(v.cliente_id), it.nombre, it.cantidad, it.precio_cent, sub, costo, sub - costo]);
  }
  return hojaTabla({
    nombre: 'Detalle', pie,
    columnas: [
      { titulo: 'Fecha', ancho: 12, fmt: 'fecha' },
      { titulo: 'Cliente', ancho: 18 },
      { titulo: 'Producto', ancho: 24 },
      { titulo: 'Cantidad', ancho: 10, fmt: 'entero', total: 'suma' },
      { titulo: 'Precio', ancho: 11, fmt: 'soles' },
      { titulo: 'Subtotal', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'Costo', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'Ganancia', ancho: 12, fmt: 'signo', total: 'suma', estilo: f => f[7] > 0 ? { letra: 'verde' } : null },
    ],
    filas,
    etiquetaTotal: n => `Total · ${plural(n, 'línea', 'líneas')}`,
  });
}

/* ---------- 4. Fiados ---------- */
function hojaFiados(d, pie) {
  const ultima = new Map();
  for (const v of d.ventas) if (v.cliente_id && (ultima.get(v.cliente_id) || '') < v.fecha) ultima.set(v.cliente_id, v.fecha);
  const filas = [...saldosClientes(d).values()]
    .filter(f => f.cliente && (f.consumido || f.pagado))
    .sort((a, b) => b.saldo - a.saldo || a.cliente.nombre.localeCompare(b.cliente.nombre, 'es'))
    .map(f => [f.cliente.nombre, f.consumido, f.pagado, f.saldo > 0 ? f.saldo : '', f.saldo < 0 ? -f.saldo : '', ultima.get(f.cliente.id) || '']);
  return hojaTabla({
    nombre: 'Fiados', pie,
    columnas: [
      { titulo: 'Cliente', ancho: 22 },
      { titulo: 'Compró', ancho: 13, fmt: 'soles', total: 'suma' },
      { titulo: 'Pagó', ancho: 13, fmt: 'soles', total: 'suma' },
      { titulo: 'Debe', ancho: 12, fmt: 'soles', total: 'suma', estilo: f => f[3] ? { letra: 'ambarN' } : null },
      { titulo: 'A favor', ancho: 12, fmt: 'soles', total: 'suma', estilo: f => f[4] ? { letra: 'verde' } : null },
      { titulo: 'Última compra', ancho: 15, fmt: 'fecha' },
    ],
    filas,
    etiquetaTotal: n => `Total · ${plural(n, 'cliente', 'clientes')}`,
  });
}

/* ---------- Historial: lo que movió la cuenta de cada cliente ---------- */
function hojaHistorial(d, mes, pie) {
  const filas = [...d.clientes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).flatMap(c =>
    cuentaCliente(d, c.id).filter(x => x.efecto && enMes(x.fila.fecha, mes)).map(x => {
      const m = soles(x.tipo === 'venta' ? x.fila.total_cent : x.fila.monto_cent);
      const que = x.tipo === 'venta'
        ? `${x.fila.items.map(it => `${it.nombre} ×${it.cantidad}`).join(', ')} · ${m}${x.fila.pagado_cent ? ` (pagó ${soles(x.fila.pagado_cent)})` : ''}`
        : `${{ abono: 'Abono', le_debo: 'Le debo', le_devolvi: 'Le devolví' }[x.tipo]} · ${m}`;
      return [c.nombre, x.fila.fecha, que, x.saldo];
    }));
  return hojaTabla({
    nombre: 'Historial', pie,
    columnas: [
      { titulo: 'Cliente', ancho: 22 },
      { titulo: 'Fecha', ancho: 13, fmt: 'fecha' },
      { titulo: 'Qué pasó', ancho: 46 },
      { titulo: 'Saldo', ancho: 13, fmt: 'signo', estilo: f => f[3] > 0 ? { letra: 'ambarN' } : f[3] < 0 ? { letra: 'verde' } : null },
    ],
    filas,
    etiquetaTotal: n => plural(n, 'movimiento', 'movimientos'),
  });
}

/* ---------- 5. Productos ---------- */
function hojaProductos(d, stock, pie) {
  const filas = [...stock.values()]
    .filter(f => f.producto && (!f.producto.archivado || f.stock))
    .sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre, 'es'))
    .map(f => {
      const p = f.producto, min = p.stock_minimo ?? 3;
      const est = f.stock <= 0 ? 'Agotado' : f.stock <= 1 ? 'Reponer' : f.stock <= min ? 'Pocos' : 'OK';
      return [p.nombre, p.precio_cent, f.comprado ? Math.round(f.costo) : '', f.comprado && p.precio_cent ? (p.precio_cent - f.costo) / p.precio_cent : '',
        f.comprado, f.vendido, f.ajustado || '', f.stock, min, est, Math.round(Math.max(0, f.stock) * f.costo)];
    });
  const colorEstado = { Agotado: { letra: 'rojoN' }, Reponer: { letra: 'rojoN' }, Pocos: { letra: 'ambarN' }, OK: { letra: 'verde' } };
  return hojaTabla({
    nombre: 'Productos', pie, horizontal: true,
    columnas: [
      { titulo: 'Producto', ancho: 24 },
      { titulo: 'Precio', ancho: 11, fmt: 'soles' },
      { titulo: 'Costo prom.', ancho: 12, fmt: 'soles' },
      { titulo: 'Margen', ancho: 10, fmt: 'pct' },
      { titulo: 'Comprado', ancho: 11, fmt: 'entero', total: 'suma' },
      { titulo: 'Vendido', ancho: 10, fmt: 'entero', total: 'suma' },
      { titulo: 'Ajustado', ancho: 10, fmt: 'entero', total: 'suma' },
      { titulo: 'Stock', ancho: 9, fmt: 'entero', total: 'suma', estilo: f => f[7] <= 1 ? { letra: 'rojoN' } : null },
      { titulo: 'Mínimo', ancho: 9, fmt: 'entero' },
      { titulo: 'Estado', ancho: 11, estilo: f => colorEstado[f[9]] },
      { titulo: 'Valor del stock', ancho: 15, fmt: 'soles', total: 'suma' },
    ],
    filas,
    etiquetaTotal: n => `Total · ${plural(n, 'producto', 'productos')}`,
  });
}

/* ---------- 6. Compras ---------- */
function hojaCompras(d, mes, nombres, pie) {
  const prest = new Map(d.prestamos.map(p => [p.id, p]));
  const filas = ordenar(d.compras.filter(c => enMes(c.fecha, mes))).map(c => {
    const p = prest.get(c.prestamo_id);
    const pago = c.pago === 'prestamo' && p ? `Préstamo · ${p.prestamista}` : (PAGO_COMPRA[c.pago] || 'Sin indicar');
    return [c.fecha, nombres[c.producto_id] || 'Producto', c.paquetes || '', c.unidades, c.costo_cent,
      c.unidades ? Math.round(c.costo_cent / c.unidades) : '', pago, [p?.notas, c.notas].filter(Boolean).join(' · ')];
  });
  return hojaTabla({
    nombre: 'Compras', pie, horizontal: true,
    columnas: [
      { titulo: 'Fecha', ancho: 12, fmt: 'fecha' },
      { titulo: 'Producto', ancho: 24 },
      { titulo: 'Paquetes', ancho: 10, fmt: 'entero', total: 'suma' },
      { titulo: 'Unidades', ancho: 10, fmt: 'entero', total: 'suma' },
      { titulo: 'Costo', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'Por unidad', ancho: 12, fmt: 'soles' },
      { titulo: 'Pagado con', ancho: 22 },
      { titulo: 'Notas', ancho: 26 },
    ],
    filas,
    etiquetaTotal: n => `Total · ${plural(n, 'compra', 'compras')}`,
  });
}

/* ---------- 7. Caja ---------- */
function hojaCaja(d, mes, nombres, pie) {
  const filas = [];
  // Las ventas se juntan por día y medio, como en la app
  const ventasDia = new Map();
  for (const m of movimientosCaja(d, nombres)) {
    if (!enMes(m.fecha, mes)) continue;
    if (m.tipo === 'venta') {
      const k = m.fecha + '|' + m.medio;
      const f = ventasDia.get(k) || { fecha: m.fecha, orden: m.orden, medio: m.medio, monto: 0, n: 0 };
      f.monto += m.monto; f.n++;
      ventasDia.set(k, f);
    } else filas.push({ fecha: m.fecha, orden: m.orden, texto: m.texto, medio: m.medio, monto: m.monto, nota: m.ref?.notas || '' });
  }
  for (const f of ventasDia.values())
    filas.push({ fecha: f.fecha, orden: f.orden, texto: `Ventas del día (${f.n})`, medio: f.medio, monto: f.monto, nota: '' });

  const conteos = ordenar(d.caja.filter(c => c.tipo === 'conteo'));
  conteos.forEach((c, i) => {
    if (!enMes(c.fecha, mes)) return;
    const dif = diferenciaConteo(c);
    const contado = `Contado: efectivo S/ ${(c.efectivo_cent / 100).toFixed(2)} · Yape S/ ${(c.yape_cent / 100).toFixed(2)}`;
    filas.push({
      fecha: c.fecha, orden: c.actualizado_en, texto: i === 0 ? 'Caja contada · punto de partida' : 'Cierre de caja (diferencia)',
      efectivo: dif.efectivo, yape: dif.yape, nota: [contado, c.notas].filter(Boolean).join(' · '),
    });
  });
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.orden || '').localeCompare(b.orden || ''));

  return hojaTabla({
    nombre: 'Caja', pie,
    columnas: [
      { titulo: 'Fecha', ancho: 12, fmt: 'fecha' },
      { titulo: 'Movimiento', ancho: 32 },
      { titulo: 'Efectivo', ancho: 13, fmt: 'signo', total: 'suma' },
      { titulo: 'Yape', ancho: 13, fmt: 'signo', total: 'suma' },
      { titulo: 'Notas', ancho: 40 },
    ],
    filas: filas.map(f => [f.fecha, f.texto,
      f.efectivo ?? (f.medio === 'efectivo' ? f.monto : ''), f.yape ?? (f.medio === 'yape' ? f.monto : ''), f.nota]),
    etiquetaTotal: n => `Movimiento del período · ${plural(n, 'fila', 'filas')}`,
  });
}

/* ---------- 8. Préstamos ---------- */
function hojaPrestamos(d, pie) {
  const filas = prestamosNegocio(d)
    .sort((a, b) => a.prestamo.fecha.localeCompare(b.prestamo.fecha))
    .map(({ prestamo: p, devuelto, debe, compras }) => [
      p.fecha, p.prestamista, p.medio ? MEDIO[p.medio] : 'Mercadería', p.monto_cent, compras, devuelto, debe || '', debe ? 'Pendiente' : 'Pagado', p.notas || '']);
  return hojaTabla({
    nombre: 'Préstamos', pie, horizontal: true,
    columnas: [
      { titulo: 'Fecha', ancho: 12, fmt: 'fecha' },
      { titulo: 'Quién prestó', ancho: 18 },
      { titulo: 'Cómo llegó', ancho: 13 },
      { titulo: 'Monto', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'En compras', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'Devuelto', ancho: 12, fmt: 'soles', total: 'suma' },
      { titulo: 'Falta', ancho: 12, fmt: 'soles', total: 'suma', estilo: f => f[6] ? { letra: 'rojoN' } : null },
      { titulo: 'Estado', ancho: 11, estilo: f => f[7] === 'Pagado' ? { letra: 'verde' } : { letra: 'ambarN' } },
      { titulo: 'Notas', ancho: 24 },
    ],
    filas,
    etiquetaTotal: n => `Total · ${plural(n, 'préstamo', 'préstamos')}`,
  });
}

/* ---------- 9. Ajustes de stock ---------- */
function hojaAjustes(d, mes, nombres, pie) {
  const filas = ordenar((d.inventario || []).filter(i => enMes(i.fecha, mes))).map(i => [
    i.fecha, nombres[i.producto_id] || 'Producto', TIPO_STOCK[i.tipo] || i.tipo,
    i.tipo === 'conteo' ? (i.cantidad > 0 ? 'Sobraron al contar' : 'Faltaron al contar') : (i.tipo === 'consumo' ? '' : i.motivo || ''),
    i.cantidad, i.cantidad < 0 ? i.costo_cent : '', i.notas || '']);
  return hojaTabla({
    nombre: 'Ajustes', pie,
    columnas: [
      { titulo: 'Fecha', ancho: 12, fmt: 'fecha' },
      { titulo: 'Producto', ancho: 22 },
      { titulo: 'Tipo', ancho: 15 },
      { titulo: 'Motivo', ancho: 18 },
      { titulo: 'Cantidad', ancho: 10, fmt: 'entero', total: 'suma', estilo: f => f[4] < 0 ? { letra: 'rojo' } : { letra: 'verde' } },
      { titulo: 'Pérdida al costo', ancho: 16, fmt: 'soles', total: 'suma', estilo: f => f[5] ? { letra: 'rojo' } : null },
      { titulo: 'Notas', ancho: 26 },
    ],
    filas,
    etiquetaTotal: n => `Total · ${plural(n, 'ajuste', 'ajustes')}`,
  });
}
