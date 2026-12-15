/* Componentes compartidos: avisos (toast) y hoja inferior (bottom sheet) */

import { icono } from './iconos.js';
import { esc } from './formato.js';

/* ---------- Avisos ---------- */
/** icono: HTML de confianza (de iconos.js) */
export function aviso(texto, { accion, alAccion, ms = 4500, icono: ico = '' } = {}) {
  const zona = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  if (ico) el.classList.add('con-icono');
  el.innerHTML = `${ico}<span>${esc(texto)}</span>${accion ? `<button type="button">${esc(accion)}</button>` : ''}`;
  const quitar = () => el.remove();
  if (accion) el.querySelector('button').addEventListener('click', () => { quitar(); alAccion && alAccion(); });
  zona.replaceChildren(el);
  setTimeout(quitar, ms);
}

/* ---------- Hoja inferior ----------
   Se abre empujando una entrada al historial: así el botón "atrás" de
   Android la cierra en lugar de salir de la app. */
let _abierta = null;

export function abrirHoja({ titulo, cuerpo, pie = '', alMontar, alCerrar }) {
  if (_abierta) cerrarHoja(true);
  const previoFoco = document.activeElement;

  const velo = document.createElement('div');
  velo.className = 'velo';
  const hoja = document.createElement('section');
  hoja.className = 'hoja';
  hoja.setAttribute('role', 'dialog');
  hoja.setAttribute('aria-modal', 'true');
  hoja.setAttribute('aria-labelledby', 'hoja-titulo');
  hoja.innerHTML = `
    <header class="hoja-cab">
      <h2 id="hoja-titulo">${esc(titulo)}</h2>
      <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${icono.cerrar()}</button>
    </header>
    <div class="hoja-cuerpo">${cuerpo}</div>
    ${pie ? `<footer class="hoja-pie">${pie}</footer>` : ''}`;

  document.body.append(velo, hoja);
  document.body.style.overflow = 'hidden';
  document.getElementById('app').setAttribute('inert', '');

  _abierta = { velo, hoja, alCerrar, previoFoco };
  history.pushState({ hoja: true }, '');

  velo.addEventListener('click', () => history.back());
  hoja.querySelector('[data-cerrar]').addEventListener('click', () => history.back());
  hoja.addEventListener('keydown', e => { if (e.key === 'Escape') history.back(); });

  requestAnimationFrame(() => { velo.classList.add('abierto'); hoja.classList.add('abierta'); });
  if (alMontar) alMontar(hoja);
  return hoja;
}

/** Cierra la hoja. Para cerrarla desde código usa cerrarHojaYVolver(). */
function cerrarHoja(inmediato = false) {
  if (!_abierta) return;
  const { velo, hoja, alCerrar, previoFoco } = _abierta;
  _abierta = null;
  document.body.style.overflow = '';
  document.getElementById('app').removeAttribute('inert');
  velo.classList.remove('abierto');
  hoja.classList.remove('abierta');
  const fin = () => { velo.remove(); hoja.remove(); };
  if (inmediato) fin(); else setTimeout(fin, 260);
  if (previoFoco && previoFoco.focus) previoFoco.focus({ preventScroll: true });
  if (alCerrar) alCerrar();
}

export function cerrarHojaYVolver() {
  if (_abierta) history.back();
}

export const hayHojaAbierta = () => !!_abierta;

window.addEventListener('popstate', () => { if (_abierta) cerrarHoja(); });

/* ---------- Botón ver / ocultar contraseña ---------- */
export function conOjo(input) {
  const envoltura = document.createElement('span');
  envoltura.className = 'campo-clave';
  input.replaceWith(envoltura);
  envoltura.appendChild(input);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-icono';
  btn.setAttribute('aria-controls', input.id);
  const pintar = visible => {
    btn.innerHTML = visible ? icono.ojoTachado() : icono.ojo();
    btn.setAttribute('aria-label', visible ? 'Ocultar' : 'Mostrar');
    btn.setAttribute('aria-pressed', String(visible));
  };
  pintar(false);
  btn.addEventListener('click', () => {
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    pintar(visible);
    input.focus({ preventScroll: true });
  });
  envoltura.appendChild(btn);
  input.form?.addEventListener('reset', () => { input.type = 'password'; pintar(false); });
}
