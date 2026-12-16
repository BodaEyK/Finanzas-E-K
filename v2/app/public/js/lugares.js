/* ============================================================
   Mapa de gastos: cálculos (sin pantalla)

   Un gasto tiene lugar si guarda lat/lng. Si además está cerca de un
   lugar con nombre ("Plaza Vea"), se agrupa con él; si no, se agrupa
   con los gastos que están a pocos metros (punto "sin nombre").
   ============================================================ */

import { CATEGORIA_AHORRO } from './categorias.js';
import { normalizar, sumarMeses } from './formato.js';

/** Radio (m) en que un gasto se considera "en" un lugar guardado */
export const RADIO_LUGAR = 80;
/** Radio (m) para sugerir otros lugares cercanos */
export const RADIO_CERCANOS = 400;

/** Emoji de cada categoría (chips del mapa y lugares nuevos) */
export const EMOJI_CATEGORIA = {
  'Vivienda': '🏠', 'Alimentación': '🛒', 'Transporte': '🚕', 'Salud': '💊', 'Educación': '📚',
  'Servicios': '💡', 'Comunicaciones': '📱', 'Ropa y Calzado': '👕', 'Entretenimiento': '🎬',
  'Deudas/Cuotas': '💳', 'Bebé/Familia': '🍼', 'Regalos/Ocasiones': '🎁', 'Ahorro/Inversión': '🐷',
  'Emergencias': '🚑', 'Negocio': '🏪', 'Otros Gastos': '📦',
};
/** Íconos para elegir al guardar un lugar */
export const ICONOS_LUGAR = ['🛒', '🥖', '🍗', '🍔', '☕', '💊', '🏥', '🚕', '⛽', '🏠', '🏪', '👕', '📚', '🎬', '🎁', '🍼', '💡', '📦', '💼', '🔨', '🍽️', '📍'];

/** lugar_id de un gasto que no ocurre en ningún sitio (plan de teléfono, suscripción…) */
export const SIN_LUGAR = 'sinlugar';

export const tieneUbicacion = t => typeof t.lat === 'number' && typeof t.lng === 'number';

/** Distancia en metros entre dos puntos */
export function distancia(a, b) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Lugares guardados cerca de un punto, del más cercano al más lejano. */
export function lugaresCercanos(lugares, punto, radio = RADIO_CERCANOS) {
  return lugares.map(l => ({ lugar: l, m: distancia(punto, l) }))
    .filter(x => x.m <= radio).sort((a, b) => a.m - b.m);
}

/** El lugar guardado donde "estás" (dentro de RADIO_LUGAR), o null. */
export function lugarEn(lugares, punto) {
  const c = lugaresCercanos(lugares, punto, RADIO_LUGAR)[0];
  return c ? c.lugar : null;
}

/** Último sitio conocido: el gasto con lugar más reciente o el último lugar guardado (o null). */
export function ultimoPunto(transacciones, lugares) {
  let u = null;
  for (const x of [...transacciones.filter(tieneUbicacion), ...lugares]) {
    if (!u || (x.actualizado_en || '') > (u.actualizado_en || '')) u = x;
  }
  return u ? { lat: u.lat, lng: u.lng } : null;
}

const esGastoReal = t => t.tipo === 'Gasto' && t.categoria !== CATEGORIA_AHORRO;

/** Qué fechas entran. rango: 'mes' · '3m' (ese mes y los dos anteriores) · 'todo'. */
export function enRango(mes, rango) {
  if (rango === 'todo') return () => true;
  const desde = rango === '3m' ? sumarMeses(mes, -2) : mes;
  return fecha => fecha.slice(0, 7) >= desde && fecha.slice(0, 7) <= mes;
}

/**
 * Puntos del mapa: [{ clave, lugar|null, lat, lng, total, movs, categorias }], de más a menos gasto.
 * vale(fecha): qué fechas entran. movs: gastos del punto (más recientes primero). categoria: filtra (o '' = todas).
 */
export function puntosDe(transacciones, lugares, vale, categoria = '') {
  const porId = new Map(lugares.map(l => [l.id, l]));
  const grupos = new Map();
  for (const t of transacciones) {
    if (!esGastoReal(t) || !vale(t.fecha) || !tieneUbicacion(t)) continue;
    if (categoria && t.categoria !== categoria) continue;
    const lugar = (t.lugar_id && porId.get(t.lugar_id)) || null;
    // Sin lugar con nombre: se agrupan los gastos a ~50 m entre sí
    const clave = lugar ? lugar.id : `p${Math.round(t.lat / 0.0005)}_${Math.round(t.lng / 0.0005)}`;
    let g = grupos.get(clave);
    if (!g) {
      g = { clave, lugar, lat: lugar ? lugar.lat : t.lat, lng: lugar ? lugar.lng : t.lng, total: 0, movs: [], categorias: new Map() };
      grupos.set(clave, g);
    }
    g.total += t.monto_cent;
    g.movs.push(t);
    g.categorias.set(t.categoria, (g.categorias.get(t.categoria) || 0) + t.monto_cent);
  }
  for (const g of grupos.values()) g.movs.sort((a, b) => (b.fecha + b.actualizado_en).localeCompare(a.fecha + a.actualizado_en));
  return [...grupos.values()].sort((a, b) => b.total - a.total);
}

