/* ============================================================
   Cuentas — cálculos (sin pantalla)

   Saldo = lo que se escribió al crearla + lo que entró − lo que salió
   desde ese día. Un movimiento con fecha anterior no lo cambia: ya
   estaba contado en el saldo que se escribió.
   ============================================================ */

import { hoyISO } from './formato.js';
import { diasEntre } from './tarjeta.js';

export const BANCOS = { interbank: 'Interbank', bcp: 'BCP', bbva: 'BBVA', scotiabank: 'Scotiabank', otro: 'Otro' };
export const CON_PLIN = ['interbank', 'bbva', 'scotiabank'];
const DIAS_VIGENTE = 7;   // después de esto conviene volver a comprobar el saldo

const orden = (a, b) => a.fecha.localeCompare(b.fecha) || a.cuando.localeCompare(b.cuando);

/**
 * Todo lo que movió el saldo, del más nuevo al más viejo:
 * [{ clase, fecha, cent (con signo), quedo, fila }]
 * clase: 'tx' · 'traspaso' · 'ajuste' · 'negocio' · 'tarjeta' (pago de la tarjeta de crédito)
 */
export function movimientosCuenta(c, { transacciones = [], cuenta_movs = [], tarjeta_pagos = [] }) {
  const xs = [], hoy = hoyISO();   // lo anotado con fecha futura todavía no mueve la plata
  const poner = (clase, fila, cent) => {
    if (fila.fecha >= c.desde && fila.fecha <= hoy && cent) xs.push({ clase, fila, fecha: fila.fecha, cent, cuando: fila.creado_en || fila.actualizado_en || '' });
  };
  for (const t of transacciones) if (t.cuenta_id === c.id) poner('tx', t, t.tipo === 'Ingreso' ? t.monto_cent : -t.monto_cent);
  for (const m of cuenta_movs) {
    if (m.a_id === c.id) poner(m.tipo, m, m.monto_cent);
    if (m.de_id === c.id) poner(m.tipo, m, -m.monto_cent);
  }
  for (const p of tarjeta_pagos) if (p.cuenta_id === c.id) poner('tarjeta', p, -(p.soles_cent + p.dolares_cent));
  xs.sort(orden);
  let saldo = c.saldo_cent;
  for (const x of xs) { saldo += x.cent; x.quedo = saldo; }
  return xs.reverse();
}

export const saldoCuenta = (c, datos) => movimientosCuenta(c, datos)[0]?.quedo ?? c.saldo_cent;

/** Cómo fue el mes: { desde, tenia, entro, salio, queda } */
export function mesDeCuenta(c, datos, mes) {
  const movs = movimientosCuenta(c, datos), inicio = `${mes}-01`;
  const desde = c.desde > inicio ? c.desde : inicio;
  const tenia = movs.find(m => m.fecha < inicio)?.quedo ?? c.saldo_cent;
  const delMes = movs.filter(m => m.fecha.startsWith(mes));
  const entro = delMes.reduce((s, m) => s + (m.cent > 0 ? m.cent : 0), 0), salio = delMes.reduce((s, m) => s + (m.cent < 0 ? -m.cent : 0), 0);
  return { desde, tenia, entro, salio, queda: tenia + entro - salio };
}

const diaLocal = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const fechaDeAviso = diaLocal;

/** { texto, vigente } de la última vez que se comparó con el saldo real. */
export function comprobacion(c, hoy = hoyISO()) {
  const dias = Math.max(0, diasEntre(diaLocal(c.comprobado_en), hoy));
  const hace = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
  return { vigente: dias <= DIAS_VIGENTE, texto: dias <= DIAS_VIGENTE ? `Comprobado ${hace}` : `Compruébalo: ${hace}` };
}

/** Cómo se llama al elegir con qué se pagó: "Débito o Plin" (sin plin: "Débito"). */
export function nombreCorto(c, hermanas = [], plin = true) {
  if (c.clase !== 'banco' || hermanas.filter(x => x.clase === 'banco').length > 1) return c.nombre;
  return `${c.tarjeta ? 'Débito' : c.nombre}${plin && CON_PLIN.includes(c.banco) ? ' o Plin' : ''}`;
}

/** La cuenta propia que movió un aviso ('interbank', 'yape', 'sip', 'bcp'). */
export const cuentaDeApp = (app, propias) => propias.find(c => c.banco === app) || propias.find(c => c.tarjeta && c.tarjeta_banco === app) || null;
