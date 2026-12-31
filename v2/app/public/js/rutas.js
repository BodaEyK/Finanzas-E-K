/* ============================================================
   Rutas y viajes: cálculos (sin pantalla; el servidor usa leerViaje)

   Un viaje es un gasto con su recorrido: { medio, puntos, tramos }.
   Si un pago cubre dos tramos, es un solo gasto que cuenta como dos viajes.
   ============================================================ */

import { claveGasto } from './lugares.js';

export const MEDIOS = {
  moto: { nombre: 'Mototaxi', emoji: '🛺' },
  colectivo: { nombre: 'Colectivo', emoji: '🚗' },
  taxi: { nombre: 'Taxi', emoji: '🚕' },
};
export const MAX_PUNTOS = 6;
/** viaje de un pasaje que la persona dejó sin ruta */
export const SIN_RUTA = '-';
const ID = /^[A-Za-z0-9_-]{8,64}$/;

/** Parte un monto en n tramos iguales; los céntimos que sobran van a los primeros. */
export const repartir = (cent, n) => Array.from({ length: n }, (_, i) => Math.floor(cent / n) + (i < cent % n ? 1 : 0));
const suma = xs => xs.reduce((s, x) => s + x, 0);

/** Texto guardado → { medio, puntos, tramos }, o null si no es un viaje válido. */
export function leerViaje(texto) {
  if (!texto || texto === SIN_RUTA || typeof texto !== 'string' || texto.length > 800) return null;
  let v;
  try { v = JSON.parse(texto); } catch { return null; }
  const bien = v && MEDIOS[v.medio] && Array.isArray(v.puntos) && v.puntos.length >= 2 && v.puntos.length <= MAX_PUNTOS
    && v.puntos.every(p => typeof p === 'string' && ID.test(p))
    && Array.isArray(v.tramos) && v.tramos.length === v.puntos.length - 1 && v.tramos.every(x => Number.isInteger(x) && x >= 0);
  return bien ? { medio: v.medio, puntos: v.puntos, tramos: v.tramos } : null;
}
export const escribirViaje = ({ medio, puntos, tramos }, cent) => JSON.stringify({ medio, puntos,
  tramos: tramos?.length === puntos.length - 1 && suma(tramos) === cent ? tramos : repartir(cent, puntos.length - 1) });

/** El viaje de un gasto. Si después se cambió el monto, los tramos se reparten otra vez. */
export function viajeDe(t) {
  const v = t.tipo === 'Gasto' ? leerViaje(t.viaje) : null;
  return v && suma(v.tramos) !== t.monto_cent ? { ...v, tramos: repartir(t.monto_cent, v.tramos.length) } : v;
}

export const claveRuta = r => `${r.puntos.join('>')}|${r.medio}`;
/** "Casa » Oficina" */
export const nombreRuta = (puntos, lugares) => puntos.map(id => lugares.find(l => l.id === id)?.nombre || 'Lugar').join(' » ');

/**
 * Viajes de las fechas que entran: { total, viajes, medios: [{ medio, total, viajes }], rutas: [{ clave, medio, puntos, total, viajes, veces, movs }] }
 * viajes cuenta tramos; veces, cuántas veces se hizo el recorrido completo.
 */
export function resumenViajes(transacciones, vale) {
  const medios = new Map(), rutas = new Map();
  let total = 0, viajes = 0;
  for (const t of transacciones) {
    const v = vale(t.fecha) ? viajeDe(t) : null;
    if (!v) continue;
    const n = v.tramos.length, clave = claveRuta(v);
    total += t.monto_cent; viajes += n;
    const m = medios.get(v.medio) || { medio: v.medio, total: 0, viajes: 0 };
    m.total += t.monto_cent; m.viajes += n; medios.set(v.medio, m);
    const r = rutas.get(clave) || { clave, medio: v.medio, puntos: v.puntos, total: 0, viajes: 0, veces: 0, movs: [] };
    r.total += t.monto_cent; r.viajes += n; r.veces++; r.movs.push(t); rutas.set(clave, r);
  }
  const orden = (a, b) => b.total - a.total;
  return { total, viajes, medios: [...medios.values()].sort(orden), rutas: [...rutas.values()].sort(orden) };
}

/** Está en un sitio que no es ninguno de sus lugares guardados. */
export const OTRO_SITIO = '-';

/** Las rutas, primero las que más se usaron en los últimos 60 días. */
export function ordenarRutas(rutas, transacciones, hoy) {
  const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 60);
  const desde = d.toISOString().slice(0, 10);
  const usos = new Map(resumenViajes(transacciones, f => f >= desde).rutas.map(r => [r.clave, r.veces]));
  return [...rutas].sort((a, b) => (usos.get(claveRuta(b)) || 0) - (usos.get(claveRuta(a)) || 0) || (a.creado_en || '').localeCompare(b.creado_en || ''));
}

