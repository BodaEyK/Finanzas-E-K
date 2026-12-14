/* ============================================================
   Reportes de un negocio (cálculos, sin pantalla).

   Período: 'semana' (lunes a domingo), 'mes' o 'todo'. Se compara
   con el período anterior solo si ese período tiene ventas: nunca se
   muestra un "▲ %" contra algo vacío.
   La ganancia usa el costo promedio de cada producto (como el resto
   de la app) y descuenta lo perdido o consumido en el período.
   ============================================================ */

import { stockPorProducto } from './negocio.js';
import { esc } from './formato.js';

const DIA_MS = 86_400_000;
const iso = t => new Date(t).toISOString().slice(0, 10);
const utc = f => Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10));
export const sumarDias = (f, n) => iso(utc(f) + n * DIA_MS);
/** Lunes de la semana de una fecha */
export const lunesDe = f => sumarDias(f, -((new Date(utc(f)).getUTCDay() + 6) % 7));
const finDeMes = mes => iso(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0));
const mesAnterior = mes => iso(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7) - 2, 1)).slice(0, 7);

/** { desde, hasta, anterior: { desde, hasta } | null } */
export function rangoPeriodo(tipo, { mes, semana, primera, hoy }) {
  if (tipo === 'semana') {
    const desde = lunesDe(semana || hoy);
    return { desde, hasta: sumarDias(desde, 6), anterior: { desde: sumarDias(desde, -7), hasta: sumarDias(desde, -1) } };
  }
  if (tipo === 'mes') {
    const ant = mesAnterior(mes);
    return { desde: `${mes}-01`, hasta: finDeMes(mes), anterior: { desde: `${ant}-01`, hasta: finDeMes(ant) } };
  }
  return { desde: primera || hoy, hasta: hoy, anterior: null };
}

const entre = (f, r) => f >= r.desde && f <= r.hasta;

/** Ventas, ganancia, cantidad y ticket promedio de un rango. */
function cifras(d, r, costoDe) {
  let ventas = 0, ganancia = 0, n = 0, fiado = 0;
  const dias = new Set();
  for (const v of d.ventas) {
    if (!entre(v.fecha, r)) continue;
    n++; ventas += v.total_cent; fiado += v.fiado_cent; dias.add(v.fecha);
    for (const it of v.items) ganancia += it.cantidad * (it.precio_cent - costoDe(it.producto_id));
  }
  const perdido = (d.inventario || []).filter(i => entre(i.fecha, r) && i.cantidad < 0).reduce((s, i) => s + i.costo_cent, 0);
  ganancia = Math.round(ganancia - perdido);
  return { ventas, ganancia, n, fiado, perdido, dias: dias.size, ticket: n ? Math.round(ventas / n) : 0, margen: ventas ? ganancia / ventas : 0 };
}

