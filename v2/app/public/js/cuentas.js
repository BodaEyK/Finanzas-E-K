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

/** La cuenta por donde sale la plata de una alcancía (null si c no es una alcancía). */
export const madreDe = (c, cuentas) => (c.alcancia && c.tarjeta_de && cuentas.find(x => x.id === c.tarjeta_de && !x.archivado)) || null;
const paraPagar = (c, cuentas) => c.clase === 'banco' && !madreDe(c, cuentas) && !tarjetaDeCuenta(c, cuentas) && (!!c.tarjeta || tienePlin(c));

/** Cómo se llama una cuenta: "Cuenta Interbank" si es la de pagar, "Alcancía", o su nombre. hermanas: las del mismo dueño. */
export function nombreCorto(c, hermanas = []) {
  if (madreDe(c, hermanas)) return hermanas.filter(x => madreDe(x, hermanas)).length > 1 ? c.nombre : 'Alcancía';
  if (!paraPagar(c, hermanas)) return c.nombre;
  const banco = x => x.banco !== 'otro' && BANCOS[x.banco];
  if (!banco(c) || hermanas.some(x => x.id !== c.id && x.banco === c.banco && paraPagar(x, hermanas))) return c.nombre;
  return `Cuenta ${banco(c)}`;
}

/* El paso de la alcancía a la cuenta que se anotó junto con un pago (uno por boleta) */
export const idPaso = t => `${t.boleta_id || t.id}-alc`;
export const pasoDe = (t, cuenta_movs) => (t.tipo === 'Gasto' && cuenta_movs.find(m => m.id === idPaso(t))) || null;

/* ---------- Débito, Plin y las cuentas de una tarjeta ---------- */
export const tienePlin = c => CON_PLIN.includes(c.banco) || (!!c.tarjeta && CON_PLIN.includes(c.tarjeta_banco));
/** La cuenta dueña de la tarjeta de débito donde está esta (null si no está en ninguna). */
export const tarjetaDeCuenta = (c, cuentas) => (!c.tarjeta && c.tarjeta_de && cuentas.find(x => x.id === c.tarjeta_de && x.tarjeta && !x.archivado)) || null;

/** 'debito', 'plin', 'transferencia' o ''. Lo anotado antes de separarlos decía "Plin" en sus notas. */
export const canalDe = t => t.canal || (/^plin\b/i.test(t.notas || '') ? 'plin' : '');
const NOMBRE_CANAL = { debito: 'Débito', plin: 'Plin' };

/** Con qué se pagó un movimiento: { corto: 'Plin', largo: 'Plin, de tu Interbank' } ('' si no se sabe). */
export function conQue(t, cuentas, deQuien = 'tu') {
  if (t.tarjeta_id) return { corto: 'Crédito', largo: 'Tarjeta de crédito' };
  const c = cuentas.find(x => x.id === t.cuenta_id), canal = NOMBRE_CANAL[canalDe(t)];
  const corto = c && nombreCorto(c, cuentas.filter(x => (x === c || !x.archivado) && x.creado_por === c.creado_por && (x.persona_id || '') === (c.persona_id || '')));
  if (c && canalDe(t) === 'transferencia') return { corto: `${corto} · transferencia`, largo: `${corto}, por transferencia` };
  if (!c) return { corto: canal || '', largo: canal || '' };
  return canal ? { corto: canal, largo: `${canal}, ${t.tipo === 'Ingreso' ? 'a' : 'de'} ${deQuien} ${c.nombre}` } : { corto, largo: corto };
}

/* Una forma de pago es una cuenta y su canal: "<id>|plin" */
export const claveDe = (id, canal = '') => `${id}|${canal}`;
export const leerClave = clave => { const [cuenta_id, canal = ''] = String(clave || '').split('|'); return { cuenta_id, canal }; };

/**
 * Cómo se ofrecen las cuentas al pagar: { fijas: [{ clave, texto, clase }], otras: [cuenta] }
 * clase 'cuenta': la de pagar; además se elige si fue con la tarjeta o por transferencia (canalesDe)
 * clase 'alcancia': no paga directo, la plata pasa antes por su cuenta
 * otras: las de banco que casi no se usan para pagar (ahorros, CTS), detrás de "Otras cuentas…"
 */
export function formasDePago(cuentas) {
  const bancos = cuentas.filter(c => c.clase === 'banco'), alcancias = bancos.filter(c => madreDe(c, cuentas));
  const principales = bancos.filter(c => paraPagar(c, cuentas));
  const resto = bancos.filter(c => !principales.includes(c) && !alcancias.includes(c));
  const otras = principales.length && resto.length > (alcancias.length ? 0 : 1) ? resto : [];
  const fijas = [], poner = (c, clase = '') => fijas.push({ clave: claveDe(c.id), texto: nombreCorto(c, cuentas), clase });
  for (const c of cuentas) {
    if (otras.includes(c) || alcancias.includes(c)) continue;
    if (!principales.includes(c)) { poner(c); continue; }
    if (tienePlin(c)) fijas.push({ clave: claveDe(c.id, 'plin'), texto: `Plin${principales.length > 1 ? ` ${c.nombre}` : ''}`, clase: '' });
    poner(c, 'cuenta');
  }
  for (const c of alcancias) {
    const i = fijas.findIndex(x => x.clave === claveDe(c.tarjeta_de));
    fijas.splice(i < 0 ? fijas.length : i + 1, 0, { clave: claveDe(c.id), texto: nombreCorto(c, cuentas), clase: 'alcancia' });
  }
  return { fijas, otras };
}
/** ¿Esta forma de pago es la elegida? La cuenta y la alcancía valen con cualquiera de sus canales. */
export function esForma(x, clave) {
  if (x.clave === clave) return true;
  const a = leerClave(x.clave), b = leerClave(clave);
  return a.cuenta_id === b.cuenta_id && (x.clase === 'alcancia' || (x.clase === 'cuenta' && b.canal !== 'plin'));
}
/** Cómo pudo salir la plata: [[canal, nombre]]. Vacío si solo hay una manera. */
export function canalesDe(c, cuentas) {
  const madre = madreDe(c, cuentas);
  if (madre) return [...(tienePlin(madre) ? [['plin', 'Plin']] : []), ['transferencia', 'Transferencia'], ...(madre.tarjeta ? [['debito', 'Débito']] : [])];
  return paraPagar(c, cuentas) && c.tarjeta ? [['debito', 'Tarjeta de débito'], ['transferencia', 'Transferencia']] : [];
}

/** La cuenta propia que movió un aviso ('interbank', 'yape', 'sip', 'bcp'). */
export const cuentaDeApp = (app, propias) => propias.find(c => c.banco === app) || propias.find(c => c.tarjeta && c.tarjeta_banco === app) || null;
