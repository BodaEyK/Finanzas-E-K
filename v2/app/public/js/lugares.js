/* ============================================================
   Mapa de gastos: cálculos (sin pantalla)

   Un gasto tiene lugar si guarda lat/lng. Si además está cerca de un
   lugar con nombre ("Plaza Vea"), se agrupa con él; si no, se agrupa
   con los gastos que están a pocos metros (punto "sin nombre").
   ============================================================ */

import { CATEGORIA_AHORRO } from './categorias.js';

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
export const ICONOS_LUGAR = ['🛒', '🥖', '🍗', '🍔', '☕', '💊', '🏥', '🚕', '⛽', '🏠', '🏪', '👕', '📚', '🎬', '🎁', '🍼', '💡', '📦'];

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

/**
 * Puntos del mapa de un mes: [{ clave, lugar|null, lat, lng, total, movs, categorias }]
 * movs: gastos del punto (más recientes primero). categoria: filtra (o '' = todas).
 */
export function puntosDelMes(transacciones, lugares, mes, categoria = '') {
  const porId = new Map(lugares.map(l => [l.id, l]));
  const grupos = new Map();
  for (const t of transacciones) {
    if (!esGastoReal(t) || !t.fecha.startsWith(mes) || !tieneUbicacion(t)) continue;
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

/** Resumen del mes: con lugar (total y cantidad) y cuántos gastos no tienen lugar. */
export function resumenUbicacion(transacciones, mes, categoria = '') {
  let conLugar = 0, n = 0, sinLugar = 0;
  for (const t of transacciones) {
    if (!esGastoReal(t) || !t.fecha.startsWith(mes)) continue;
    if (categoria && t.categoria !== categoria) continue;
    if (tieneUbicacion(t)) { conLugar += t.monto_cent; n++; } else sinLugar++;
  }
  return { conLugar, n, sinLugar };
}

/** Categorías con gastos ubicados en el mes (para los filtros), de más a menos gasto. */
export function categoriasConLugar(transacciones, mes) {
  const m = new Map();
  for (const t of transacciones) {
    if (esGastoReal(t) && t.fecha.startsWith(mes) && tieneUbicacion(t)) m.set(t.categoria, (m.get(t.categoria) || 0) + t.monto_cent);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** Frase sobre los lugares (HTML: los nombres vienen escapados por `esc`). */
export function conclusionLugares(puntos, esc) {
  const conNombre = puntos.filter(p => p.lugar);
  if (!conNombre.length) return '';
  const total = puntos.reduce((s, p) => s + p.total, 0);
  const top = conNombre[0];
  const pct = Math.round(top.total / total * 100);
  const partes = [];
  if (pct >= 45 && pct <= 55) partes.push(`La mitad de lo que gastaste con lugar fue en <b>${esc(top.lugar.nombre)}</b>.`);
  else if (pct > 55) partes.push(`La mayor parte de lo que gastaste con lugar (${pct}%) fue en <b>${esc(top.lugar.nombre)}</b>.`);
  else partes.push(`Donde más gastaste fue en <b>${esc(top.lugar.nombre)}</b> (${pct}%).`);
  // El lugar al que más vas pero donde gastas poco cada vez
  const seguido = [...conNombre].sort((a, b) => b.movs.length - a.movs.length)[0];
  if (seguido && seguido !== top && seguido.movs.length >= 4 && seguido.total / seguido.movs.length < top.total / top.movs.length / 2) {
    partes.push(`Vas a <b>${esc(seguido.lugar.nombre)}</b> seguido pero gastas poco cada vez.`);
  }
  return partes.join(' ');
}
