/* ============================================================
   Campo "Lugar" del formulario de gastos.
   · Gasto nuevo: toma dónde estás y reconoce el lugar guardado más
     cercano ("📍 Plaza Vea · Estás aquí · Av. …").
   · Cambiar: lugares guardados cerca, ponerle nombre, elegir en el
     mapa o dejarlo sin lugar. Todo dentro del mismo formulario.
   ============================================================ */

import { estado } from '../estado.js';
import { lugarEn, lugaresCercanos, distancia, tieneUbicacion, EMOJI_CATEGORIA } from '../lugares.js';
import { crearLugar } from '../lugar-acciones.js';
import { ubicacionActual, buscarDireccion } from '../ubicacion.js';
import { crearSelectorMapa, metros } from './lugar-mapa.js';
import { esc, normalizar } from '../formato.js';
import { icono } from '../iconos.js';

/**
 * buscar: false = no toma dónde estás ahora (el gasto fue hace rato, en otro sitio).
 * preguntar: gasto anotado a mano; dice dónde estás y pregunta si fue ahí.
 * simple: solo el lugar y "Cambiar" (aviso de pago recién hecho). sinTit, sinSub: qué dice cuando falta el lugar.
 * caja: elemento donde se dibuja. existente: movimiento que se edita (o null).
 * Devuelve { valor(categoria) → Promise<undefined|null|{lat,lng,lugar_id}>, mostrar(bool) }.
 * undefined = no se tocó (se conserva lo que tenía).
 */