/** Emoji de un punto: el de su lugar o el de la categoría donde más se gastó. */
export function emojiDePunto(p) {
  if (p.lugar?.icono) return p.lugar.icono;
  const [cat] = [...p.categorias.entries()].sort((a, b) => b[1] - a[1])[0] || [];
  return EMOJI_CATEGORIA[cat] || '📍';
}

/** Con lugar (total y cantidad) y cuántos gastos todavía no lo tienen. */
export function resumenUbicacion(transacciones, vale, categoria = '') {
  let conLugar = 0, n = 0, sinLugar = 0;
  for (const t of transacciones) {
    if (!esGastoReal(t) || !vale(t.fecha)) continue;
    if (categoria && t.categoria !== categoria) continue;
    if (tieneUbicacion(t)) { conLugar += t.monto_cent; n++; } else if (t.lugar_id !== SIN_LUGAR) sinLugar++;
  }
  return { conLugar, n, sinLugar };
}

/** Categorías con gastos ubicados (para los filtros), de más a menos gasto. */
export function categoriasConLugar(transacciones, vale) {
  const m = new Map();
  for (const t of transacciones) {
    if (esGastoReal(t) && vale(t.fecha) && tieneUbicacion(t)) m.set(t.categoria, (m.get(t.categoria) || 0) + t.monto_cent);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** Frase sobre los lugares (HTML: los nombres vienen escapados por `esc`). puntos: de más a menos gasto. */
export function conclusionLugares(puntos, esc) {
  const top = puntos[0];
  if (!top?.lugar) return '';
  const de10 = top.total / puntos.reduce((s, p) => s + p.total, 0) * 10;
  return de10 > 9.99 ? `Todo lo que gastaste con lugar fue en ${esc(top.lugar.nombre)}.`
    : `De cada S/ 10 con lugar, S/ ${de10.toFixed(2)} se van en ${esc(top.lugar.nombre)}.`;
}

/* ---------- Gastos de antes, agrupados por lo que dicen ---------- */
const RELLENO = new Set(['compra', 'compras', 'pago', 'de', 'del', 'en', 'el', 'la', 'los', 'las', 'un', 'una', 'donde', 'por', 'para', 'con', 'y', 'mi', 'al', 'a']);
/** "Compras en Plaza Vea" y "Plaza Vea" son lo mismo. */
export function claveGasto(descripcion) {
  const palabras = normalizar(descripcion).split(/[^a-z0-9ñ]+/).filter(Boolean);
  return palabras.filter(p => !RELLENO.has(p)).join(' ') || palabras.join(' ');
}

/**
 * Gastos sin lugar que se repiten: [{ clave, nombre, categoria, movs, total, desde, hasta }], los de más gastos primero.
 * No salen los que la persona ya dijo que no tienen lugar.
 */
export function gruposSinLugar(transacciones) {
  const grupos = new Map(), descartadas = new Set();
  for (const t of transacciones) {
    if (!esGastoReal(t)) continue;
    const clave = claveGasto(t.descripcion);
    if (!clave) continue;
    if (t.lugar_id === SIN_LUGAR) descartadas.add(clave);
    else if (!tieneUbicacion(t)) grupos.set(clave, [...(grupos.get(clave) || []), t]);
  }
  const masUsado = (movs, campo) => {
    const n = new Map();
    for (const t of movs) n.set(t[campo], (n.get(t[campo]) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
  };
  return [...grupos.entries()].filter(([clave, movs]) => movs.length > 1 && !descartadas.has(clave)).map(([clave, movs]) => {
    movs.sort((a, b) => b.fecha.localeCompare(a.fecha));
    return { clave, movs, nombre: masUsado(movs, 'descripcion'), categoria: masUsado(movs, 'categoria'),
      total: movs.reduce((s, t) => s + t.monto_cent, 0), desde: movs.at(-1).fecha, hasta: movs[0].fecha };
  }).sort((a, b) => b.movs.length - a.movs.length || b.total - a.total);
}

/** Cuántos gastos tienen lugar, de los que pueden tenerlo. */
export function avanceLugares(transacciones) {
  const r = resumenUbicacion(transacciones, () => true);
  return { con: r.n, de: r.n + r.sinLugar };
}
