/* ============================================================
   Recorrido de un viaje: origen, paradas y destino.
   · montarPuntos: elegir los lugares (lo usan el viaje y "Nueva ruta").
   · montarCampoViaje: el recorrido de un pasaje en el formulario, con
     el monto de cada tramo y su mapa.
   ============================================================ */

import { estado } from '../estado.js';
import { MEDIOS, MAX_PUNTOS, repartir, escribirViaje, nombreRuta, ordenarRutas, resumenViajes } from '../rutas.js';
import { crearLugar } from '../lugar-acciones.js';
import { crearMapa } from '../mapa-base.js';
import { buscarDireccion } from '../ubicacion.js';
import { soles, aCentimos, centimosATexto, esc, hoyISO } from '../formato.js';
import { icono } from '../iconos.js';
import { crearSelectorMapa } from './lugar-mapa.js';
import { montarViajeNuevo } from './origen-viaje.js';

const lugarDe = id => estado.lugares.find(l => l.id === id) || null;
const VISIBLES = 8, RUTAS_VISIBLES = 3;

/** Fila de una ruta, igual en todas las pantallas. der: texto de la derecha. */
export const filaRuta = (r, { attr = '', meta, der, sel = false } = {}) => `
  <button type="button" class="rt-fila${sel ? ' sel' : ''}" ${attr}><span class="emo" aria-hidden="true">${MEDIOS[r.medio].emoji}</span>
    <span class="izq"><span class="t">${esc(nombreRuta(r.puntos, estado.lugares))}</span><span class="d">${esc(meta ?? (MEDIOS[r.medio].nombre + (r.puntos.length > 2 ? ` · ${r.puntos.length - 1} tramos` : '')))}</span></span>
    <strong>${der ?? soles(r.precio_cent)}</strong></button>`;

/** "En qué viajas" */
export const chipsMedio = medio => Object.entries(MEDIOS).map(([id, m]) =>
  `<button type="button" class="chip" role="radio" data-medio="${id}" aria-checked="${id === medio}">${m.emoji} ${m.nombre}</button>`).join('');

