/* ============================================================
   Lee el texto de una constancia de pago o de una pantalla con el saldo
   (sin pantalla; también lo usa el servidor)

   Formatos comprobados con constancias reales:
     Interbank  "Plineo exitoso · S/1.62 · 15 Dic 2026 · 03:36 PM ·
                 Enviado a … 9xx xxx xxx - SIP · Código de operación …"
     Sip        "¡Sipeaste! · S/ 1.62 · Enviado a … · Destino Yape ·
                 Fecha y hora 15 diciembre 2026 - 03:38 pm · Número de operación …"
     Yape       "¡Yapeaste! · S/ 1.62 · <nombre> · 15 dic. 2026 | 03:38 p. m. ·
                 Destino Sip · Nro. de operación …"
   Ninguna dice quién envió: si va a nombre de quien la comparte, se pregunta.

   La IA transcribe la imagen y propone los datos. Cada dato se comprueba
   contra la transcripción: lo que no coincide queda como dudoso.
   ============================================================ */

import { mismoNombre } from './avisos-pago.js';

export const APPS_PAGO = ['yape', 'sip', 'plin', 'interbank', 'bcp', 'bbva', 'scotiabank'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const RE_MONTO = /(S\/\.?|US\$|USD|\$)\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi;
const dos = n => String(n).padStart(2, '0');
const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const centimos = t => Math.round(Number(t.replace(/,/g, '')) * 100);

/** Solo el nombre: sin celular, asteriscos ni el destino pegado ("… 999 - SIP"). */
export const limpiarNombre = t => String(t || '').replace(/[-–]\s*(sip|yape|plin)\s*$/i, '').replace(/[\d*•·.|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/** "BODEGA CENTRAL SAC" → "Bodega Central SAC". Lo que ya trae minúsculas no se toca. */
const sinGritar = t => /[a-zà-ÿ]/.test(t) ? t : t.toLowerCase().replace(/(^|[\s-])(\S)/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(sac|saa|sa|srl|eirl)\b/gi, x => x.toUpperCase());

const fechaValida = (a, m, d) => {
  const f = new Date(a, m - 1, d);
  return f.getFullYear() === a && f.getMonth() === m - 1 && f.getDate() === d ? `${a}-${dos(m)}-${dos(d)}` : '';
};

/** Lo que se puede sacar del texto con seguridad ('' o null si no está). */
export function leerTexto(texto) {
  const t = String(texto || '').replace(/\r/g, ''), p = plano(t);
  const montos = [...t.matchAll(RE_MONTO)].map(m => ({ cent: centimos(m[2]), usd: !/^S/i.test(m[1]) }));

  let fecha = '', r = /(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?,?\s*(?:del?\s+)?(\d{4})/.exec(p);
  if (r) fecha = fechaValida(Number(r[3]), MESES.indexOf(r[2] === 'sep' ? 'set' : r[2]) + 1, Number(r[1]));
  else if ((r = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(p))) fecha = fechaValida(Number(r[3]), Number(r[2]), Number(r[1]));

  let hora = '';
  r = /\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([ap])\s*\.?\s*m\b)?/.exec(p);
  if (r && Number(r[1]) < 24 && Number(r[2]) < 60) {
    const h = r[3] ? Number(r[1]) % 12 + (r[3] === 'p' ? 12 : 0) : Number(r[1]);
    hora = `${dos(h)}:${r[2]}`;
  }

  r = /(?:numero|nro\.?|n[.°º]+|cod(?:igo|\.)?)\s*(?:de\s+)?(?:la\s+)?operacion\D{0,15}(\d{5,20})/.exec(p);
  const operacion = r ? r[1] : '';
  const app = /\bsipeaste\b/.test(p) ? 'sip' : /\byapeaste\b/.test(p) ? 'yape' : /\bplineaste\b|\bplineo\b/.test(p) ? (/interbank/.test(p) ? 'interbank' : 'plin') : '';
  r = /\bdestino\b\s*:?\s*(yape|sip|plin)\b/.exec(p) || /\d{3}\s*[-–]\s*(yape|sip|plin)\b/.exec(p);
  const sentido = /\b(recibiste|te (?:yapeo|plineo|sipeo|pago|envio|transfirio))\b/.test(p) ? 'entro' : 'salio';
  return { montos, fecha, hora, operacion, app, destino: r ? r[1] : '', sentido };
}

/**
 * Junta lo que propone la IA con lo que dice su transcripción.
 * ia: { tipo, texto, app, monto, moneda, quien, destino, fecha, hora } (o {} si se compartió texto)
 * Devuelve la lectura, o null si no es un pago ni un saldo:
 * { tipo: 'pago'|'saldo', app, sentido, cent, usd, quien, destino, fecha, hora, operacion, dudosos: [] }
 */
export function armarLectura(ia, hoy) {
  const t = leerTexto(ia.texto), dudosos = [];
  const deLista = v => APPS_PAGO.includes(plano(v).trim()) ? plano(v).trim() : '';
  const cent = typeof ia.monto === 'number' && Number.isFinite(ia.monto) && ia.monto > 0 ? Math.round(ia.monto * 100) : 0;
  const app = t.app || deLista(ia.app);

  if (ia.tipo === 'saldo') {
    // Un saldo puede ser 0; con varios montos a la vista conviene mirarlo dos veces
    const vistos = t.montos.filter(m => !m.usd), valor = typeof ia.monto === 'number' && ia.monto >= 0 ? cent : null;
    if (valor === null || ia.moneda === 'USD') return null;
    if (new Set(vistos.map(m => m.cent)).size !== 1 || vistos[0].cent !== valor) dudosos.push('monto');
    return { tipo: 'saldo', app, sentido: '', cent: valor, usd: false, quien: '', destino: '', fecha: hoy, hora: '', operacion: '', dudosos };
  }
  // Si se compartió texto no hay IA: vale lo que se pudo leer
  const monto = t.montos.find(m => m.cent === cent) || (t.montos.length ? t.montos[0] : null);
  if (ia.tipo === 'otro' || (!monto && !cent)) return null;
  if (!monto || (cent && monto.cent !== cent)) dudosos.push('monto');

  const fechaIa = /^\d{4}-\d{2}-\d{2}$/.test(ia.fecha || '') ? ia.fecha : '';
  let fecha = t.fecha || fechaIa;
  const vieja = `${Number(hoy.slice(0, 4)) - 1}${hoy.slice(4)}`;
  if (!t.fecha || fecha > hoy || fecha < vieja) dudosos.push('fecha');
  if (!fecha || fecha > hoy) fecha = hoy;

  const quien = limpiarNombre(ia.quien), enTexto = plano(ia.texto);
  if (quien && !plano(quien).split(' ').every(x => enTexto.includes(x))) dudosos.push('quien');
  return {
    tipo: 'pago', app, sentido: t.sentido, cent: monto ? monto.cent : cent, usd: monto ? monto.usd : ia.moneda === 'USD',
    quien: sinGritar(quien), destino: t.destino || deLista(ia.destino), fecha, hora: dudosos.includes('fecha') ? '' : t.hora, operacion: t.operacion, dudosos,
  };
}

/** La constancia compartida como texto, sin IA. */
export function lecturaDeTexto(texto, hoy) {
  const r = /(?:enviado a|para|a nombre de)\s*:?\s*([^\n\d]{3,60})/i.exec(String(texto || ''));
  return armarLectura({ tipo: 'pago', texto, quien: r ? r[1] : '' }, hoy);
}

/** ¿El nombre de la constancia es el de esta persona? El de la app puede ser solo el primero. */
export function esMiNombre(quien, mio) {
  const q = plano(quien).split(/\s+/).filter(Boolean), m = plano(mio).split(/\s+/).filter(Boolean);
  return !!q.length && !!m.length && (mismoNombre(quien, mio) || m.every(x => q.includes(x)));
}

/** Cómo queda escrito el número de operación en la nota, y cómo se busca. */
export const notaOperacion = op => op ? `Op. ${op}` : '';
export const operacionDe = notas => /\bOp\. (\d{5,20})\b/.exec(notas || '')?.[1] || '';
