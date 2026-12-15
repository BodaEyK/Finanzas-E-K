/* Ubicación del teléfono y dirección de un punto.
   La ubicación solo se pide al anotar un gasto o al tocar "Estás aquí";
   la app nunca la sigue en segundo plano. */

import { api } from './api.js';

/** Una lectura del teléfono. precisa: GPS (lento bajo techo); si no, wifi y antenas (rápida). */
function leer(precisa, timeout, maximumAge) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: round6(p.coords.latitude), lng: round6(p.coords.longitude), precision: Math.round(p.coords.accuracy) }),
      e => reject(new Error(e.code === 1 ? 'sin-permiso' : 'No se pudo saber dónde estás')),
      { enableHighAccuracy: precisa, timeout, maximumAge });
  });
}

/** Cuánto más se espera al GPS cuando ya llegó la ubicación rápida */
const ESPERA_GPS = 4000;

/**
 * Posición actual: { lat, lng, precision } (rechaza si no hay permiso o tarda).
 * Se piden la rápida y la precisa a la vez: recién encendido o bajo techo el
 * GPS puede tardar más de 10 s, y entonces vale la rápida.
 */
export async function ubicacionActual({ timeout = 10000, maximumAge = 60000 } = {}) {
  if (!('geolocation' in navigator)) throw new Error('Este teléfono no da su ubicación');
  const precisa = leer(true, timeout, maximumAge);
  const rapida = leer(false, timeout, maximumAge);
  precisa.catch(() => {}); rapida.catch(() => {});
  try {
    const conEspera = rapida.then(r => Promise.race([
      precisa.catch(() => r),
      new Promise(res => setTimeout(() => res(r), ESPERA_GPS)),
    ]));
    const u = await Promise.any([precisa, conEspera]);
    recordar(true);
    return u;
  } catch (e) {
    const sinPermiso = (e.errors || []).some(x => x.message === 'sin-permiso');
    if (sinPermiso) recordar(false);
    throw new Error(sinPermiso ? 'sin-permiso' : 'No se pudo saber dónde estás');
  }
}
const round6 = n => Math.round(n * 1e6) / 1e6;

/** 'granted' | 'prompt' | 'denied' | 'desconocido' */
export async function permisoUbicacion() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; }
  catch { return 'desconocido'; }
}

/* Dentro de la app Android, permissions.query no es confiable: se recuerda
   si la última vez sí se pudo ubicar el teléfono. */
const CLAVE = 'ek-ubicacion';
function recordar(ok) {
  try { if (ok) localStorage.setItem(CLAVE, '1'); else localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
}
/** ¿Se puede pedir la ubicación sin que salga la pregunta de permiso? */
export async function puedeUbicar() {
  if (await permisoUbicacion() === 'granted') return true;
  try { return localStorage.getItem(CLAVE) === '1'; } catch { return false; }
}

/** Busca lugares por nombre o dirección: [{ nombre, direccion, lat, lng }]. Lanza si falla. */
export async function buscarLugares(q, cerca = null) {
  const p = new URLSearchParams({ q });
  if (cerca) { p.set('lat', cerca.lat.toFixed(2)); p.set('lng', cerca.lng.toFixed(2)); }
  return (await api(`/api/buscar-lugar?${p}`)).resultados || [];
}

/* Nombre y dirección de un punto (los pide el servidor a OpenStreetMap) */
const memoria = new Map();
export async function buscarDireccion(lat, lng) {
  const clave = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (memoria.has(clave)) return memoria.get(clave);
  if (!navigator.onLine) return { nombre: '', direccion: '' };
  try {
    const d = await api(`/api/direccion?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`);
    const r = { nombre: d.nombre || '', direccion: d.direccion || '' };
    memoria.set(clave, r);
    return r;
  } catch {
    return { nombre: '', direccion: '' };
  }
}

/* Ubicación pedida por adelantado (ej. al abrir el escáner de boletas),
   para tenerla lista al guardar sin hacer esperar. */
let _adelantada = null;
export function adelantarUbicacion() {
  _adelantada = ubicacionActual({ timeout: 15000, maximumAge: 60000 }).catch(() => null);
}
/** La ubicación adelantada (o null si no llegó en `espera` ms). */
export async function ubicacionAdelantada(espera = 3000) {
  if (!_adelantada) return null;
  const r = await Promise.race([_adelantada, new Promise(res => setTimeout(() => res(null), espera))]);
  _adelantada = null;
  return r;
}