/**
 * Qué rutas pudo ser un pago. rutas: ya ordenadas por uso. lugar_id: dónde está ('' = no se sabe).
 * { lista, elegida }: elegida solo si coincide el destino, o el monto cuando no se sabe dónde fue.
 */
export function proponerRutas(rutas, cent, lugar_id = '') {
  const lista = rutas.map(r => ({ r, aqui: !!lugar_id && r.puntos.at(-1) === lugar_id, monto: r.precio_cent === cent }))
    .filter(x => x.aqui || x.monto)
    .sort((a, b) => (b.aqui - a.aqui) || (b.monto - a.monto));
  const p = lista[0];
  return { lista: lista.map(x => x.r), elegida: p && (p.aqui ? p.monto || lista.filter(x => x.aqui).length === 1 : !lugar_id) ? p.r : null };
}

/** Cuánto se ahorraría yendo en otro medio que ya se usa entre los mismos dos lugares (o null). */
export function ahorroPosible(resumen, rutas) {
  let mejor = null;
  for (const r of resumen.rutas) {
    if (r.puntos.length !== 2 || r.veces < 4) continue;
    const iguales = rutas.filter(x => x.medio !== r.medio && x.precio_cent > 0 && x.puntos.length === 2 && x.puntos.every(p => r.puntos.includes(p)));
    for (const x of iguales) {
      const cent = r.total - r.veces * x.precio_cent;
      if (cent >= 100 && (!mejor || cent > mejor.cent)) mejor = { cent, medio: x.medio, puntos: r.puntos };
    }
  }
  return mejor;
}

/* ---------- Cuando el pasaje cuesta distinto ---------- */
export const MOTIVOS = ['🌧️ Lluvia', '🌙 De noche', '🚦 Tráfico', '🎉 Feriado'];
/** El motivo va al inicio de las notas: "🌧️ Lluvia · Plin a Juan" */
export const conMotivo = (motivo, notas = '') => [motivo, notas].filter(Boolean).join(' · ');
export function motivoDe(t) {
  if (t.tipo !== 'Gasto' || !t.viaje) return '';
  const p = (t.notas || '').split(' · ')[0];
  return MOTIVOS.includes(p) || p.startsWith('📝 ') ? p : '';
}
/** Montos para tocar en "¿Cuánto pagaste?": lo que ya se pagó antes en esa ruta y un poco más. */
export function montosSugeridos(precio, pagados = []) {
  const antes = [...new Set(pagados)].filter(x => x > 0 && x !== precio).slice(0, 2);
  return [...new Set([...antes, precio + 50, precio + 100, precio + 200])].slice(0, 4).sort((a, b) => a - b);
}
const VIAJES_IGUALES = 3;
/**
 * Si los últimos viajes de una ruta costaron lo mismo, pero distinto al precio guardado: { cent, ultimo }.
 * Solo cuentan los anotados después de poner ese precio.
 */
export function precioNuevo(ruta, transacciones) {
  const clave = claveRuta(ruta);
  const xs = transacciones.filter(t => { const v = t.viaje && (t.creado_en || '') > (ruta.actualizado_en || '') ? viajeDe(t) : null; return v && claveRuta(v) === clave; })
    .sort((a, b) => (b.fecha + b.creado_en).localeCompare(a.fecha + a.creado_en)).slice(0, VIAJES_IGUALES);
  const cent = xs[0]?.monto_cent;
  return xs.length === VIAJES_IGUALES && cent !== ruta.precio_cent && xs.every(t => t.monto_cent === cent) ? { cent, ultimo: xs[0].id, ids: xs.map(t => t.id) } : null;
}

const esPasajeSinRuta = t => t.tipo === 'Gasto' && t.categoria === 'Transporte' && !t.viaje;
export const pasajesSinRuta = (transacciones, vale) => transacciones.filter(t => esPasajeSinRuta(t) && vale(t.fecha)).length;

/** Pasajes de antes que se repiten: [{ clave, nombre, movs, total, desde, hasta }], los de más gastos primero. */
export function gruposSinRuta(transacciones) {
  const grupos = new Map();
  for (const t of transacciones) {
    if (!esPasajeSinRuta(t)) continue;
    const clave = claveGasto(t.descripcion);
    if (clave) grupos.set(clave, [...(grupos.get(clave) || []), t]);
  }
  return [...grupos.entries()].filter(([, movs]) => movs.length > 1).map(([clave, movs]) => {
    movs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    return { clave, movs, nombre: movs[0].descripcion, total: suma(movs.map(t => t.monto_cent)), desde: movs.at(-1).fecha, hasta: movs[0].fecha };
  }).sort((a, b) => b.movs.length - a.movs.length || b.total - a.total);
}
