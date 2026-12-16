/* Crear y renombrar lugares del mapa de gastos (con los datos de la app). */

import { estado, guardarNegocio, guardarJuntos } from './estado.js';
import { distancia, tieneUbicacion, RADIO_LUGAR } from './lugares.js';

/** Guarda un lugar nuevo y le asigna los gastos sin lugar que están a pocos metros. */
export async function crearLugar({ nombre, icono = '', lat, lng, direccion = '', referencia = '' }) {
  const lugar = await guardarNegocio('lugares', {
    nombre: nombre.trim().replace(/\s+/g, ' ').slice(0, 60), icono, lat, lng, direccion: direccion.slice(0, 120), referencia: referencia.trim().replace(/\s+/g, ' ').slice(0, 120),
  });
  const cerca = estado.transacciones.filter(t =>
    t.tipo === 'Gasto' && tieneUbicacion(t) && !estado.lugares.some(l => l.id === t.lugar_id) && distancia(t, lugar) <= RADIO_LUGAR);
  if (cerca.length) await guardarJuntos(cerca.map(t => ({ tabla: 'transacciones', datos: { id: t.id, lugar_id: lugar.id } })));
  return lugar;
}

/** Cambia nombre o ícono de un lugar ya guardado. */
export function editarLugar(lugar, cambios) {
  return guardarNegocio('lugares', { ...lugar, ...cambios });
}

/** "PLAZA VEA HIPER" → "Plaza Vea Hiper" (para nombres sacados de una boleta) */
export function nombreBonito(t) {
  return (t || '').toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/(^|[\s(-])([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(S\.?a\.?c?\.?|E\.?i\.?r\.?l\.?)$/i, m => m.toUpperCase());
}
