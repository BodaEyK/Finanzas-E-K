/* ============================================================
   Cuentas — cálculos (sin pantalla)

   Saldo = lo que se escribió al crearla + lo que entró − lo que salió
   desde ese día. Un movimiento con fecha anterior no lo cambia: ya
   estaba contado en el saldo que se escribió.
   ============================================================ */

import { hoyISO } from './formato.js';
import { diasEntre } from './tarjeta.js';
import { yapeEnCuenta } from './negocio.js';

export const BANCOS = { interbank: 'Interbank', bcp: 'BCP', bbva: 'BBVA', scotiabank: 'Scotiabank', otro: 'Otro' };
export const CON_PLIN = ['interbank', 'bbva', 'scotiabank'];
const DIAS_VIGENTE = 7;   // después de esto conviene volver a comprobar el saldo

const orden = (a, b) => a.fecha.localeCompare(b.fecha) || a.cuando.localeCompare(b.cuando);

/**
 * Todo lo que movió el saldo, del más nuevo al más viejo:
 * [{ clase, fecha, cent (con signo), quedo, fila }]
 * clase: 'caja' (el Yape de un negocio que entra a esta cuenta) ·
 *        'tx' · 'traspaso' · 'ajuste' · 'negocio' · 'tarjeta' (pago de la tarjeta de crédito)
 */
export function movimientosCuenta(c, datos) {
  const { transacciones = [], cuenta_movs = [], tarjeta_pagos = [] } = datos;
  const xs = [], hoy = hoyISO();   // lo anotado con fecha futura todavía no mueve la plata
  const poner = (clase, fila, cent, extra) => {
    if (fila.fecha >= c.desde && fila.fecha <= hoy && cent) xs.push({ clase, fila, fecha: fila.fecha, cent, cuando: fila.creado_en || fila.actualizado_en || '', ...extra });
  };
  for (const t of transacciones) if (t.cuenta_id === c.id) poner('tx', t, t.tipo === 'Ingreso' ? t.monto_cent : -t.monto_cent);
  for (const m of cuenta_movs) {
    if (m.a_id === c.id) poner(m.tipo, m, m.monto_cent);
    if (m.de_id === c.id) poner(m.tipo, m, -m.monto_cent);
  }
  for (const p of tarjeta_pagos) if (p.cuenta_id === c.id) poner('tarjeta', p, -(p.soles_cent + p.dolares_cent));
  for (const y of yapeEnCuenta(c, datos)) poner('caja', y.fila, y.monto, { texto: y.texto, negocio: y.negocio });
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

/** Cómo se llama una cuenta: "Débito" si es la única de banco y tiene tarjeta. */
export const nombreCorto = (c, hermanas = []) =>
  c.clase === 'banco' && c.tarjeta && hermanas.filter(x => x.clase === 'banco').length <= 1 ? 'Débito' : c.nombre;

/* ---------- Débito, Plin y las cuentas de una tarjeta ---------- */
export const tienePlin = c => CON_PLIN.includes(c.banco) || (!!c.tarjeta && CON_PLIN.includes(c.tarjeta_banco));
/** La cuenta dueña de la tarjeta de débito donde está esta (null si no está en ninguna). */
export const tarjetaDeCuenta = (c, cuentas) => (!c.tarjeta && c.tarjeta_de && cuentas.find(x => x.id === c.tarjeta_de && x.tarjeta && !x.archivado)) || null;

/** 'debito', 'plin' o ''. Lo anotado antes de separarlos decía "Plin" en sus notas. */
export const canalDe = t => t.canal || (/^plin\b/i.test(t.notas || '') ? 'plin' : '');
const NOMBRE_CANAL = { debito: 'Débito', plin: 'Plin' };

/** Con qué se pagó un movimiento: { corto: 'Plin', largo: 'Plin, de tu Interbank' } ('' si no se sabe). */
export function conQue(t, cuentas, deQuien = 'tu') {
  if (t.tarjeta_id) return { corto: 'Crédito', largo: 'Tarjeta de crédito' };
  const c = cuentas.find(x => x.id === t.cuenta_id), canal = NOMBRE_CANAL[canalDe(t)];
  if (!c) return { corto: canal || '', largo: canal || '' };
  return canal ? { corto: canal, largo: `${canal}, ${t.tipo === 'Ingreso' ? 'a' : 'de'} ${deQuien} ${c.nombre}` } : { corto: c.nombre, largo: c.nombre };
}

/* Una forma de pago es una cuenta y su canal: "<id>|plin" */
export const claveDe = (id, canal = '') => `${id}|${canal}`;
export const leerClave = clave => { const [cuenta_id, canal = ''] = String(clave || '').split('|'); return { cuenta_id, canal }; };

/**
 * Cómo se ofrecen las cuentas al pagar: { fijas: [{ clave, texto }], otras: [cuenta] }
 * otras: las de banco que casi no se usan para pagar (ahorros, CTS), detrás de "Otra cuenta…"
 */
export function formasDePago(cuentas, tipo = 'Gasto') {
  const bancos = cuentas.filter(c => c.clase === 'banco'), principales = bancos.filter(c => !tarjetaDeCuenta(c, cuentas) && (c.tarjeta || tienePlin(c)));
  const resto = bancos.filter(c => !principales.includes(c));
  const otras = principales.length && resto.length > 1 ? resto : [];
  const cual = c => principales.length > 1 ? ` ${c.nombre}` : '';
  const fijas = [];
  for (const c of cuentas) {
    if (otras.includes(c)) continue;
    const principal = principales.includes(c);
    fijas.push(principal && c.tarjeta && tipo === 'Gasto' ? { clave: claveDe(c.id, 'debito'), texto: `Débito${cual(c)}` } : { clave: claveDe(c.id), texto: c.nombre });
    if (principal && tienePlin(c)) fijas.push({ clave: claveDe(c.id, 'plin'), texto: `Plin${cual(c)}` });
  }
  return { fijas, otras };
}

/** La cuenta propia que movió un aviso ('interbank', 'yape', 'sip', 'bcp'). */
export const cuentaDeApp = (app, propias) => propias.find(c => c.banco === app) || propias.find(c => c.tarjeta && c.tarjeta_banco === app) || null;
