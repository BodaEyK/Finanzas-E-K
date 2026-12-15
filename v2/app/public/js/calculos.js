/* ============================================================
   Cálculos financieros — mismas reglas que la v1
   (todo en céntimos enteros)
   ============================================================ */

import { CATEGORIA_AHORRO, CATEGORIAS_GASTO } from './categorias.js';

export const esAhorro = t => t.tipo === 'Gasto' && t.categoria === CATEGORIA_AHORRO;

export const delMes = (txs, mes) => txs.filter(t => t.fecha.startsWith(mes));

const suma = (txs, filtro) => txs.reduce((s, t) => (filtro(t) ? s + t.monto_cent : s), 0);

/** Resumen de un mes */
export function resumenMes(transacciones, mes) {
  const txMes = delMes(transacciones, mes);
  const ingresos = suma(txMes, t => t.tipo === 'Ingreso');
  // Gastos = consumo real. El traspaso a Ahorro/Inversión no es gasto: sigue siendo tuyo.
  const gastos = suma(txMes, t => t.tipo === 'Gasto' && !esAhorro(t));
  const ahorro = suma(txMes, esAhorro);
  const balance = ingresos - gastos;
  const tasaAhorro = ingresos > 0 ? (balance / ingresos) * 100 : null;
  const anterior = saldoAnterior(transacciones, mes);
  return { txMes, ingresos, gastos, ahorro, balance, tasaAhorro, saldoAnterior: anterior, saldo: anterior + balance };
}

/** Saldo arrastrado de todos los meses anteriores al indicado */
export function saldoAnterior(transacciones, mes) {
  let s = 0;
  for (const t of transacciones) {
    if (t.fecha.slice(0, 7) >= mes) continue;
    if (t.tipo === 'Ingreso') s += t.monto_cent;
    else if (!esAhorro(t)) s -= t.monto_cent;
  }
  return s;
}

/** Gasto por categoría del mes (incluye Ahorro/Inversión, que se mide como meta) */
export function gastoPorCategoria(txMes, { incluirAhorro = true } = {}) {
  const m = new Map();
  for (const t of txMes) {
    if (t.tipo !== 'Gasto' || (!incluirAhorro && esAhorro(t))) continue;
    m.set(t.categoria, (m.get(t.categoria) || 0) + t.monto_cent);
  }
  return [...m.entries()].map(([categoria, cent]) => ({ categoria, cent })).sort((a, b) => b.cent - a.cent);
}

/**
 * Presupuesto vigente de un mes:
 *  1) el del propio mes; si no hay →
 *  2) el del mes anterior más cercano que tenga; si no hay previos →
 *  3) el más antiguo.
 * Devuelve { mesOrigen, heredado, montos: Map(categoria → cent) }
 */
export function presupuestoVigente(presupuestos, mes) {
  const meses = [...new Set(presupuestos.map(p => p.mes))].sort();
  if (!meses.length) return { mesOrigen: null, heredado: false, montos: new Map() };
  let elegido = meses.includes(mes) ? mes : null;
  if (!elegido) {
    const previos = meses.filter(m => m <= mes);
    elegido = previos.length ? previos[previos.length - 1] : meses[0];
  }
  const montos = new Map(presupuestos.filter(p => p.mes === elegido).map(p => [p.categoria, p.monto_cent]));
  return { mesOrigen: elegido, heredado: elegido !== mes, montos };
}

/** Estado de una categoría frente a su presupuesto */
export function estadoPresupuesto(gastado, presupuesto) {
  if (!presupuesto) return gastado > 0 ? 'sin' : 'vacio';
  const pct = gastado / presupuesto;
  if (pct > 1) return 'excedido';
  if (pct >= 0.85) return 'alerta';
  return 'ok';
}

/** Filas de presupuesto del mes, en el orden de las categorías */
export function filasPresupuesto(transacciones, presupuestos, mes) {
  const { montos, heredado, mesOrigen } = presupuestoVigente(presupuestos, mes);
  const gastos = new Map(gastoPorCategoria(delMes(transacciones, mes)).map(g => [g.categoria, g.cent]));
  const filas = CATEGORIAS_GASTO.map(categoria => {
    const presupuesto = montos.get(categoria) || 0;
    const gastado = gastos.get(categoria) || 0;
    return { categoria, presupuesto, gastado, estado: estadoPresupuesto(gastado, presupuesto) };
  });
  const totalPres = filas.reduce((s, f) => s + f.presupuesto, 0);
  const totalGasto = filas.reduce((s, f) => s + f.gastado, 0);
  return { filas, totalPres, totalGasto, heredado, mesOrigen, hayPresupuesto: montos.size > 0 };
}

