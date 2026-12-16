/* ============================================================
   "Elegir en el mapa": buscador de lugares + mapa con el pin al centro.
   · Abre donde estás; si no se sabe, en tu último lugar.
   · Buscar: primero tus lugares guardados, luego los de OpenStreetMap.
   · Si no aparece, se marca a mano y queda guardado con ese nombre.
   El elemento se crea una vez y se vuelve a colocar en el formulario,
   para no perder lo escrito ni el mapa cuando el formulario se redibuja.
   ============================================================ */

import { estado } from '../estado.js';
import { distancia, ultimoPunto } from '../lugares.js';
import { ubicacionActual, puedeUbicar, buscarLugares } from '../ubicacion.js';
import { crearMapa, marcarAqui, GOTA } from '../mapa-base.js';
import { esc, normalizar } from '../formato.js';
import { icono } from '../iconos.js';

export const metros = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
const r6 = n => Math.round(n * 1e6) / 1e6;

/**
 * punto(): punto actual del gasto, o null. estaAqui(): ese punto es donde está el teléfono. alElegir({ lat, lng, nombre, direccion }):
 * nombre es undefined cuando solo se eligió un punto, sin buscar.
 * antes: punto que se está cambiando; se marca con un círculo. guardados: false = no ofrecer tus lugares ya guardados.
 * Los lugares guardados se marcan con data-lugar y los atiende el campo.
 */