export function montarCampoLugar(caja, { existente = null, abierto = false, buscar = true, simple = false, preguntar = false, sinTit = 'Sin lugar', sinSub = 'No aparecerá en el mapa de gastos.' } = {}) {
  const u = {
    modo: 'buscando',        // buscando | preguntar | listo | sin
    punto: null,             // { lat, lng }
    lugar: null,             // lugar guardado elegido
    nombre: '',              // nombre para un lugar nuevo (sugerido por el mapa o escrito)
    direccion: '',
    aqui: !existente,        // el punto es "donde estás ahora"
    tocado: !existente,
    panel: abierto,
    elegirMapa: false,
    error: '',
  };
  const pin = simple ? `<span class="lc-pin linea" aria-hidden="true">${icono.pin(20)}</span>` : '<span class="lc-pin" aria-hidden="true">📍</span>';
  let buscandoAqui = null;   // la búsqueda de dónde está el teléfono, si está en curso
  let aquiEs = null;         // preguntar: { punto, texto } de donde está ahora
  let otroDia = false;       // preguntar: la fecha no es de hoy
  let selector = null;   // buscador + mapa (se crea la primera vez que se abre)

  if (existente && tieneUbicacion(existente)) {
    u.modo = 'listo';
    u.punto = { lat: existente.lat, lng: existente.lng };
    u.lugar = estado.lugares.find(l => l.id === existente.lugar_id) || null;
    u.direccion = u.lugar?.direccion || '';
    if (!u.lugar) buscarDireccion(u.punto.lat, u.punto.lng).then(d => { u.direccion = d.direccion; u.nombre = d.nombre; pintar(); });
  } else if (existente || !buscar) {
    u.modo = 'sin';
  } else if (preguntar) {
    u.modo = 'preguntar';
    verDondeEsta();
  } else {
    buscandoAqui = usarMiUbicacion();
  }

  async function verDondeEsta() {
    try {
      const p = await ubicacionActual({ timeout: 10000, maximumAge: 30000 }), punto = { lat: p.lat, lng: p.lng };
      const l = lugarEn(estado.lugares, punto);
      aquiEs = { punto, texto: l ? `Ahora estás en ${l.nombre}` : 'Ahora estás en un lugar sin nombre' };
      if (!l) buscarDireccion(punto.lat, punto.lng).then(d => {
        const t = d.nombre || d.direccion;
        if (t) { aquiEs.texto = `Ahora estás en ${t}`; if (u.modo === 'preguntar') pintar(); }
      });
    } catch { aquiEs = { punto: null, texto: 'No se pudo saber dónde estás' }; }
    if (u.modo === 'preguntar') pintar();
  }

  async function usarMiUbicacion() {
    u.modo = 'buscando'; u.error = ''; u.tocado = true; pintar();
    try {
      const p = await ubicacionActual({ timeout: 10000, maximumAge: 30000 });
      ponerPunto({ lat: p.lat, lng: p.lng }, true);
    } catch (e) {
      u.modo = 'sin';
      u.error = e.message === 'sin-permiso'
        ? 'La app no tiene permiso para saber dónde estás.'
        : 'No se pudo saber dónde estás.';
      pintar();
    }
  }

  function ponerPunto(punto, aqui) {
    u.punto = punto; u.aqui = aqui; u.modo = 'listo'; u.tocado = true;
    u.lugar = lugarEn(estado.lugares, punto);
    u.nombre = ''; u.direccion = u.lugar?.direccion || '';
    pintar();
    if (!u.lugar) buscarDireccion(punto.lat, punto.lng).then(d => {
      if (u.punto !== punto) return;
      u.direccion = d.direccion; if (!u.nombre) u.nombre = d.nombre; pintar();
    });
  }

  function pintar() {
    if (u.modo === 'buscando') {
      caja.innerHTML = `<div class="lc-caja">${pin}<div class="lc-medio"><div class="lc-tit">Buscando dónde estás…</div></div></div>`;
      return;
    }
    if (u.modo === 'preguntar' && !otroDia) {
      caja.innerHTML = `<div class="card lc-donde">
        <div class="lc-fila-tit"><span class="lc-pin linea" aria-hidden="true">${icono.pin(20)}</span><div class="lc-medio"><div class="lc-tit">¿Dónde fue?</div><div class="lc-sub">${esc(aquiEs?.texto || 'Viendo dónde estás…')}</div></div></div>
        <div class="rv-botones"><button type="button" class="btn btn-primario" data-lc="fueaqui" ${aquiEs?.punto ? '' : 'disabled'}>Fue aquí</button><button type="button" class="btn btn-borde" data-lc="panel" aria-expanded="${u.panel}">Otro lugar</button></div></div>
        ${u.panel ? htmlPanel() : ''}`;
      colocarSelector();
      return;
    }
    if (u.modo === 'sin' || u.modo === 'preguntar') {
      const deAntes = preguntar && otroDia && !u.error;
      caja.innerHTML = `
        <div class="lc-caja${simple ? '' : ' sin'}">${pin}
          <div class="lc-medio"><div class="lc-tit">${esc(sinTit)}</div><div class="lc-sub">${esc(deAntes ? 'No pone dónde estás ahora' : u.error || sinSub)}</div></div>
          ${existente || simple || preguntar
            ? `<button type="button" class="lc-btn" data-lc="panel" aria-expanded="${u.panel}">${simple || preguntar ? 'Elegir' : 'Poner lugar'}</button>`
            : `<button type="button" class="lc-btn" data-lc="aqui">Usar mi ubicación</button>`}
        </div>
        ${existente || simple || preguntar ? '' : `<div class="lc-chips"><button type="button" class="lc-chip" data-lc="panel">Elegir lugar</button></div>`}
        ${u.panel ? htmlPanel() : ''}`;
      colocarSelector();
      return;
    }
    const otros = u.punto ? lugaresCercanos(estado.lugares, u.punto).filter(x => x.lugar.id !== u.lugar?.id) : [];
    const titulo = u.lugar ? u.lugar.nombre : (u.nombre || 'Lugar nuevo');
    const donde = u.aqui ? 'Estás aquí' : existente && !u.tocado ? 'Guardado aquí' : 'Elegido en el mapa';
    if (simple) {
      const tit = u.lugar ? u.lugar.nombre : u.aqui ? 'Estás aquí' : u.nombre || 'Elegido en el mapa';
      const sub = [u.lugar && u.aqui ? 'Estás aquí' : !u.lugar && u.aqui ? u.nombre : '', u.direccion].filter(Boolean).join(' · ');
      caja.innerHTML = `
        <div class="lc-caja">${pin}<div class="lc-medio"><div class="lc-tit">${esc(tit)}</div><div class="lc-sub">${esc(sub)}</div></div>
          <button type="button" class="lc-btn" data-lc="panel" aria-expanded="${u.panel}">Cambiar</button></div>
        ${u.panel ? htmlPanel() : ''}`;
      colocarSelector();
      return;
    }
    caja.innerHTML = `
      <div class="lc-caja">${pin}
        <div class="lc-medio"><div class="lc-tit">${esc(titulo)}</div><div class="lc-sub">${donde}${u.direccion ? ' · ' + esc(u.direccion) : ''}</div></div>
        <button type="button" class="lc-btn" data-lc="panel" aria-expanded="${u.panel}">Cambiar</button>
      </div>
      <div class="lc-chips">
        ${otros[0] ? `<button type="button" class="lc-chip" data-lugar="${esc(otros[0].lugar.id)}">Otro lugar cercano: ${esc(otros[0].lugar.nombre)}</button>` : ''}
        <button type="button" class="lc-chip" data-lc="sin">Sin lugar</button>
      </div>
      ${u.panel ? htmlPanel() : ''}`;
    colocarSelector();
  }

  function htmlPanel() {
    const ref = u.punto || (preguntar && !otroDia ? aquiEs?.punto : null);
    const lista = ref
      ? lugaresCercanos(estado.lugares, ref, 5000).slice(0, 6)
      : [...estado.lugares].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).slice(0, 6).map(l => ({ lugar: l, m: null }));
    return `
      <div class="lc-panel">
        ${lista.length ? `<div class="lc-etq">Tus lugares${ref ? ' cerca' : ''}</div>
        <div class="lc-lista">${lista.map(x => `
          <button type="button" class="lc-fila" data-lugar="${esc(x.lugar.id)}" aria-pressed="${x.lugar.id === u.lugar?.id}">
            <span class="emo" aria-hidden="true">${esc(x.lugar.icono || '📍')}</span>
            <span class="nom">${esc(x.lugar.nombre)}</span>
            ${x.m !== null ? `<span class="dist">${metros(x.m)}</span>` : ''}
          </button>`).join('')}</div>` : ''}
        ${u.modo === 'listo' && !u.lugar && !u.elegirMapa ? `
          <label class="lc-etq" for="lcNombre">Nombre de este lugar <span class="ayuda">(para que la app lo reconozca)</span></label>
          <input id="lcNombre" class="entrada" maxlength="60" placeholder="Ej: Plaza Vea, Mercado Central" value="${esc(u.nombre)}" />` : ''}
        <button type="button" class="lc-chip ancho" data-lc="mapa" aria-expanded="${u.elegirMapa}">🗺️ Elegir en el mapa</button>
        ${u.elegirMapa ? '<div id="lcSelector"></div>' : ''}
        ${preguntar && u.modo !== 'listo' ? '<button type="button" class="lc-chip ancho" data-lc="aqui">Usar mi ubicación</button>' : ''}
        ${simple && u.modo === 'listo' ? '<button type="button" class="lc-chip ancho" data-lc="sin">Sin lugar</button>' : ''}
      </div>`;
  }

  /** Coloca el selector (siempre el mismo) en el sitio que dejó el redibujado. */
  function colocarSelector() {
    const sitio = caja.querySelector('#lcSelector');
    if (!sitio) return;
    const nuevo = !selector;
    selector ||= crearSelectorMapa({ punto: () => u.punto, estaAqui: () => u.aqui, alElegir: elegirDelMapa });
    sitio.replaceWith(selector.el);
    if (nuevo) selector.abrir(); else selector.recolocado();
  }

  function cerrarSelector() { u.elegirMapa = false; selector?.cerrar(); selector = null; }

  function elegirDelMapa({ lat, lng, nombre, direccion }) {
    cerrarSelector();
    if (!nombre) { u.panel = true; ponerPunto({ lat, lng }, false); return; }
    // Con nombre (encontrado o escrito): se usa el guardado si es el mismo; si no, se guarda uno nuevo
    const punto = { lat, lng };
    const igual = lugaresCercanos(estado.lugares, punto, 150).find(x => normalizar(x.lugar.nombre) === normalizar(nombre));
    Object.assign(u, { punto, lugar: igual?.lugar || null, nombre, direccion: igual?.lugar.direccion || direccion, aqui: false, modo: 'listo', tocado: true, panel: false, error: '' });
    pintar();
    if (!u.direccion) buscarDireccion(lat, lng).then(d => { if (u.punto === punto) { u.direccion = d.direccion; pintar(); } });
  }

  caja.addEventListener('input', e => { if (e.target.id === 'lcNombre') u.nombre = e.target.value; });
  caja.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.lugar) {
      const l = estado.lugares.find(x => x.id === b.dataset.lugar);
      if (!l) return;
      u.lugar = l; u.punto = { lat: l.lat, lng: l.lng }; u.aqui = false; u.direccion = l.direccion;
      u.modo = 'listo'; u.tocado = true; u.panel = false; cerrarSelector();
      pintar(); return;
    }
    const accion = b.dataset.lc;
    if (accion === 'panel') { u.panel = !u.panel; if (!u.panel) cerrarSelector(); pintar(); }
    else if (accion === 'sin') { u.modo = 'sin'; u.punto = null; u.lugar = null; u.error = ''; u.tocado = true; u.panel = false; cerrarSelector(); pintar(); }
    else if (accion === 'aqui') { u.panel = false; cerrarSelector(); buscandoAqui = usarMiUbicacion(); }
    else if (accion === 'fueaqui') { u.panel = false; cerrarSelector(); ponerPunto(aquiEs.punto, true); }
    else if (accion === 'mapa') { if (u.elegirMapa) cerrarSelector(); else u.elegirMapa = true; pintar(); }
  });

  pintar();

  return {
    mostrar(si) { caja.hidden = !si; },
    /** La fecha es de otro día: no se ofrece el sitio donde está ahora. */
    deOtroDia(si) { if (preguntar && otroDia !== si) { otroDia = si; if (u.modo !== 'listo') pintar(); } },
    /** Lo que se guarda con el gasto (crea el lugar nuevo si tiene nombre). */
    async valor(categoria) {
      if (caja.hidden) return null;
      if (!u.tocado) return undefined;
      // En el aviso de pago se guarda en un segundo: se le da un momento a la ubicación
      if (simple && u.modo === 'buscando') await Promise.race([buscandoAqui, new Promise(r => setTimeout(r, 4000))]);
      if (u.modo !== 'listo' || !u.punto) return null;
      let lugar = u.lugar;
      const nombre = u.nombre.trim();
      if (!lugar && nombre) {
        lugar = await crearLugar({ nombre, icono: EMOJI_CATEGORIA[categoria] || '📍', lat: u.punto.lat, lng: u.punto.lng, direccion: u.direccion });
      }
      // Un lugar elegido de la lista guarda su punto; "Estás aquí" guarda donde estás
      const punto = lugar && !u.aqui ? { lat: lugar.lat, lng: lugar.lng } : u.punto;
      return { lat: punto.lat, lng: punto.lng, lugar_id: lugar && distancia(punto, lugar) <= 400 ? lugar.id : '' };
    },
  };
}