/** Los lugares más usados en viajes primero. */
export function lugaresOrdenados() {
  const n = new Map();
  for (const r of resumenViajes(estado.transacciones, () => true).rutas) for (const p of r.puntos) n.set(p, (n.get(p) || 0) + r.veces);
  for (const r of estado.rutas) for (const p of r.puntos) n.set(p, (n.get(p) || 0) + 1);
  return [...estado.lugares].sort((a, b) => (n.get(b.id) || 0) - (n.get(a.id) || 0) || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Elegir un lugar guardado o crear uno nuevo, dentro de `caja`. */
export function montarElegir(caja, { excluir = [], alElegir }) {
  const lista = lugaresOrdenados().filter(l => !excluir.includes(l.id));
  let todos = false, selector = null, nuevo = null;
  const pintar = () => {
    if (nuevo) {
      caja.innerHTML = `
        <div class="campo"><label for="vcNombre">Nombre del lugar</label><input id="vcNombre" class="entrada" maxlength="60" placeholder="Ej: Oficina" value="${esc(nuevo.nombre)}" /></div>
        <div class="campo"><label for="vcRef">Referencia <span class="ayuda">(opcional)</span></label><input id="vcRef" class="entrada" maxlength="120" placeholder="Ej: al costado de la botica" /></div>
        <div class="error-campo" data-err aria-live="polite"></div>
        <button type="button" class="btn btn-secundario btn-bloque" data-guardar>Guardar lugar</button>`;
      return;
    }
    const xs = todos ? lista : lista.slice(0, VISIBLES);
    caja.innerHTML = `
      ${xs.length ? `<div class="lc-lista">${xs.map(l => `
        <button type="button" class="lc-fila" data-lugar="${esc(l.id)}"><span class="emo" aria-hidden="true">${esc(l.icono || '📍')}</span><span class="nom">${esc(l.nombre)}</span></button>`).join('')}</div>` : ''}
      ${lista.length > xs.length ? `<button type="button" class="lc-chip ancho" data-mas>Ver los ${lista.length} lugares</button>` : ''}
      ${selector ? '<div data-sitio></div>' : '<button type="button" class="lc-chip ancho" data-mapa>🗺️ Lugar nuevo</button>'}`;
    if (selector) caja.querySelector('[data-sitio]').replaceWith(selector.el);
  };
  const cerrar = () => { selector?.cerrar(); selector = null; };
  caja.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lugar) { cerrar(); alElegir(b.dataset.lugar); }
    else if (b.hasAttribute('data-mas')) { todos = true; pintar(); }
    else if (b.hasAttribute('data-mapa')) {
      selector = crearSelectorMapa({ punto: () => null, alElegir: p => {
        cerrar();
        nuevo = { lat: p.lat, lng: p.lng, nombre: p.nombre || '', direccion: p.direccion || '' };
        pintar();
        caja.querySelector('#vcNombre').focus();
        if (!nuevo.direccion) buscarDireccion(p.lat, p.lng).then(d => { if (d?.direccion) nuevo.direccion = d.direccion; }).catch(() => {});
      } });
      pintar(); selector.abrir();
    } else if (b.hasAttribute('data-guardar')) {
      const err = caja.querySelector('[data-err]');
      const nombre = caja.querySelector('#vcNombre').value.trim(), referencia = caja.querySelector('#vcRef').value.trim();
      if (!nombre) { err.textContent = 'Escribe un nombre'; return; }
      b.disabled = true;
      try { alElegir((await crearLugar({ ...nuevo, nombre, referencia, icono: '📍' })).id); }
      catch (x) { console.error(x); err.textContent = 'No se pudo guardar el lugar'; b.disabled = false; }
    }
  };
  // Enter en el nombre no debe enviar el formulario del gasto
  caja.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('#vcNombre, #vcRef')) { e.preventDefault(); caja.querySelector('[data-guardar]')?.click(); } };
  pintar();
  return { cerrar };
}

/**
 * Origen, paradas y destino. v.puntos: ids ('' = por elegir); se modifica aquí mismo.
 * lineal: con puntos unidos y tramo(i) entre ellos; si no, como campos "Desde" y "Hasta".
 */