export function reporteNegocio(d, tipo, opciones) {
  const stock = stockPorProducto(d);
  const costoDe = id => stock.get(id)?.costo || 0;
  const primera = d.ventas.reduce((m, v) => (!m || v.fecha < m ? v.fecha : m), '');
  const r = rangoPeriodo(tipo, { ...opciones, primera });
  const actual = cifras(d, r, costoDe);
  const previo = r.anterior ? cifras(d, r.anterior, costoDe) : null;

  // Ventas por semana: las 6 semanas que terminan en la del final del período (o hoy)
  const tope = r.hasta < opciones.hoy ? r.hasta : opciones.hoy;
  const ultimoLunes = lunesDe(tope);
  const semanas = Array.from({ length: 6 }, (_, i) => {
    const desde = sumarDias(ultimoLunes, (i - 5) * 7);
    const hasta = sumarDias(desde, 6);
    return { desde, hasta, ventas: d.ventas.filter(v => v.fecha >= desde && v.fecha <= hasta).reduce((s, v) => s + v.total_cent, 0) };
  }).filter(sm => primera && sm.hasta >= lunesDe(primera));   // antes de la primera venta no se anotaba: no es "S/ 0"

  // Productos vendidos en el período
  const porProducto = new Map();
  for (const v of d.ventas) if (entre(v.fecha, r)) for (const it of v.items) {
    const f = porProducto.get(it.producto_id) || { id: it.producto_id, nombre: it.nombre, unidades: 0, ventas: 0, ganancia: 0 };
    f.unidades += it.cantidad;
    f.ventas += it.cantidad * it.precio_cent;
    f.ganancia += it.cantidad * (it.precio_cent - costoDe(it.producto_id));
    porProducto.set(it.producto_id, f);
  }
  const productos = [...porProducto.values()].map(f => {
    const s = stock.get(f.id);
    const p = s?.producto;
    const min = p?.stock_minimo ?? 3;
    return {
      ...f, nombre: p?.nombre || f.nombre, ganancia: Math.round(f.ganancia),
      margen: f.ventas ? f.ganancia / f.ventas : 0, conCosto: !!s?.comprado,
      stock: s ? s.stock : null, reponer: !!p && !p.archivado && s.stock <= min,   // igual que "stock bajo" en el negocio
    };
  });

  // Por día de la semana: solo con 4 semanas o más de ventas en el período
  const semanasConVentas = new Set(d.ventas.filter(v => entre(v.fecha, r)).map(v => lunesDe(v.fecha))).size;
  const dias = Array(7).fill(0);   // lunes = 0
  for (const v of d.ventas) if (entre(v.fecha, r)) dias[(new Date(utc(v.fecha)).getUTCDay() + 6) % 7] += v.total_cent;

  // Clientes que más compraron
  const porCliente = new Map();
  for (const v of d.ventas) if (entre(v.fecha, r) && v.cliente_id) {
    const f = porCliente.get(v.cliente_id) || { id: v.cliente_id, total: 0, compras: 0 };
    f.total += v.total_cent; f.compras++;
    porCliente.set(v.cliente_id, f);
  }
  const nombreCliente = id => d.clientes.find(c => c.id === id)?.nombre || 'Cliente';
  const clientes = [...porCliente.values()].sort((a, b) => b.total - a.total || b.compras - a.compras)
    .slice(0, 3).map(c => ({ ...c, nombre: nombreCliente(c.id) }));

  return {
    rango: r, actual, previo: previo && previo.n ? previo : null,
    semanas, productos, dias, semanasConVentas, diasListos: semanasConVentas >= 4,
    clientes, primera,
  };
}

/** Frase (HTML, nombres escapados) sobre el producto que más deja y el de mejor margen. */
export function conclusionProductos(productos) {
  const conCosto = productos.filter(p => p.conCosto && p.ventas > 0);
  if (!conCosto.length) return '';
  const total = conCosto.reduce((s, p) => s + Math.max(0, p.ganancia), 0);
  const top = [...conCosto].sort((a, b) => b.ganancia - a.ganancia)[0];
  const mejor = [...conCosto].sort((a, b) => b.margen - a.margen)[0];
  const partes = [];
  if (total > 0) {
    const pct = Math.round(top.ganancia / total * 100);
    partes.push(pct >= 45 && pct <= 55 ? `<b>${esc(top.nombre)}</b> deja casi la mitad de la ganancia.`
      : pct > 55 ? `<b>${esc(top.nombre)}</b> deja más de la mitad de la ganancia (${pct}%).`
        : `<b>${esc(top.nombre)}</b> es el que más ganancia deja (${pct}%).`);
  }
  if (mejor && mejor.id !== top.id) {
    const unidades = conCosto.map(p => p.unidades).sort((a, b) => a - b);
    const mediana = unidades[Math.floor(unidades.length / 2)];
    partes.push(`<b>${esc(mejor.nombre)}</b> tiene el mejor margen (${Math.round(mejor.margen * 100)}%)${mejor.unidades < mediana ? ' pero se vende poco' : ''}.`);
  }
  return partes.join(' ');
}