export function crearSelectorMapa({ punto, estaAqui = () => false, antes = null, guardados = true, alElegir }) {
  const s = {
    q: '', buscada: '', buscando: false, error: '',
    resultados: null,     // null = no se ha buscado; [] = nada en el mapa
    elegido: null,        // resultado elegido
    marcar: '',           // nombre que no se encontró y se marcará a mano
    aqui: null,           // dónde está el teléfono
    sinPermiso: false, ubicando: false,
  };
  let mapa = null, L = null, capaAqui = null, creando = null, movido = false, turno = 0;

  const el = document.createElement('div');
  el.className = 'sm';
  el.innerHTML = `
    <div class="sm-busca">
      ${icono.buscar(18)}
      <input type="search" maxlength="80" enterkeyhint="search" placeholder="Buscar lugar o dirección" aria-label="Buscar lugar o dirección" />
      <button type="button" data-sm="buscar" hidden>Buscar</button>
    </div>
    <div class="sm-arriba" aria-live="polite"></div>
    <div class="lc-mapa sm-mapa" hidden><div class="lc-mapa-div"></div>${antes ? `<span class="lc-mira gota" aria-hidden="true">${GOTA}</span>` : '<span class="lc-mira" aria-hidden="true">📍</span>'}</div>
    <div class="sm-abajo"></div>`;
  const $ = sel => el.querySelector(sel);
  const input = $('input'), cajaMapa = $('.sm-mapa');

  const referencia = () => s.aqui || punto() || ultimoPunto(estado.transacciones, estado.lugares);

  async function centrar(p, zoom) {
    if (!mapa) {
      creando ||= crearMapa($('.lc-mapa-div'), { centro: p, zoom });
      try { ({ mapa, L } = await creando); } catch (e) { creando = null; console.error(e); s.error = 'No se pudo cargar el mapa. Revisa tu conexión.'; pintar(); return; }
      if (antes) L.marker([antes.lat, antes.lng], { interactive: false, keyboard: false, zIndexOffset: -200,
        icon: L.divIcon({ className: 'mg-pin-caja', html: '<span class="lg-antes"><i></i>Antes</span>', iconSize: null }) }).addTo(mapa);
      mapa.on('dragstart', () => { movido = true; });
    }
    mapa.setView([p.lat, p.lng], zoom, { animate: false });
    if (s.aqui) { capaAqui?.remove(); capaAqui = marcarAqui(L, mapa, s.aqui); }
    pintar();
    // Si estaba oculto no tenía tamaño: ya visible, se mide y se centra otra vez
    mapa.invalidateSize({ animate: false });
    mapa.setView([p.lat, p.lng], zoom, { animate: false });
  }

  async function irAMiUbicacion(pedida) {
    s.ubicando = pedida; s.error = ''; if (pedida) pintar();
    try {
      s.aqui = await ubicacionActual({ timeout: 10000, maximumAge: 60000 });
      s.sinPermiso = false; s.ubicando = false;
      // Si ya movió el mapa o está buscando, no se le quita de donde está
      if (pedida || (!movido && !s.elegido && !s.marcar)) { s.elegido = pedida ? null : s.elegido; await centrar(s.aqui, 17); }
      else pintar();
    } catch (e) {
      s.ubicando = false;
      s.sinPermiso = e.message === 'sin-permiso';
      if (pedida) s.error = s.sinPermiso
        ? 'Falta el permiso de ubicación. Actívalo en Ajustes » Aplicaciones » Finanzas E&K » Permisos.'
        : 'No se pudo saber dónde estás. Revisa que la ubicación del celular esté encendida.';
      pintar();
    }
  }

  /** Cada vez que se abre */
  async function abrir() {
    const p = punto(), ultimo = ultimoPunto(estado.transacciones, estado.lugares);
    movido = false;
    if (p && estaAqui()) s.aqui = p;
    if (p) centrar(p, 17);
    else if (ultimo) centrar(ultimo, 15);
    pintar();
    if (!p && await puedeUbicar()) irAMiUbicacion(false);
  }

  async function buscar() {
    const q = s.q.trim();
    if (q.length < 2 || s.buscando) return;
    const mio = ++turno;
    Object.assign(s, { buscando: true, buscada: q, error: '', elegido: null, marcar: '', resultados: null });
    input.blur();
    pintar();
    try {
      const lista = await buscarLugares(q, referencia());
      if (mio !== turno) return;
      s.resultados = lista;
      if (!lista.length && !propios().length) s.marcar = q;
    } catch (e) {
      if (mio !== turno) return;
      s.error = navigator.onLine ? (e.message || 'No se pudo buscar.') : 'Sin conexión: no se puede buscar en el mapa.';
      if (propios().length) s.resultados = [];
    }
    s.buscando = false;
    pintar();
    if (s.marcar && !mapa) { const r = referencia(); if (r) centrar(r, 15); }
  }

  const propios = () => {
    const n = normalizar(s.buscada), ref = referencia();
    if (!n || !guardados) return [];
    return estado.lugares.filter(l => normalizar(l.nombre).includes(n))
      .map(l => ({ l, m: ref ? distancia(ref, l) : null })).sort((a, b) => (a.m ?? 0) - (b.m ?? 0)).slice(0, 5);
  };

  const fila = (attr, emo, nombre, sub, m) => `
    <button type="button" class="sm-fila" ${attr}>
      <span class="emo" aria-hidden="true">${esc(emo)}</span>
      <span class="medio"><span class="nom">${esc(nombre)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span>
      ${m !== null ? `<span class="dist">${metros(m)}</span>` : ''}
    </button>`;

  function pintar() {
    $('[data-sm="buscar"]').hidden = s.q.trim().length < 2;
    $('.sm-busca').classList.toggle('lleno', s.q.trim().length > 0);
    const ref = referencia();
    const enLista = s.resultados !== null && !s.elegido && !s.marcar;
    const error = s.error ? `<div class="sm-aviso error">${esc(s.error)}</div>` : '';
    let arriba = error, abajo = '';

    if (s.buscando) arriba = '<div class="sm-aviso">Buscando…</div>';
    else if (enLista) {
      const mios = propios();
      // Un lugar ya guardado no se repite abajo
      const repetido = r => mios.some(x => normalizar(x.l.nombre) === normalizar(r.nombre) && distancia(x.l, r) < 150);
      const otros = s.resultados.map((r, i) => ({ r, i, m: ref ? distancia(ref, r) : null })).filter(x => !repetido(x.r)).sort((a, b) => (a.m ?? 0) - (b.m ?? 0));
      arriba += `
        ${mios.length ? `<div class="sm-tit">TUS LUGARES</div><div class="sm-lista">${mios.map(x => fila(`data-lugar="${esc(x.l.id)}"`, x.l.icono || '📍', x.l.nombre, x.l.direccion || 'Guardado por ti', x.m)).join('')}</div>` : ''}
        ${otros.length ? `<div class="sm-tit">EN EL MAPA</div><div class="sm-lista">${otros.map(x => fila(`data-res="${x.i}"`, '📍', x.r.nombre || x.r.direccion, x.r.nombre ? x.r.direccion : '', x.m)).join('')}</div>` : ''}
        ${ref ? `<p class="sm-nota">Ordenados por cercanía a ${s.aqui ? 'donde estás' : punto() ? 'ese punto' : 'tu último lugar'}.</p>` : ''}
        <button type="button" class="lc-btn sm-ninguno" data-sm="ninguno">Ninguno es: marcarlo en el mapa</button>`;
    } else if (s.marcar) {
      arriba += `<div class="sm-noesta"><b>${s.resultados?.length || propios().length ? `Marca dónde queda “${esc(s.marcar)}”` : `No encontramos “${esc(s.marcar)}”`}</b><span>Mueve el mapa hasta ponerle el pin encima, o márcalo cuando estés ahí.</span></div>`;
      if (mapa) abajo = `<button type="button" class="btn btn-primario btn-bloque" data-sm="usar">${guardados ? `Guardar “${esc(s.marcar)}” aquí` : 'Usar este punto'}</button>`;
    } else if (s.elegido) {
      const e = s.elegido;
      abajo = `<div class="sm-lista">${fila('disabled', '📍', e.nombre || e.direccion, e.nombre ? e.direccion : '', ref ? distancia(ref, e) : null)}</div>
        <button type="button" class="btn btn-primario btn-bloque" data-sm="usar">Usar este lugar</button>`;
    } else if (mapa) {
      abajo = '<button type="button" class="btn btn-primario btn-bloque" data-sm="usar">Usar este punto</button>';
    }

    // Sin ningún sitio donde abrir: se pide la ubicación en vez de mostrar una ciudad cualquiera
    const hayMapa = !!mapa && !enLista && !s.buscando;
    if (!enLista && !s.buscando && !s.elegido) {
      const texto = s.ubicando ? 'Buscando dónde estás…' : mapa ? '◎ Usar mi ubicación' : 'Permitir ubicación';
      const boton = `<button type="button" class="btn btn-secundario btn-bloque" data-sm="aqui" ${s.ubicando ? 'disabled' : ''}>${texto}</button>`;
      if (mapa || creando) abajo = boton + abajo;
      else arriba += `<div class="sm-noesta"><b>Aún no sabemos dónde estás</b><span>Permite la ubicación para abrir el mapa ahí, o busca un lugar por su nombre.</span></div>${boton}`;
    }
    $('.sm-arriba').innerHTML = arriba;
    $('.sm-abajo').innerHTML = abajo;
    const antes = cajaMapa.hidden;
    cajaMapa.hidden = !(hayMapa || (creando && !mapa && !enLista && !s.buscando));
    if (antes && !cajaMapa.hidden) requestAnimationFrame(() => mapa?.invalidateSize({ animate: false }));
  }

  function usar() {
    if (!mapa) return;
    mapa.invalidateSize({ animate: false });
    const c = mapa.getCenter();
    const p = { lat: r6(c.lat), lng: r6(c.lng) };
    if (s.marcar) alElegir({ ...p, nombre: s.marcar, direccion: '' });
    else if (s.elegido) alElegir({ ...p, nombre: s.elegido.nombre, direccion: distancia(p, s.elegido) < 60 ? s.elegido.direccion : '' });
    else alElegir(p);
  }

  input.addEventListener('input', () => {
    s.q = input.value;
    // Al borrar la búsqueda se vuelve al mapa
    if (!s.q.trim()) { turno++; Object.assign(s, { buscada: '', buscando: false, resultados: null, elegido: null, marcar: '', error: '' }); }
    pintar();
  });
  // Enter busca; no debe enviar el formulario del gasto
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } });
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.res !== undefined) {
      const r = s.resultados[Number(b.dataset.res)];
      s.elegido = r; movido = false;
      input.value = s.q = r.nombre || r.direccion;
      centrar(r, 17);
    } else if (b.dataset.sm === 'buscar') buscar();
    else if (b.dataset.sm === 'aqui') irAMiUbicacion(true);
    else if (b.dataset.sm === 'usar') usar();
    else if (b.dataset.sm === 'ninguno') {
      s.marcar = s.buscada; pintar();
      const r = referencia();
      if (!mapa && r) centrar(r, 15);
    }
  });

  return {
    el, abrir,
    /** Tras volver a colocar el elemento en la página */
    recolocado() { requestAnimationFrame(() => mapa?.invalidateSize({ animate: false })); },
    cerrar() { mapa?.remove(); mapa = null; },
  };
}