export function montarPuntos(caja, v, { lineal = false, tramo = () => '', alCambiar = () => {} } = {}) {
  let abierto = -1, elegir = null;
  const pintar = () => {
    const n = v.puntos.length;
    elegir?.cerrar(); elegir = null;
    caja.innerHTML = v.puntos.map((id, i) => {
      const l = lugarDe(id), rol = i === 0 ? (lineal ? 'Origen' : 'Desde') : i === n - 1 ? (lineal ? 'Destino' : 'Hasta') : 'Parada';
      const quitar = i > 0 && i < n - 1 ? `<button type="button" class="btn-icono" data-quitar="${i}" aria-label="Quitar esta parada">${icono.cerrar(16)}</button>` : '';
      const panel = abierto === i ? '<div class="lc-panel" data-panel></div>' : '';
      return lineal ? `
        <div class="vj-punto"><span class="vj-bola${i === n - 1 ? ' fin' : ''}" aria-hidden="true"></span>
          <button type="button" class="vj-lugar" data-abrir="${i}" aria-expanded="${abierto === i}"><strong>${esc(l?.nombre || 'Elegir lugar')}</strong><span>${rol}</span></button>${quitar}</div>
        ${panel}${i < n - 1 ? `<div class="vj-tramo">${tramo(i)}</div>` : ''}` : `
        <div class="campo"><span class="etiqueta">${rol}</span>
          <div class="vj-caja"><button type="button" class="entrada vj-elegir" data-abrir="${i}" aria-expanded="${abierto === i}">${l ? `${esc(l.icono || '📍')} ${esc(l.nombre)}` : '<span class="c-muted">Elegir lugar</span>'}</button>${quitar}</div>${l?.referencia ? `<p class="vj-ref">${esc(l.referencia)}</p>` : ''}${panel}</div>`;
    }).join('') + (n < MAX_PUNTOS ? '<button type="button" class="btn btn-texto vj-mas" data-parada>+ Agregar parada</button>' : '');
    const panel = caja.querySelector('[data-panel]');
    if (panel) elegir = montarElegir(panel, {
      // Dos puntos seguidos no pueden ser el mismo lugar
      excluir: [v.puntos[abierto - 1], v.puntos[abierto + 1]].filter(Boolean),
      alElegir: id => {
        v.puntos[abierto] = id;
        abierto = v.puntos.indexOf('');
        alCambiar(); pintar();
      },
    });
  };
  caja.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.closest('[data-panel]')) return;
    if (b.dataset.abrir) { const i = Number(b.dataset.abrir); abierto = abierto === i ? -1 : i; pintar(); }
    else if (b.hasAttribute('data-parada')) { v.puntos.splice(v.puntos.length - 1, 0, ''); abierto = v.puntos.length - 2; alCambiar(); pintar(); }
    else if (b.dataset.quitar) { v.puntos.splice(Number(b.dataset.quitar), 1); abierto = -1; alCambiar(); pintar(); }
  });
  pintar();
  return { pintar, error: () => v.puntos.some(p => !p) ? 'Falta elegir un lugar' : v.puntos.some((p, i) => i && p === v.puntos[i - 1]) ? 'Hay un lugar repetido dos veces seguidas' : '' };
}

/* ---------- Mapa del recorrido ---------- */
/** Dibuja el recorrido (línea recta de lugar a lugar). Devuelve false si falta un lugar. */
export function dibujarRecorrido(L, capa, puntos, { peso = 5, color = '#B85C44', rotulos = true } = {}) {
  const ls = puntos.map(lugarDe);
  if (ls.some(l => !l)) return false;
  L.polyline(ls.map(l => [l.lat, l.lng]), { color, weight: peso, opacity: .9, interactive: false }).addTo(capa);
  if (rotulos) ls.forEach((l, i) => L.marker([l.lat, l.lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'mg-pin-caja',
    html: `<span class="mg-pin rt-pin${i === ls.length - 1 ? ' sel' : ''}">${esc(l.nombre)}</span>`, iconSize: null }) }).addTo(capa));
  return true;
}
export const encuadrarPuntos = (L, mapa, puntos) => {
  const ls = puntos.map(lugarDe).filter(Boolean);
  if (ls.length) mapa.fitBounds(L.latLngBounds(ls.map(l => [l.lat, l.lng])), { padding: [40, 28], maxZoom: 16, animate: false });
};
/** Mapa quieto con un recorrido (detalle de un gasto y formulario). */
export async function mapaRecorrido(div, puntos) {
  const { L, mapa } = await crearMapa(div, { interactivo: false });
  dibujarRecorrido(L, mapa, puntos);
  encuadrarPuntos(L, mapa, puntos);
  setTimeout(() => { if (div.isConnected) { mapa.invalidateSize(); encuadrarPuntos(L, mapa, puntos); } }, 360);
  return mapa;
}

/* ---------- Campo del formulario ---------- */
/**
 * inicial: { medio, puntos, tramos } o null. monto(): céntimos escritos en el formulario.
 * nuevoViaje(): opciones de montarViajeNuevo para un gasto que se está anotando (o null).
 * abierto: empieza con un recorrido por llenar. alCambiar(ruta|null): ruta elegida de la lista, si fue una.
 */
