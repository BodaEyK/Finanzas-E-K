/* Versión de la app: avisa cuando hay una nueva, la instala y dice cuál tienes.
   Los datos de cada versión (número, fecha y novedades) los da su service worker. */

import { esc, mesCorto } from './formato.js';
import { aviso, hayHojaAbierta } from './ui.js';
import { icono } from './iconos.js';

const CLAVE = 'fek_version';
let _reg = null;
let _nueva = null;        // { worker, version, fecha, novedades }
let _despues = false;     // tocó "Después": queda solo el punto
let _pedida = false;      // tocó "Actualizar": recargar sin esperar
let _actual = null;

const recordar = v => { try { localStorage.setItem(CLAVE, v); } catch { /* sin almacenamiento */ } };
const recordada = () => { try { return localStorage.getItem(CLAVE); } catch { return null; } };

/** Pregunta a un service worker qué versión es. null si no contesta. */
function datosDe(worker) {
  return new Promise(res => {
    if (!worker) return res(null);
    const canal = new MessageChannel();
    const t = setTimeout(() => res(null), 3000);
    canal.port1.onmessage = e => { clearTimeout(t); res(e.data); };
    worker.postMessage('version', [canal.port2]);
  });
}

export const versionNueva = () => _nueva;
export const versionActual = () => _actual;
/** '2026-12-15' → '15 dic 2026' */
export const fechaVersion = v => `${Number(v.fecha.slice(8))} ${mesCorto(v.fecha.slice(0, 7))} ${v.fecha.slice(0, 4)}`;

/* ---------- Aviso fijo ---------- */
function pintar() {
  document.getElementById('btnCuenta')?.classList.toggle('con-punto', !!_nueva && _despues);
  let el = document.getElementById('avisoVersion');
  if (!_nueva || _despues) {
    el?.remove();
    document.documentElement.style.removeProperty('--alto-version');
    return;
  }
  if (!el) {
    el = document.createElement('section');
    el.id = 'avisoVersion';
    el.className = 'aviso-version';
    el.setAttribute('role', 'status');
    document.body.append(el);
    // Los demás mensajes salen encima, no en su lugar (mide 0 mientras hay una hoja abierta)
    new ResizeObserver(() => {
      const alto = el.offsetHeight;
      document.documentElement.style.setProperty('--alto-version', alto ? `${alto + 10}px` : '0px');
    }).observe(el);
    el.addEventListener('click', e => {
      if (e.target.closest('[data-actualizar]')) actualizar();
      else if (e.target.closest('[data-despues]')) { _despues = true; pintar(); }
    });
  }
  el.innerHTML = `
    <div class="av-txt">${icono.descarga(20)}<div><strong>Hay una versión nueva</strong>
      <p>${_nueva.novedades ? esc(_nueva.novedades) + '. ' : ''}Tarda unos segundos.</p></div></div>
    <div class="av-botones"><button type="button" class="si" data-actualizar>Actualizar</button>
      <button type="button" class="no" data-despues>Después</button></div>`;
}
/** El marco se vuelve a montar al entrar: hay que poner el punto otra vez. */
export const pintarVersion = pintar;

export function actualizar() {
  if (!_nueva) return;
  _pedida = true;
  document.querySelectorAll('[data-actualizar]').forEach(b => { b.disabled = true; b.textContent = 'Actualizando…'; });
  _nueva.worker.postMessage('activar');
  // Si el celular no avisa del cambio, se recarga igual
  setTimeout(() => location.reload(), 8000);
}

async function ofrecer(worker) {
  _nueva = { version: '', fecha: '', novedades: '', ...(await datosDe(worker)), worker };
  pintar();
}

/** Espera a que termine de instalarse. true si quedó lista. */
const instalada = w => new Promise(res => {
  const ver = () => { if (w.state === 'installed') res(true); else if (w.state === 'activated' || w.state === 'redundant') res(w.state === 'activated'); };
  w.addEventListener('statechange', ver);
  ver();
});

/** Busca ahora: 'nueva' | 'aldia' | 'error' */
export async function buscarVersion() {
  if (!_reg) return 'error';
  try {
    await _reg.update();
    const w = _reg.installing;
    if (w && !(await instalada(w))) return 'error';
    if (_reg.waiting) { await ofrecer(_reg.waiting); return 'nueva'; }
    return 'aldia';
  } catch { return 'error'; }
}

export function iniciarVersion() {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  const habia = !!sw.controller;
  sw.register('/sw.js').then(async reg => {
    _reg = reg;
    if (reg.waiting && sw.controller) ofrecer(reg.waiting);
    reg.addEventListener('updatefound', async () => {
      const w = reg.installing;
      if (w && sw.controller && await instalada(w) && w.state === 'installed') { _despues = false; ofrecer(w); }
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    _actual = await datosDe(sw.controller || (await sw.ready).active);
    if (!_actual) return;
    if (recordada() && recordada() !== _actual.version) aviso('Ya tienes la versión nueva', { icono: icono.check(18), ms: 6000 });
    recordar(_actual.version);
  }).catch(err => console.warn('SW:', err));

  let recargando = false;
  sw.addEventListener('controllerchange', () => {
    if (recargando || (!habia && !_pedida)) return;   // la primera instalación no necesita recargar
    recargando = true;
    // Si la versión cambió sin pedirlo (otra ventana), no se pierde lo que se está escribiendo
    const ocupado = () => hayHojaAbierta() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    const probar = () => { if (_pedida || !ocupado()) location.reload(); else setTimeout(probar, 1000); };
    probar();
  });
}
