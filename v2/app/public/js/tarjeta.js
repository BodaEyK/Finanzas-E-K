/* ============================================================
   Tarjeta de crédito — cálculos (sin pantalla)

   · La compra es el gasto; pagar la tarjeta solo baja la deuda.
   · Ciclo = mes en que se paga ('2027-02'). Con cierre 20 y pago 15:
     lo comprado del 21 dic al 20 ene se paga en febrero.
   · Deuda = compras con tarjeta − lo que cubrió cada pago.
     Cubierto = pagado − ajuste (la diferencia por tipo de cambio se
     anota aparte y no es deuda).
   · Lo que ya se debía antes de empezar (previo_cent) también es deuda.
     Esas compras no están anotadas: por eso su pago sí es un gasto.
   ============================================================ */

import { sumarMeses, normalizar } from './formato.js';

export const CAMBIO_INICIAL = 3.56;   // solo hasta que haya una compra o un pago en dólares
const DIAS_CERCA = 10;                // un cobro puede llegar unos días antes o después
export const DIAS_MARGEN = 3;         // días de espera antes de decir "no llegó"
const DIAS_ANTES = 5;                 // desde cuándo se muestra como "falta"
const SUBIDA_PCT = 8;                 // menos que esto suele ser solo el dólar

/* ---------- Fechas ---------- */
const dos = n => String(n).padStart(2, '0');
const ultimoDia = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
/** Un día dentro de un mes; si el mes es más corto, su último día. */
export const diaEn = (mes, dia) => `${mes}-${dos(Math.min(dia, ultimoDia(mes)))}`;
const utc = iso => { const [a, m, d] = iso.split('-').map(Number); return Date.UTC(a, m - 1, d); };
export const diasEntre = (a, b) => Math.round((utc(b) - utc(a)) / 86_400_000);
export const sumarDias = (iso, n) => new Date(utc(iso) + n * 86_400_000).toISOString().slice(0, 10);

const pagaElMismoMes = t => t.dia_pago > t.dia_cierre;

/** Mes en que se paga una compra hecha en `fecha`. */
export function cicloDe(t, fecha) {
  let cierre = fecha.slice(0, 7);
  if (Number(fecha.slice(8, 10)) > t.dia_cierre) cierre = sumarMeses(cierre, 1);
  return pagaElMismoMes(t) ? cierre : sumarMeses(cierre, 1);
}
export const limitePago = (t, ciclo) => diaEn(ciclo, t.dia_pago);
export const cierreDe = (t, ciclo) => diaEn(pagaElMismoMes(t) ? ciclo : sumarMeses(ciclo, -1), t.dia_cierre);

/** El día en que arranca el próximo ciclo: desde ahí conviene empezar. */
export function inicioSugerido(diaCierre, hoy) {
  const mes = Number(hoy.slice(8, 10)) <= diaCierre ? hoy.slice(0, 7) : sumarMeses(hoy.slice(0, 7), 1);
  return sumarDias(diaEn(mes, diaCierre), 1);
}

/* ---------- Deuda ---------- */
const porFecha = (a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || '');

export const comprasDe = (t, transacciones) => transacciones
  .filter(x => x.tipo === 'Gasto' && x.tarjeta_id === t.id && x.fecha >= t.desde);

/** Los gastos con los que se pagó lo que ya se debía. */
const ID_PREVIO = t => `${t.id}-previo-`;
export const idPagoPrevio = (t, algo) => `${ID_PREVIO(t)}${algo}`.slice(0, 64);

/** Lo que ya se debía al empezar: { cent, pagado, resto, hasta, ciclo, limite, pagos } */
export function previoDe(t, transacciones) {
  const hasta = sumarDias(t.desde, -1), ciclo = cicloDe(t, hasta), cent = t.previo_cent || 0;
  const pagos = transacciones.filter(x => x.tipo === 'Gasto' && x.id.startsWith(ID_PREVIO(t))).sort(porFecha);
  const pagado = pagos.reduce((s, x) => s + x.monto_cent, 0);
  return { cent, pagado, resto: Math.max(0, cent - pagado), hasta, ciclo, limite: limitePago(t, ciclo), pagos };
}

/**
 * Cómo está la tarjeta: { deuda, libre, ciclos, pagar, despues, pagos, previo }
 * ciclos: [{ ciclo, limite, cierre, compras, total, usd_cent, soles, pagado, resto }] del más antiguo al más nuevo
 * pagar : el primer ciclo con algo por pagar (o null); puede ser `previo`. despues: lo que se paga más adelante.
 */
export function cuentaTarjeta(t, transacciones, pagosTodos = []) {
  const m = new Map();
  const ver = ciclo => {
    if (!m.has(ciclo)) m.set(ciclo, { ciclo, limite: limitePago(t, ciclo), cierre: cierreDe(t, ciclo), compras: [], pagos: [], total: 0, soles: 0, usd_cent: 0, cubierto: 0 });
    return m.get(ciclo);
  };
  for (const c of comprasDe(t, transacciones)) {
    const x = ver(cicloDe(t, c.fecha));
    x.compras.push(c);
    x.total += c.monto_cent;
    if (c.usd_cent) x.usd_cent += c.usd_cent; else x.soles += c.monto_cent;
  }
  const pagos = pagosTodos.filter(p => p.tarjeta_id === t.id).sort(porFecha);
  for (const p of pagos) {
    const x = ver(p.ciclo);
    x.pagos.push(p);
    x.cubierto += p.soles_cent + p.dolares_cent - p.ajuste_cent;
  }
  const ciclos = [...m.values()].sort((a, b) => a.ciclo.localeCompare(b.ciclo));
  for (const x of ciclos) { x.resto = x.total - x.cubierto; x.compras.sort(porFecha); }
  const previo = previoDe(t, transacciones);
  const deuda = previo.resto + ciclos.reduce((s, x) => s + x.resto, 0);
  const pagar = (previo.resto > 0 && previo) || ciclos.find(x => x.resto > 0) || null;
  return {
    ciclos, pagos, previo, deuda, libre: t.linea_cent - deuda, pagar,
    despues: pagar ? ciclos.filter(x => x.ciclo > pagar.ciclo && x.resto > 0) : [],
  };
}

