/* Piezas comunes de las pantallas de un negocio. */

import { esc } from '../formato.js';
import { icono } from '../iconos.js';

/** Enlace a una pantalla del negocio: #/negocios?id=…&ver=…&c=… */
export function rutaNegocio(negocioId, ver = '', extra = {}) {
  const p = new URLSearchParams({ id: negocioId });
  if (ver) p.set('ver', ver);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return '#/negocios?' + p.toString();
}

/** Parámetros de la ruta actual del negocio. */
export function paramsNegocio() {
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  return { id: p.get('id') || '', ver: p.get('ver') || '', c: p.get('c') || '' };
}

/** "‹ Volver" + título de la pantalla. */
export function cabecera(volverTexto, volverHref, titulo, extra = '') {
  return `
    <div class="neg-cab">
      <a href="${esc(volverHref)}" class="volver">${icono.izq(18)}${esc(volverTexto)}</a>
      <div class="neg-cab-fila"><h2 class="negocio-titulo">${esc(titulo)}</h2>${extra}</div>
    </div>`;
}

export const MEDIOS = { yape: 'Yape/Plin', efectivo: 'Efectivo' };
export const TIPOS_AJUSTE = {
  abono: { nombre: 'Abono', ayuda: 'El cliente paga parte (o todo) de lo que debe.' },
  le_debo: { nombre: 'Le debo', ayuda: 'Vuelto pendiente o pago adelantado: queda a favor del cliente.' },
  le_devolvi: { nombre: 'Le devolví', ayuda: 'Le entregaste un vuelto o saldo que le debías.' },
};

export const inicial = nombre => esc((nombre || '?').trim().charAt(0).toUpperCase());

/** "debe S/ 1.00" / "tiene S/ 0.50 a favor" / "al día" */
export function describirSaldo(saldo, soles) {
  if (saldo > 0) return `te debe ${soles(saldo)}`;
  if (saldo < 0) return `tiene ${soles(-saldo)} a favor`;
  return 'está al día';
}
