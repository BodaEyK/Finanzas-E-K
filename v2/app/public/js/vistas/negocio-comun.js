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

/** Etiqueta del fiado de una venta: "fiado", "fiado · falta S/ x" o "✓ fiado · pagado". */
export function etiquetaFiado(v, falta, soles) {
  if (!v.fiado_cent) return '';
  if (falta === 0) return `<span class="fiado-pagado">${icono.check(12)}fiado · pagado</span>`;
  if (falta != null && falta < v.fiado_cent) return `<span class="c-ahorro">fiado · falta ${soles(falta)}</span>`;
  return `<span class="c-ahorro">fiado${v.pagado_cent || v.saldo_cent ? ' ' + soles(v.fiado_cent) : ''}</span>`;
}

export const inicial = nombre => esc((nombre || '?').trim().charAt(0).toUpperCase());

/** "debe S/ 1.00" / "tiene S/ 0.50 a favor" / "al día" */
export function describirSaldo(saldo, soles) {
  if (saldo > 0) return `te debe ${soles(saldo)}`;
  if (saldo < 0) return `tiene ${soles(-saldo)} a favor`;
  return 'está al día';
}

/* ---------- Búsqueda y filtros ----------
   La cabecera con el buscador se monta una sola vez por pantalla; cuando
   cambian los datos (o se escribe) solo se repinta la lista, así no se
   pierde lo que se está escribiendo ni se cierra el teclado. */

/** true si hay que montar la pantalla de nuevo (otra pantalla u otro negocio). */
export const hayQueMontar = (cont, clave) => cont.firstElementChild?.dataset.vista !== clave;

export const htmlBuscador = (id, placeholder, valor = '') => `
  <div class="buscador">
    ${icono.buscar(18)}
    <label for="${id}" class="sr-only">${esc(placeholder)}</label>
    <input id="${id}" class="entrada" type="search" autocomplete="off" enterkeyhint="search" placeholder="${esc(placeholder)}" value="${esc(valor)}" />
  </div>`;

/** Fila de chips de filtro. opciones: [[valor, texto], …] */
export const htmlFiltros = (etiqueta, opciones, actual) => `
  <div class="chips desliza filtros" role="radiogroup" aria-label="${esc(etiqueta)}">
    ${opciones.map(([v, t]) => `<button type="button" class="chip" role="radio" data-filtro="${esc(v)}" aria-checked="${v === actual}">${esc(t)}</button>`).join('')}
  </div>`;

/** Conecta buscador y chips de una pantalla a un objeto de filtro { texto, opcion }. */
export function conectarFiltros(raiz, idBuscador, filtro, pintar) {
  let espera;
  raiz.querySelector('#' + idBuscador)?.addEventListener('input', e => {
    clearTimeout(espera);
    espera = setTimeout(() => { filtro.texto = e.target.value; pintar(); }, 120);
  });
  raiz.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => {
    filtro.opcion = b.dataset.filtro;
    raiz.querySelectorAll('[data-filtro]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    pintar();
  }));
}

/* ---------- Opción única (segmento) en formularios ---------- */
/** Botones de opción única: [[valor, texto]]. Leer con `valorSegmento`. */
export function htmlSegmento(id, etiqueta, opciones, actual) {
  return `<div class="segmento" id="${id}" role="radiogroup" aria-label="${esc(etiqueta)}">
    ${opciones.map(([v, n]) => `<button type="button" role="radio" data-v="${esc(v)}" aria-checked="${v === actual}">${esc(n)}</button>`).join('')}</div>`;
}
export function conectarSegmento(raiz, id, alCambiar = () => {}) {
  const seg = raiz.querySelector('#' + id);
  seg?.addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    seg.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    alCambiar(b.dataset.v);
  });
}
export const valorSegmento = (raiz, id) => raiz.querySelector(`#${id} [aria-checked="true"]`)?.dataset.v ?? '';