/** Eventos: movimientos agrupados por el campo evento (todas las fechas).
    creados: los que se crearon a mano; aparecen aunque no tengan movimientos. */
export function agruparEventos(transacciones, creados = []) {
  const m = new Map();
  for (const t of transacciones) {
    if (!t.evento) continue;
    const clave = t.evento.toLocaleLowerCase('es');
    let e = m.get(clave);
    if (!e) m.set(clave, e = { nombre: t.evento, gastos: 0, ingresos: 0, n: 0, desde: t.fecha, hasta: t.fecha, porCat: new Map(), txs: [] });
    e.n++;
    e.txs.push(t);
    if (t.fecha < e.desde) e.desde = t.fecha;
    if (t.fecha > e.hasta) e.hasta = t.fecha;
    if (t.tipo === 'Ingreso') e.ingresos += t.monto_cent;
    else {
      e.gastos += t.monto_cent;
      e.porCat.set(t.categoria, (e.porCat.get(t.categoria) || 0) + t.monto_cent);
    }
  }
  for (const c of creados) {
    const clave = c.nombre.toLocaleLowerCase('es');
    if (m.has(clave)) continue;
    const dia = (c.actualizado_en || '').slice(0, 10);
    m.set(clave, { nombre: c.nombre, gastos: 0, ingresos: 0, n: 0, desde: dia, hasta: dia, porCat: new Map(), txs: [] });
  }
  return [...m.values()].sort((a, b) => b.hasta.localeCompare(a.hasta));
}

/** Sugerencias para el registro: descripciones usadas antes */
export function sugerenciasDescripcion(transacciones) {
  const m = new Map();
  for (const t of transacciones) {
    const clave = t.descripcion.toLocaleLowerCase('es');
    let s = m.get(clave);
    if (!s) m.set(clave, s = { descripcion: t.descripcion, tipo: t.tipo, categoria: t.categoria, ultimo: t.monto_cent, fecha: t.fecha, veces: 0, cats: new Map() });
    s.veces++;
    s.cats.set(`${t.tipo}|${t.categoria}`, (s.cats.get(`${t.tipo}|${t.categoria}`) || 0) + 1);
    if (t.fecha >= s.fecha) { s.fecha = t.fecha; s.ultimo = t.monto_cent; s.descripcion = t.descripcion; }
  }
  for (const s of m.values()) {
    const [tipo, categoria] = [...s.cats.entries()].sort((a, b) => b[1] - a[1])[0][0].split('|');
    s.tipo = tipo; s.categoria = categoria;
    delete s.cats;
  }
  return [...m.values()].sort((a, b) => b.veces - a.veces || b.fecha.localeCompare(a.fecha));
}

/** Categorías más usadas para un tipo (para mostrar primero) */
export function categoriasFrecuentes(transacciones, tipo, todas) {
  const n = new Map();
  for (const t of transacciones) if (t.tipo === tipo) n.set(t.categoria, (n.get(t.categoria) || 0) + 1);
  return [...todas].sort((a, b) => (n.get(b) || 0) - (n.get(a) || 0));
}

/* ============================================================
   Productos (desde las boletas escaneadas)
   ============================================================ */

/** Todas las líneas de producto compradas, una por ítem de boleta */
/**
 * Todas las compras de productos, línea por línea: las de boletas escaneadas
 * y los gastos sin boleta vinculados a un producto (tienda vacía, sin_boleta).
 */
