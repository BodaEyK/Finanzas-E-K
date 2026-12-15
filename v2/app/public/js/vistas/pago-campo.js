/* "¿Con qué pagaste?": efectivo o cuenta, o la tarjeta de crédito, y quién la usó.
   Lo usan el registro de un gasto y la revisión de una boleta.
   Si no hay ninguna tarjeta guardada, no aparece nada. */

import { estado } from '../estado.js';
import { cicloDe, limitePago } from '../tarjeta.js';
import { esc, fechaCorta, mesSolo } from '../formato.js';

export const tarjetasActivas = () => estado.tarjetas.filter(t => !t.archivado);
export const nombrePila = m => String(m?.nombre || '').trim().split(/\s+/)[0];

/**
 * inicial: { tarjeta_id, usado_por } · fecha: la del gasto
 * alCambiar(tarjeta|null) · alDolares: si viene, ofrece "¿Fue en dólares?"
 * Devuelve { hay, tarjeta(), valor(), error(), ponerFecha(f) }
 */
export function montarCampoPago(caja, { inicial = {}, fecha, alCambiar = () => {}, alDolares = null }) {
  // Una tarjeta que ya no se usa solo aparece si este gasto la tenía
  const tarjetas = estado.tarjetas.filter(t => !t.archivado || t.id === inicial.tarjeta_id);
  let elegida = tarjetas.find(t => t.id === inicial.tarjeta_id) || null;
  let quien = inicial.usado_por || estado.usuario?.email || '';
  let dia = fecha;
  const hay = tarjetas.length > 0;
  const api = {
    hay,
    tarjeta: () => elegida,
    valor: () => elegida ? { tarjeta_id: elegida.id, usado_por: quien } : { tarjeta_id: '', usado_por: '' },
    error: () => elegida && dia < elegida.desde
      ? `Con esta tarjeta empiezas a anotar el ${fechaCorta(elegida.desde)}. Lo comprado antes entra en el pago que anotas como siempre.` : '',
    ponerFecha: f => { dia = f; pintar(); },
  };
  if (!hay) { caja.innerHTML = ''; return api; }

  function pintar() {
    const chip = (attr, texto, si) => `<button type="button" class="chip" role="radio" ${attr} aria-checked="${si}">${esc(texto)}</button>`;
    const miembros = estado.miembros;
    const mal = api.error();
    const ciclo = elegida && cicloDe(elegida, dia);
    caja.innerHTML = `
      <div class="campo"><span class="etiqueta" id="pgCon">¿Con qué pagaste?</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgCon">
          ${chip('data-con=""', 'Efectivo o cuenta', !elegida)}
          ${tarjetas.map(t => chip(`data-con="${esc(t.id)}"`, tarjetas.length > 1 ? t.nombre : 'Tarjeta', t === elegida)).join('')}
        </div></div>
      ${elegida && miembros.length > 1 ? `
      <div class="campo"><span class="etiqueta" id="pgQuien">¿Quién la usó?</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgQuien">
          ${miembros.map(m => chip(`data-quien="${esc(m.email)}"`, nombrePila(m), m.email === quien)).join('')}
        </div></div>` : ''}
      ${!elegida ? '' : mal ? `<div class="aviso warn" role="status">${esc(mal)}</div>`
        : `<div class="aviso bien">Entra en el pago de <strong>${esc(mesSolo(ciclo))}</strong> (antes del ${Number(limitePago(elegida, ciclo).slice(8))}).</div>`}
      ${elegida && alDolares ? '<button type="button" class="btn-texto" data-dolares style="align-self:flex-start">¿Fue en dólares?</button>' : ''}`;
  }
  caja.classList.add('campo-pago');
  caja.addEventListener('click', e => {
    const con = e.target.closest('[data-con]'), q = e.target.closest('[data-quien]');
    if (e.target.closest('[data-dolares]')) { alDolares(); return; }
    if (con) {
      elegida = tarjetas.find(t => t.id === con.dataset.con) || null;
      pintar();
      alCambiar(elegida);
      caja.querySelector(`[data-con="${con.dataset.con}"]`)?.focus({ preventScroll: true });
    } else if (q) {
      quien = q.dataset.quien;
      pintar();
      caja.querySelector(`[data-quien="${CSS.escape(quien)}"]`)?.focus({ preventScroll: true });
    }
  });
  pintar();
  return api;
}