export function montarCampoViaje(caja, { inicial = null, abierto = false, nuevoViaje = null, monto, alCambiar = () => {} }) {
  let nv = null;         // "¿De dónde vienes?", mientras no tenga paradas
  const nuevo = () => ({ medio: 'taxi', puntos: ['', ''], tramos: [0], aMano: false });
  let v = inicial ? { medio: inicial.medio, puntos: [...inicial.puntos], tramos: [...inicial.tramos], aMano: true } : abierto ? nuevo() : null;
  let puntos = null, mapa = null, dibujado = '', rutas = [], todas = false, turno = 0;
  const suma = () => v.tramos.reduce((s, x) => s + x, 0);
  // Los tramos puestos a mano se respetan mientras la cantidad de tramos no cambie
  const cuadrar = () => {
    if (v.aMano && v.tramos.length === v.puntos.length - 1) return;
    v.tramos = repartir(monto() || 0, v.puntos.length - 1); v.aMano = false;
  };

  function pintarNota() {
    const nota = caja.querySelector('[data-nota-viaje]');
    if (!nota) return;
    const cent = monto() || 0, bien = suma() === cent;
    nota.hidden = v.tramos.length < 2 || !cent;
    nota.className = `aviso ${bien ? 'bien' : 'warn'}`;
    nota.innerHTML = bien ? `${v.tramos.map(x => soles(x)).join(' + ')} = <strong>${soles(cent)}</strong>. Cuenta como ${v.tramos.length} viajes, pero la plata se suma una sola vez.`
      : `Los tramos suman ${soles(suma())} y el pago es ${soles(cent)}.`;
  }
  async function pintarMapa() {
    const div = caja.querySelector('[data-mapa-viaje]'), listo = v.puntos.every(p => p), clave = v.puntos.join();
    div.hidden = !listo;
    if (!listo || clave === dibujado) return;
    dibujado = clave;
    const mio = ++turno;
    mapa?.remove(); mapa = null;
    try {
      const m = await mapaRecorrido(div, v.puntos);
      if (mio !== turno) m.remove(); else mapa = m;
    } catch (e) { console.warn('Mapa del recorrido:', e); div.hidden = true; }
  }
  function pintar() {
    mapa?.remove(); mapa = null; dibujado = ''; puntos = null; turno++;
    nv?.cerrar(); nv = null;
    if (!v) {
      rutas = ordenarRutas(estado.rutas, estado.transacciones, hoyISO());
      const xs = todas ? rutas : rutas.slice(0, RUTAS_VISIBLES);
      caja.innerHTML = `${xs.map((r, i) => filaRuta(r, { attr: `data-ruta="${i}"` })).join('')}
        ${rutas.length > xs.length ? `<button type="button" class="lc-chip ancho" data-todas>Ver todas (${rutas.length})</button>` : ''}
        <button type="button" class="lc-chip ancho" data-otro>${rutas.length ? 'Otro recorrido' : '🛺 Poner de dónde a dónde'}</button>`;
      return;
    }
    cuadrar();
    caja.innerHTML = `
      <div class="card vj"><div data-puntos></div></div>
      <div class="chips" role="radiogroup" aria-label="En qué viajaste">${chipsMedio(v.medio)}</div>
      <div class="vj-mapa" data-mapa-viaje hidden></div>
      <div data-nota-viaje hidden></div>
      <button type="button" class="lc-chip" data-sin>Sin recorrido</button>`;
    puntos = montarPuntos(caja.querySelector('[data-puntos]'), v, {
      lineal: true,
      tramo: i => v.puntos.length < 3 ? '' : `<label><span>Este tramo</span><input class="entrada" inputmode="decimal" data-tramo="${i}" value="${centimosATexto(v.tramos[i] || 0)}" aria-label="Monto del tramo ${i + 1}" /></label>`,
      alCambiar: () => { cuadrar(); pintarNota(); pintarMapa(); alCambiar(null); },
    });
    pintarNota(); pintarMapa();
  }
  function pintarNuevo() {
    caja.innerHTML = `<div data-nv class="ov"></div>
      <div class="rt-pie"><button type="button" class="btn btn-texto" data-con-parada>+ Agregar parada</button><button type="button" class="btn btn-texto" data-sin>Sin recorrido</button></div>`;
    // Avisa solo cuando ya está listo: al dibujarse por primera vez todavía no hay a quién preguntar
    nv = montarViajeNuevo(caja.querySelector('[data-nv]'), { ...nuevoViaje(), monto: () => monto() || 0, alCambiar: () => { if (nv) alCambiar(null); } });
    alCambiar(null);
  }
  caja.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || b.closest('[data-puntos], [data-nv]')) return;
    if (b.hasAttribute('data-con-parada')) {
      b.disabled = true;
      const [desde, hasta] = await nv.puntos();
      v = { ...nuevo(), medio: nv.medio(), puntos: [desde, '', hasta] };
      pintar(); alCambiar(null);
    } else if (b.dataset.ruta) {
      const r = rutas[Number(b.dataset.ruta)];
      v = { medio: r.medio, puntos: [...r.puntos], tramos: [], aMano: false };
      alCambiar(r); pintar();
    } else if (b.hasAttribute('data-todas')) {
      const n = caja.querySelectorAll('[data-ruta]').length;
      todas = true; pintar();
      caja.querySelector(`[data-ruta="${n}"]`)?.focus({ preventScroll: true });
    } else if (b.hasAttribute('data-otro')) { if (nuevoViaje) pintarNuevo(); else { v = nuevo(); pintar(); alCambiar(null); } }
    else if (b.hasAttribute('data-sin')) { v = null; pintar(); alCambiar(null); }
    else if (b.dataset.medio) { v.medio = b.dataset.medio; caja.querySelectorAll('[data-medio]').forEach(x => x.setAttribute('aria-checked', String(x === b))); }
  });
  caja.addEventListener('input', e => {
    const i = e.target.dataset.tramo;
    if (i === undefined) return;
    // Lo que queda del pago va a los tramos que siguen (o al anterior, si es el último)
    const k = Number(i), n = v.tramos.length;
    v.aMano = true;
    v.tramos[k] = aCentimos(e.target.value) || 0;
    const otros = k < n - 1 ? v.tramos.map((_, j) => j).filter(j => j > k) : [k - 1];
    const fijo = v.tramos.reduce((s, x, j) => s + (otros.includes(j) ? 0 : x), 0);
    const partes = repartir(Math.max(0, (monto() || 0) - fijo), otros.length);
    otros.forEach((j, m) => { v.tramos[j] = partes[m]; caja.querySelector(`[data-tramo="${j}"]`).value = centimosATexto(partes[m]); });
    pintarNota();
  });
  pintar();
  return {
    hay: () => !!v || !!nv,
    /** "Casa » Trabajo" si el recorrido nuevo ya está completo. */
    nombreNuevo: () => nv?.nombre() || '',
    /** Lo que se guarda con el gasto; crea el destino si es un lugar nuevo. */
    async preparar(cent) {
      return nv ? nv.preparar(cent) : { viaje: this.valor(cent), ubicacion: this.destino(), motivo: '', rutas: [] };
    },
    /** Texto para guardar. cent: el monto final del gasto. */
    valor: cent => v ? escribirViaje(v, cent) : '',
    nombre: r => nombreRuta(r.puntos, estado.lugares),
    destino: () => { const l = v && lugarDe(v.puntos.at(-1)); return l ? { lat: l.lat, lng: l.lng, lugar_id: l.id } : null; },
    error: () => nv ? nv.error() : !v ? '' : puntos.error() || (suma() !== (monto() || 0) ? 'Los tramos no suman el total del pago' : ''),
    /** Cambió el monto del formulario. */
    refrescar() {
      nv?.refrescar();
      if (!v) return;
      v.aMano = false; cuadrar();
      caja.querySelectorAll('[data-tramo]').forEach((x, i) => { x.value = centimosATexto(v.tramos[i]); });
      pintarNota();
    },
  };
}