export function compras(boletas, transacciones = [], productos = []) {
  const out = [];
  const unidadDe = new Map();
  const precioDe = new Map();   // último precio unitario conocido (de boletas)
  for (const b of boletas) {
    for (const it of b.items || []) {
      out.push({ ...it, fecha: b.fecha, mes: b.fecha.slice(0, 7), tienda: b.tienda, boleta_id: b.id,
        unitario: it.cantidad > 0 ? Math.round(it.total_cent / it.cantidad) : it.precio_cent });
      if (it.producto_id) {
        unidadDe.set(it.producto_id, it.unidad);
        const u = it.cantidad > 0 ? Math.round(it.total_cent / it.cantidad) : it.precio_cent;
        const prev = precioDe.get(it.producto_id);
        if (u > 0 && (!prev || prev.fecha <= b.fecha)) precioDe.set(it.producto_id, { fecha: b.fecha, u });
      }
    }
  }
  const porId = new Map(productos.map(p => [p.id, p]));
  for (const t of transacciones) {
    if (t.borrado || t.tipo !== 'Gasto' || t.boleta_id || !t.producto_id) continue;
    const p = porId.get(t.producto_id);
    if (!p) continue;
    // Sin cantidad no se sabe el precio por unidad: cuenta para el total y la frecuencia,
    // pero no para los precios; la cantidad se estima con el último precio conocido.
    const conCantidad = t.cantidad > 0;
    const ref = precioDe.get(p.id)?.u;
    const cantidad = conCantidad ? t.cantidad : ref ? Math.max(1, Math.round(t.monto_cent / ref)) : 1;
    const unitario = conCantidad ? Math.round(t.monto_cent / cantidad) : null;
    out.push({ texto: t.descripcion, nombre: p.nombre, producto_id: p.id, cantidad, unidad: unidadDe.get(p.id) || 'u',
      precio_cent: unitario ?? Math.round(t.monto_cent / cantidad), total_cent: t.monto_cent, categoria: t.categoria,
      fecha: t.fecha, mes: t.fecha.slice(0, 7), tienda: '', boleta_id: '', transaccion_id: t.id, sin_boleta: true,
      unitario });
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

const palabras = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/[^a-z0-9ñ]+/).filter(w => w.length >= 4 && !/^\d+$/.test(w));
const COMUNES = new Set(['compra', 'compras', 'pago', 'para', 'unidad', 'unidades', 'paquete', 'bolsa', 'caja', 'botella', 'sobre', 'gramos', 'litro', 'litros', 'kilo', 'kilos']);

/** ¿La descripción de un gasto parece ser este producto? (ej. "Compra de enterogermina" ↔ "Enterogermina x 10 amp") */
export function pareceProducto(descripcion, producto) {
  const desc = new Set(palabras(descripcion));
  if (!desc.size) return false;
  const nombres = [producto.nombre, ...(producto.alias || [])];
  return nombres.some(n => {
    const clave = palabras(n).find(w => !COMUNES.has(w));   // la primera palabra con significado: "enterogermina", "arroz"
    return clave ? desc.has(clave) : false;
  });
}

const claveProducto = c => c.producto_id || 'n:' + c.nombre.toLowerCase();

/** Resumen del mes: total, productos y comparación de precios con la compra anterior */
export function productosDelMes(boletas, mes, transacciones = [], productos = []) {
  const todas = compras(boletas, transacciones, productos);
  const delMesC = todas.filter(c => c.mes === mes);
  const grupos = new Map();
  for (const c of delMesC) {
    const k = claveProducto(c);
    const g = grupos.get(k) || { clave: k, producto_id: c.producto_id, nombre: c.nombre, categoria: c.categoria,
      unidad: c.unidad, total: 0, cantidad: 0, compras: 0, ultimo: c, ultimoPrecio: null };
    g.total += c.total_cent;
    g.cantidad += c.cantidad;
    g.compras += 1;
    g.ultimo = c;
    if (c.unitario !== null) g.ultimoPrecio = c;
    grupos.set(k, g);
  }
  for (const g of grupos.values()) {
    const antes = todas.filter(c => claveProducto(c) === g.clave && c.mes < mes && c.unitario !== null);
    g.precioActual = g.ultimoPrecio ? g.ultimoPrecio.unitario : null;
    g.precioPrevio = antes.length ? antes[antes.length - 1].unitario : null;
    g.cambioPct = g.precioPrevio && g.precioActual !== null ? (g.precioActual - g.precioPrevio) / g.precioPrevio * 100 : null;
    g.cantidad = Math.round(g.cantidad * 1000) / 1000;
  }
  const filas = [...grupos.values()];
  return {
    total: filas.reduce((s, f) => s + f.total, 0),
    nProductos: filas.length,
    nBoletas: new Set(delMesC.filter(c => c.boleta_id).map(c => c.boleta_id)).size,
    nSinBoleta: delMesC.filter(c => c.sin_boleta).length,
    masGasto: [...filas].sort((a, b) => b.total - a.total),
    masCompras: [...filas].sort((a, b) => b.compras - a.compras || b.cantidad - a.cantidad || b.total - a.total),
    subieron: filas.filter(f => f.cambioPct !== null && f.cambioPct > 0.5).sort((a, b) => b.cambioPct - a.cambioPct),
  };
}

/** Todo lo que se sabe de un producto, para su pantalla de detalle */
export function detalleProducto(boletas, productoId, mes, meses, transacciones = [], productos = []) {
  const cs = compras(boletas, transacciones, productos).filter(c => c.producto_id === productoId);
  if (!cs.length) return null;
  const ultima = cs[cs.length - 1];
  const delMesC = cs.filter(c => c.mes === mes);

  // Precio por mes (promedio ponderado) para el gráfico
  const conPrecioCs = cs.filter(c => c.unitario !== null);
  const ultimoPrecio = conPrecioCs[conPrecioCs.length - 1] || null;
  const serie = meses.map(m => {
    const x = conPrecioCs.filter(c => c.mes === m);
    const cant = x.reduce((s, c) => s + c.cantidad, 0);
    return { mes: m, precio: cant ? Math.round(x.reduce((s, c) => s + c.total_cent, 0) / cant) : null };
  });
  const conPrecio = serie.filter(p => p.precio !== null);
  const base = conPrecio.length > 1 ? conPrecio[0] : null;
  const cambioPct = base && ultimoPrecio ? (ultimoPrecio.unitario - base.precio) / base.precio * 100 : null;

  // Frecuencia: días entre compras y cantidad típica por compra
  const dias = [...new Set(cs.map(c => c.fecha))];
  let cadaDias = null;
  if (dias.length > 1) {
    const ms = Date.parse(dias[dias.length - 1]) - Date.parse(dias[0]);
    cadaDias = Math.max(1, Math.round(ms / 86_400_000 / (dias.length - 1)));
  }
  const porCompra = cs.reduce((s, c) => s + c.cantidad, 0) / dias.length;

  // Último precio en cada tienda
  const tiendas = new Map();
  for (const c of conPrecioCs) if (c.tienda) tiendas.set(c.tienda, { tienda: c.tienda, precio: c.unitario, fecha: c.fecha });
  const dondeComprar = [...tiendas.values()].sort((a, b) => a.precio - b.precio);

  return {
    mesTotal: delMesC.reduce((s, c) => s + c.total_cent, 0),
    mesCantidad: Math.round(delMesC.reduce((s, c) => s + c.cantidad, 0) * 1000) / 1000,
    unidad: ultima.unidad,
    precioActual: ultimoPrecio ? ultimoPrecio.unitario : null,
    cambioPct, desdeMes: base?.mes || null,
    cadaDias, porCompra: Math.round(porCompra * 10) / 10,
    ultima,
    serie, dondeComprar,
    historial: [...cs].reverse(),
  };
}

/**
 * Compara el gasto real (sin Ahorro/Inversión) de un mes con el anterior.
 * Si el mes está en curso, compara hasta el mismo día del mes anterior
 * para no comparar medio mes contra uno completo.
 * Devuelve null si el mes anterior no tiene gastos.
 */
export function compararConMesAnterior(transacciones, mes, hoy) {
  const previo = (() => { const [a, m] = mes.split('-').map(Number); const d = new Date(a, m - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const enCurso = hoy.startsWith(mes);
  const tope = enCurso ? Number(hoy.slice(8, 10)) : 31;
  const gastosDe = m => transacciones.filter(t => t.tipo === 'Gasto' && !esAhorro(t) && t.fecha.startsWith(m) && Number(t.fecha.slice(8, 10)) <= tope);
  const ahora = gastosDe(mes), antes = gastosDe(previo);
  const total = xs => xs.reduce((s, t) => s + t.monto_cent, 0);
  const gAhora = total(ahora), gAntes = total(antes);
  if (!gAntes) return null;
  const porCat = xs => { const m = new Map(); for (const t of xs) m.set(t.categoria, (m.get(t.categoria) || 0) + t.monto_cent); return m; };
  const cA = porCat(ahora), cB = porCat(antes);
  const difs = [...new Set([...cA.keys(), ...cB.keys()])]
    .map(categoria => ({ categoria, ahora: cA.get(categoria) || 0, antes: cB.get(categoria) || 0 }))
    .map(x => ({ ...x, dif: x.ahora - x.antes }));
  const sube = gAhora >= gAntes;
  const clave = difs.filter(x => (sube ? x.dif > 0 : x.dif < 0)).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif))[0] || null;
  return { previo, enCurso, ahora: gAhora, antes: gAntes, pct: (gAhora - gAntes) / gAntes * 100, clave };
}
