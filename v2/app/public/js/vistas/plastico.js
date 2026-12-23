/* Dibujo de las tarjetas y logos de las cuentas.
   Se ve igual en claro y oscuro. Nunca lleva el número completo: solo los
   últimos 4 si la persona los escribió. */

import { esc } from '../formato.js';
import { icono } from '../iconos.js';
import { BANCOS } from '../cuentas.js';

export const DISENOS = [['azul', 'Azul'], ['blanco', 'Blanco'], ['verde', 'Verde'], ['terracota', 'Terracota'], ['noche', 'Noche'], ['grafito', 'Grafito']];
const disenoDe = x => DISENOS.some(([k]) => k === x.diseno) ? x.diseno : (DISENOS.some(([k]) => k === x.color) ? x.color : 'azul');

export const miniPlastico = x => `<span class="plastico mini ${disenoDe(x)}" aria-hidden="true"></span>`;

const marcaDe = (nombre, banco) => /master/i.test(nombre) ? 'mastercard' : /visa/i.test(nombre) ? 'VISA' : /amex|american/i.test(nombre) ? 'AMEX' : (BANCOS[banco] && banco !== 'otro' ? BANCOS[banco] : '');
const CHIP = '<svg class="pl-chip" width="36" height="28" viewBox="0 0 36 28" aria-hidden="true"><rect x=".5" y=".5" width="35" height="27" rx="5" fill="#DDE0E3" stroke="#8E959B"/><path d="M0 9.5h11M0 18.5h11M25 9.5h11M25 18.5h11M11 1v26M25 1v26" stroke="#8E959B" fill="none"/></svg>';
const FONDO = '<svg class="pl-fondo" viewBox="0 0 60 60" width="62" height="62" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M8 0h52v52a8 8 0 0 1-8 8H0V8a8 8 0 0 1 8-8zM14 17v32l32-6V11z"/></svg>';

/**
 * tarjeta: { nombre, banco, termina, diseno, color } · debito: lleva chip y la palabra "Débito"
 * etiqueta, monto, pie: textos · pct: 0–100 para la barra (solo crédito)
 */
export function htmlPlastico(tarjeta, { debito = false, etiqueta, monto, pie = '', pct = null }) {
  const marca = marcaDe(tarjeta.nombre, tarjeta.banco);
  return `
    <section class="plastico ${disenoDe(tarjeta)}" aria-label="${esc(tarjeta.nombre)}">
      ${debito ? '' : FONDO}
      <div class="pl-cab">
        <div><h2>${esc(tarjeta.nombre)}</h2>${tarjeta.termina ? `<p class="pl-num"><span aria-hidden="true">•••• </span><span class="solo-lector">termina en </span>${esc(tarjeta.termina)}</p>` : ''}</div>
        <div class="pl-marca">${marca ? `<span class="${marca === 'VISA' ? 'visa' : 'otra'}">${esc(marca)}</span>` : ''}${debito ? '<small>Débito</small>' : ''}</div>
      </div>
      ${debito ? CHIP : ''}
      <div>
        <p class="pl-et">${esc(etiqueta)}</p>
        <p class="pl-monto">${monto}</p>
        ${pct === null ? '' : `<div class="pl-barra"><span style="width:${pct}%"></span></div>`}
        ${pie ? `<p class="pl-pie">${esc(pie)}</p>` : ''}
      </div>
    </section>`;
}

/** Elegir el diseño. Leer con `disenoElegido`. */
export const htmlDisenos = actual => `
  <div class="campo"><span class="etiqueta" id="plColorE">Color</span>
    <div class="pl-colores" id="plColor" role="radiogroup" aria-labelledby="plColorE">${DISENOS.map(([k, n]) => `
      <button type="button" role="radio" data-diseno="${k}" aria-checked="${k === actual}"><span class="marco"><span class="plastico mini ${k}" aria-hidden="true"></span></span>${n}</button>`).join('')}</div></div>`;
export const ponerDiseno = (raiz, k) => raiz.querySelectorAll('#plColor [data-diseno]').forEach(x => x.setAttribute('aria-checked', String(x.dataset.diseno === k)));
export const disenoElegido = raiz => raiz.querySelector('#plColor [aria-checked="true"]')?.dataset.diseno || 'azul';

/* ---------- Logos (una letra: no se usan los logos de los bancos) ---------- */
const LOGOS = {
  yape: ['Y', '#742284'], sip: ['S', '#00A3B4'], plin: ['P', '#00A9C5'], interbank: ['i', '#00A94F'],
  bcp: ['B', '#0033A0'], bbva: ['B', '#072146'], scotiabank: ['S', '#C8102E'],
};
export const logoLetra = (letra, color) => `<span class="logo-l" style="background:${color}" aria-hidden="true">${esc(letra)}</span>`;
export const logoApp = app => LOGOS[app] ? logoLetra(...LOGOS[app]) : logoLetra('?', '#5B6472');
export const colorCuenta = c => c.clase === 'efectivo' ? 'var(--ingreso)' : c.alcancia && c.tarjeta_de ? '#C2476B' : c.tarjeta_de && !c.tarjeta ? '#1B2C6E' : c.banco === 'interbank' ? '#00A545' : (LOGOS[c.banco]?.[1] || '#5B6472');
export const logoEfectivo = () => `<span class="logo-l claro" aria-hidden="true">${icono.efectivo(19)}</span>`;
export function logoCuenta(c) {
  if (c.alcancia && c.tarjeta_de) return `<span class="logo-l rosa" aria-hidden="true">${icono.cerdito(19)}</span>`;
  if (c.clase === 'efectivo') return logoEfectivo();
  return logoLetra(LOGOS[c.banco]?.[0] || c.nombre.charAt(0).toUpperCase(), colorCuenta(c));
}
