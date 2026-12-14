/* Ubicación del teléfono y dirección de un punto.
   La ubicación solo se pide al anotar un gasto o al tocar "Estás aquí";
   la app nunca la sigue en segundo plano. */

import { api } from './api.js';

/** Posición actual: { lat, lng, precision } (rechaza si no hay permiso o tarda). */
export function ubicacionActual({ timeout = 10000, maximumAge = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('Este teléfono no da su ubicación')); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: round6(p.coords.latitude), lng: round6(p.coords.longitude), precision: Math.round(p.coords.accuracy) }),
      e => reject(new Error(e.code === 1 ? 'sin-permiso' : 'No se pudo saber dónde estás')),
      { enableHighAccuracy: true, timeout, maximumAge });
  });
}
const round6 = n => Math.round(n * 1e6) / 1e6;

/** 'granted' | 'prompt' | 'denied' | 'desconocido' */
export async function permisoUbicacion() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; }
  catch { return 'desconocido'; }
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
