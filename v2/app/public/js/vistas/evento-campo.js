/* Elegir evento tocando: los recientes, "Sin evento" o uno nuevo.
   Se usa al anotar un movimiento y al guardar una boleta. */

import { agruparEventos } from '../calculos.js';
import { estado } from '../estado.js';
import { esc } from '../formato.js';

const RECIENTES = 5;
const igual = (a, b) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');

/** caja: elemento donde se dibuja. Devuelve { valor() }. alCambiar(valor) es opcional. */
export function montarCampoEvento(caja, inicial = '', alCambiar = () => {}) {
  let elegido = inicial;
  let escribiendo = false;
  const nombres = agruparEventos(estado.transacciones, estado.eventos).map(e => e.nombre).slice(0, RECIENTES);
  if (inicial && !nombres.some(n => igual(n, inicial))) nombres.unshift(inicial);

  const pintar = () => {
    caja.innerHTML = `
      <div class="chips" role="radiogroup" aria-label="Evento">
        ${nombres.map(n => `<button type="button" class="chip" role="radio" data-ev="${esc(n)}" aria-checked="${!escribiendo && !!elegido && igual(n, elegido)}">${esc(n)}</button>`).join('')}
        <button type="button" class="chip" role="radio" data-ev="" aria-checked="${!escribiendo && !elegido}">Sin evento</button>
        <button type="button" class="chip ev-nuevo" data-ev-nuevo aria-expanded="${escribiendo}">+ Nuevo</button>
      </div>
      ${escribiendo ? `<input class="entrada" maxlength="60" aria-label="Nombre del evento nuevo" placeholder="Ej: Viaje a Cusco" value="${esc(elegido)}" />` : ''}`;
  };
  caja.classList.add('ev-campo');
  caja.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    escribiendo = 'evNuevo' in b.dataset;
    elegido = escribiendo ? '' : b.dataset.ev;
    pintar();
    if (escribiendo) caja.querySelector('input').focus();
    alCambiar(elegido);
  });
  caja.addEventListener('input', e => { elegido = e.target.value.trim().replace(/\s+/g, ' '); alCambiar(elegido); });
  // Enter en el nombre no debe enviar el formulario entero
  caja.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.blur(); } });
  pintar();
  return { valor: () => elegido };
}