/** Último tipo de cambio visto: el de una compra en dólares o el real de un pago. */
export function ultimoCambio(transacciones, pagos = []) {
  let mejor = null;
  const probar = (fecha, soles, usd) => {
    if (!(soles > 0 && usd > 0) || (mejor && fecha < mejor.fecha)) return;
    const valor = Math.round(soles / usd * 100) / 100;
    if (cambioValido(valor)) mejor = { fecha, valor };
  };
  for (const x of transacciones) if (x.usd_cent) probar(x.fecha, x.monto_cent, x.usd_cent);
  for (const p of pagos) if (p.usd_cent) probar(p.fecha, p.dolares_cent, p.usd_cent);
  return mejor ? mejor.valor : CAMBIO_INICIAL;
}
export const cambioValido = v => Number.isFinite(v) && v >= 1 && v <= 20;
/** "3,56" → 3.56 · null si no sirve */
export function leerCambio(texto) {
  const v = Number(String(texto).trim().replace(',', '.'));
  return String(texto).trim() && cambioValido(v) ? v : null;
}
export const aSoles = (usdCent, cambio) => Math.round(usdCent * cambio);

/**
 * Qué significa la diferencia entre lo pagado y lo anotado.
 * 'igual' · 'poco' (tipo de cambio o un cargo chico) · 'mucho' (¿faltó una compra?) · 'menos' (pagó menos)
 */
export function leerDiferencia(dif, solesDeDolares) {
  if (!dif) return 'igual';
  const tope = Math.max(300, Math.round(solesDeDolares * 0.1));
  if (dif > 0) return dif <= tope ? 'poco' : 'mucho';
  return -dif <= tope ? 'poco' : 'menos';
}

/* ---------- Pagos recurrentes ---------- */
/** El último vencimiento (hasta hoy) y el próximo. */
export function vencimientos(dia, hoy) {
  const mes = hoy.slice(0, 7);
  const este = diaEn(mes, dia);
  return este <= hoy
    ? { ultimo: este, proximo: diaEn(sumarMeses(mes, 1), dia) }
    : { ultimo: diaEn(sumarMeses(mes, -1), dia), proximo: este };
}

/**
 * Cómo va un pago recurrente: { estado, cobro, vence, dias, subio }
 *  cobrado   : ya está anotado el último
 *  proximo   : llega pronto (o todavía no empieza); dias = cuánto falta
 *  confirmar : ya le tocaba; falta decir si se cobró
 *  nollego   : pasaron los días de margen y no se anotó
 */
export function estadoRecurrente(r, transacciones, hoy) {
  const cobros = transacciones.filter(x => x.tipo === 'Gasto' && x.recurrente_id === r.id).sort(porFecha);
  const cobroDe = dia => cobros.find(c => Math.abs(diasEntre(dia, c.fecha)) <= DIAS_CERCA) || null;
  const { ultimo, proximo } = vencimientos(r.dia, hoy);
  const falta = diasEntre(hoy, proximo);
  const subio = subida(cobros, hoy);

  const adelantado = cobroDe(proximo);
  if (adelantado) return { estado: 'cobrado', cobro: adelantado, vence: proximo, dias: falta, subio };
  const cobro = cobroDe(ultimo);
  if (!cobro && ultimo >= r.desde) {
    const pasaron = diasEntre(ultimo, hoy);
    return { estado: pasaron > DIAS_MARGEN ? 'nollego' : 'confirmar', cobro: null, vence: ultimo, dias: pasaron, subio };
  }
  if (!cobro || falta <= DIAS_ANTES) return { estado: 'proximo', cobro, vence: proximo, dias: falta, subio };
  return { estado: 'cobrado', cobro, vence: ultimo, dias: falta, subio };
}

/** Si el último cobro subió de verdad frente al anterior (en su propia moneda). */
function subida(cobros, hoy) {
  const [a, b] = cobros;
  if (!a || !b || diasEntre(a.fecha, hoy) > 20) return null;
  const usd = !!(a.usd_cent && b.usd_cent);
  const ahora = usd ? a.usd_cent : a.monto_cent, antes = usd ? b.usd_cent : b.monto_cent;
  return (ahora - antes) / antes * 100 > SUBIDA_PCT ? { usd, ahora, antes } : null;
}

/** El pago recurrente que nombra una descripción ("youtube premium dic" → YouTube Premium). */
export function recurrenteDe(descripcion, recurrentes, tarjetaId) {
  // "Seguro desgravamen" es "Seguro de desgravamen"
  const sinEnlaces = t => normalizar(t).split(/\s+/).filter(p => p && !['de', 'del', 'la', 'el', 'los', 'las'].includes(p)).join(' ');
  const q = sinEnlaces(descripcion);
  if (q.length < 3) return null;
  return recurrentes.find(r => {
    if (r.archivado || r.tarjeta_id !== tarjetaId) return false;
    const n = sinEnlaces(r.nombre);
    return n === q || (n.length >= 4 && q.includes(n));
  }) || null;
}

/** ¿Parece el pago mensual de la tarjeta anotado a la antigua? */
export const parecePagoTarjeta = descripcion => {
  const q = normalizar(descripcion);
  return /\btarjeta\b/.test(q) && /\b(pago|pague|pagar|cuota)\b/.test(q);
};
