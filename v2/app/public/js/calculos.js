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

/** Eventos: movimientos agrupados por el campo evento (todas las fechas) */
export function agruparEventos(transacciones) {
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
