/* ============================================================
   Dónde gastas: mapa de los gastos del mes por lugar.
   · Cada punto es un lugar; más grande = más plata gastada ahí.
   · Al tocarlo se ven sus compras; abajo, el ranking de lugares.
   Cálculos en lugares.js; mapa en mapa-base.js.
   ============================================================ */

import { estado, avisar, guardarJuntos } from '../estado.js';
import {
  puntosDelMes, resumenUbicacion, categoriasConLugar, emojiDePunto, conclusionLugares,
  EMOJI_CATEGORIA, ICONOS_LUGAR, tieneUbicacion, ultimoPunto,
} from '../lugares.js';
import { crearLugar, editarLugar } from '../lugar-acciones.js';
import { crearMapa, enlaceComoLlegar, marcarAqui } from '../mapa-base.js';
import { buscarDireccion, puedeUbicar, ubicacionActual } from '../ubicacion.js';
import { soles, esc, mesActual, sumarMeses } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { abrirRegistro } from './registro.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const mesNombre = mes => MESES[Number(mes.slice(5, 7)) - 1];
const Mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
const diaCorto = f => { const d = new Date(f + 'T12:00'); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`; };
const solesRedondo = c => `S/ ${Math.round(c / 100).toLocaleString('es-PE')}`;
const VISIBLES = 5;

// Lo que se recuerda mientras la app está abierta
const ver = { categoria: '', sel: null, todos: false, mes: null };
let ui = null;   // { root, mapa, L, capa, encuadrado }

export async function vistaMapa(cont) {
  if (ver.mes !== estado.mes) { ver.mes = estado.mes; ver.sel = null; ver.todos = false; if (ui) ui.encuadrado = false; }
  const cats = categoriasConLugar(estado.transacciones, estado.mes);
  if (ver.categoria && !cats.includes(ver.categoria)) ver.categoria = '';

  // El mapa se crea una vez; después solo se actualiza lo de alrededor
  if (!ui || !ui.root.isConnected || ui.root.parentElement !== cont) {
    cont.innerHTML = `
      <div class="col-a mg" id="mgRaiz">
        <div class="mg-tit">
          <h2>Dónde gastas</h2>
          <label class="mg-mes"><span id="mgMesTxt"></span> ▾<select id="mgMes" aria-label="Mes"></select></label>
        </div>
        <div class="mg-chips" id="mgChips" role="radiogroup" aria-label="Categoría"></div>
        <div class="mg-mapa" id="mgMapa" role="application" aria-label="Mapa de tus gastos"></div>
        <div class="sm-noesta mg-pedir" id="mgPedir" hidden><b>Aún no sabemos dónde estás</b><span>Permite la ubicación para abrir el mapa ahí.</span>
          <button type="button" class="btn btn-secundario" data-ubicar>Permitir ubicación</button></div>
        <div id="mgCard"></div>
      </div>
      <div class="col-b" id="mgLado"></div>`;
    ui = { root: cont.querySelector('#mgRaiz'), mapa: null, L: null, capa: null, encuadrado: false };
    conectar(cont);
    try {
      const { L, mapa } = await crearMapa(cont.querySelector('#mgMapa'));
      if (!ui.root.isConnected) return;
      Object.assign(ui, { L, mapa, capa: L.layerGroup().addTo(mapa) });
      mapa.on('zoomend', () => pintarPines());
      mapa.on('click', () => { if (ver.sel) { ver.sel = null; pintar(cont); } });
    } catch (e) {
      console.error(e);
      cont.querySelector('#mgMapa').innerHTML = '<p class="ayuda mg-sinmapa">No se pudo cargar el mapa. Revisa tu conexión.</p>';
    }
  }
  pintar(cont);
}

/* ---------- Pintar (cada vez que cambian los datos o el filtro) ---------- */
let puntos = [];
function pintar(cont) {
  const mes = estado.mes;
  puntos = puntosDelMes(estado.transacciones, estado.lugares, mes, ver.categoria);
  if (ver.sel && !puntos.some(p => p.clave === ver.sel)) ver.sel = null;

  // Mes: los últimos 12 y los que tengan gastos con lugar
  const meses = new Set(Array.from({ length: 12 }, (_, i) => sumarMeses(mesActual(), -i)));
  meses.add(mes);
  cont.querySelector('#mgMesTxt').textContent = Mayus(mesNombre(mes));
  cont.querySelector('#mgMes').innerHTML = [...meses].sort().reverse()
    .map(m => `<option value="${m}" ${m === mes ? 'selected' : ''}>${Mayus(mesNombre(m))} ${m.slice(0, 4)}</option>`).join('');

  const cats = categoriasConLugar(estado.transacciones, mes);
  cont.querySelector('#mgChips').innerHTML = [['', 'Todo'], ...cats.map(c => [c, `${EMOJI_CATEGORIA[c] || ''} ${c}`])]
    .map(([v, t]) => `<button type="button" class="mg-chip" role="radio" data-cat="${esc(v)}" aria-checked="${ver.categoria === v}">${esc(t.trim())}</button>`).join('');

  cont.querySelector('#mgCard').innerHTML = ver.sel ? htmlLugar(puntos.find(p => p.clave === ver.sel)) : htmlResumen();
  cont.querySelector('#mgLado').innerHTML = htmlRanking();
  pintarPines();
  // Llegó el primer gasto con lugar mientras se pedía la ubicación: se va hacia él
  if (puntos.length && !cont.querySelector('#mgPedir')?.hidden) ui.encuadrado = false;
  encuadrar();
}

function htmlResumen() {
  const r = resumenUbicacion(estado.transacciones, estado.mes, ver.categoria);
  const cuando = estado.mes === mesActual() ? 'este mes' : `en ${mesNombre(estado.mes)}`;
  if (!r.n) {
    return `<section class="card mg-resumen">
      <p class="mg-vacio">Todavía no hay gastos con lugar ${cuando}. Al anotar un gasto, la app guarda dónde estás.</p>
      ${r.sinLugar ? `<div class="mg-sub">${r.sinLugar} gasto${r.sinLugar === 1 ? '' : 's'} sin lugar · <button type="button" class="mg-link" data-sinlugar>Ponerles lugar</button></div>` : ''}
    </section>`;
  }
  return `<section class="card mg-resumen">
    <div class="mg-fila"><span class="c-muted">Con ubicación ${cuando}</span><b>${soles(r.conLugar)} · ${r.n} gasto${r.n === 1 ? '' : 's'}</b></div>
    ${r.sinLugar ? `<div class="mg-sub">${r.sinLugar} gasto${r.sinLugar === 1 ? '' : 's'} sin lugar · <button type="button" class="mg-link" data-sinlugar>Ponerles lugar</button></div>` : ''}
  </section>`;
}

function htmlLugar(p) {
  const n = p.movs.length;
  const nombre = p.lugar ? p.lugar.nombre : 'Lugar sin nombre';
  const sub = p.lugar
    ? `${p.lugar.direccion ? esc(p.lugar.direccion) + ' · ' : ''}${n} compra${n === 1 ? '' : 's'} en ${mesNombre(estado.mes)}`
    : `${n} compra${n === 1 ? '' : 's'} en ${mesNombre(estado.mes)} · <button type="button" class="mg-link" data-nombrar>Ponerle nombre</button>`;
  return `<section class="card mg-lugar">
    <div class="mg-lugar-cab">
      ${p.lugar ? `<button type="button" class="mg-ico" data-editar aria-label="Cambiar nombre o ícono">${emojiDePunto(p)}</button>` : `<span class="mg-ico" aria-hidden="true">${emojiDePunto(p)}</span>`}
      <div class="medio"><strong>${esc(nombre)}</strong><div class="sub">${sub}</div></div>
      <strong class="total">${soles(p.total)}</strong>
    </div>
    ${p.movs.map(t => `
      <button type="button" class="mg-mov" data-tx="${esc(t.id)}">
        <span class="izq"><span class="d">${esc(t.descripcion)}</span><span class="f">${diaCorto(t.fecha)}</span></span>
        <span class="der"><b>${soles(t.monto_cent)}</b><span aria-hidden="true">›</span></span>
      </button>`).join('')}
    <div class="mg-pie">
      <span>Promedio por compra: <b>${soles(Math.round(p.total / n))}</b></span>
      <a href="${enlaceComoLlegar(p.lat, p.lng)}" target="_blank" rel="noopener">Cómo llegar ›</a>
    </div>
  </section>`;
}

function htmlRanking() {
  if (!puntos.length) {
    return `<p class="mg-nota">Los gastos de antes no tienen lugar: aparecerán en el mapa los que anotes desde ahora (o a los que les pongas lugar).</p>`;
  }
  const max = puntos[0].total;
  const visibles = ver.todos ? puntos : puntos.slice(0, VISIBLES);
  const conclusion = conclusionLugares(puntos, esc);
  return `
    <section class="card mg-rank">
      <div class="mg-rank-tit"><strong>Lugares</strong><span>${mesNombre(estado.mes)}</span></div>
      ${visibles.map((p, i) => `
        <button type="button" class="mg-rank-fila" data-punto="${esc(p.clave)}">
          <span class="pos">${i + 1}</span>
          <span class="emo" aria-hidden="true">${emojiDePunto(p)}</span>
          <span class="medio">
            <span class="nom">${esc(p.lugar ? p.lugar.nombre : 'Lugar sin nombre')}</span>
            <span class="pista"><span style="width:${Math.max(3, p.total / max * 100)}%"></span></span>
            <span class="sub">${p.movs.length === 1 ? '1 vez' : `${p.movs.length} compras`}</span>
          </span>
          <strong>${soles(p.total)}</strong>
        </button>`).join('')}
      ${puntos.length > VISIBLES ? `<button type="button" class="btn btn-texto mg-mas" data-todos>${ver.todos ? 'Ver menos' : `Ver los ${puntos.length} lugares`}</button>` : ''}
    </section>
    ${conclusion ? `<section class="card rep-nota"><span class="ico" aria-hidden="true">i</span><p>${conclusion}</p></section>` : ''}
    <p class="mg-nota">Los gastos de antes no tienen lugar: aparecerán en el mapa los que anotes desde ahora (o a los que les pongas lugar).</p>`;
}

/* ---------- Pines (agrupados cuando se tapan entre sí) ---------- */
function pintarPines() {
  if (!ui?.mapa) return;
  const { L, mapa, capa } = ui;
  capa.clearLayers();
  if (!puntos.length) return;
  const max = Math.max(...puntos.map(p => p.total));
  const tam = p => Math.round(24 + 16 * Math.sqrt(p.total / max));   // 24 a 40 px

  // Grupos: puntos a menos de 34 px en pantalla se juntan (el más grande manda)
  const grupos = [];
  for (const p of puntos) {
    const px = mapa.latLngToLayerPoint([p.lat, p.lng]);
    const g = grupos.find(x => x.px.distanceTo(px) < 34);
    if (g && p.clave !== ver.sel && g.puntos[0].clave !== ver.sel) g.puntos.push(p);
    else grupos.push({ px, puntos: [p] });
  }
  for (const g of grupos) {
    const p = g.puntos[0];
    if (g.puntos.length === 1) {
      const s = tam(p);
      const sel = p.clave === ver.sel;
      const m = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ className: 'mg-pin-caja', html: `<span class="mg-pin${sel ? ' sel' : ''}" style="min-width:${s}px;height:${s}px">${solesRedondo(p.total)}</span>`, iconSize: null }),
        keyboard: true, title: `${p.lugar ? p.lugar.nombre : 'Lugar sin nombre'}: ${soles(p.total)}`, zIndexOffset: sel ? 1000 : Math.round(p.total / max * 100),
      });
      m.on('click', e => { L.DomEvent.stopPropagation(e); seleccionar(p.clave); });
      capa.addLayer(m);
    } else {
      const lat = g.puntos.reduce((s, x) => s + x.lat, 0) / g.puntos.length;
      const lng = g.puntos.reduce((s, x) => s + x.lng, 0) / g.puntos.length;
      const m = L.marker([lat, lng], {
        icon: L.divIcon({ className: 'mg-pin-caja', html: `<span class="mg-pin grupo" style="min-width:24px;height:24px">${g.puntos.length}</span>`, iconSize: null }),
        keyboard: true, title: `${g.puntos.length} lugares: acercar`,
      });
      m.on('click', e => {
        L.DomEvent.stopPropagation(e);
        mapa.fitBounds(L.latLngBounds(g.puntos.map(x => [x.lat, x.lng])), { padding: [50, 50], maxZoom: 18 });
      });
      capa.addLayer(m);
    }
  }
}

async function encuadrar() {
  if (!ui?.mapa || ui.encuadrado) return;
  ui.encuadrado = true;
  const { L, mapa } = ui;
  if (puntos.length === 1) mapa.setView([puntos[0].lat, puntos[0].lng], 16);
  else if (puntos.length) mapa.fitBounds(L.latLngBounds(puntos.map(p => [p.lat, p.lng])), { padding: [36, 36], maxZoom: 16 });
  else {
    // Sin gastos con lugar: abre en el último lugar y, si hay permiso, donde estás
    const ultimo = ultimoPunto(estado.transacciones, estado.lugares);
    if (ultimo) mapa.setView([ultimo.lat, ultimo.lng], 15);
    if (await puedeUbicar()) irAMiUbicacion();
    else if (!ultimo) mostrarPedirUbicacion(true);
    return;
  }
  mostrarPedirUbicacion(false);
}

let puntoAqui = null;
async function irAMiUbicacion(pedida = false) {
  const { L, mapa, root } = ui;
  try {
    const u = await ubicacionActual({ timeout: 10000, maximumAge: 300000 });
    if (!root.isConnected) return;
    puntoAqui?.remove();
    puntoAqui = marcarAqui(L, mapa, u);
    mostrarPedirUbicacion(false);
    if (!puntos.length || pedida) mapa.setView([u.lat, u.lng], 15);
  } catch (e) {
    if (!root.isConnected) return;
    if (pedida) aviso(e.message === 'sin-permiso' ? 'Falta el permiso de ubicación del celular' : 'No se pudo saber dónde estás');
    if (!puntos.length && !ultimoPunto(estado.transacciones, estado.lugares)) mostrarPedirUbicacion(true);
  }
}

/** Tapa el mapa con el pedido de ubicación cuando no se sabe dónde abrirlo. */
function mostrarPedirUbicacion(si) {
  const caja = ui.root.querySelector('#mgPedir');
  if (caja) caja.hidden = !si;
}

function seleccionar(clave) {
  ver.sel = clave;
  const cont = ui.root.parentElement;
  pintar(cont);
  const p = puntos.find(x => x.clave === clave);
  if (p) ui.mapa.panTo([p.lat, p.lng]);
}

/* ---------- Toques ---------- */
function conectar(cont) {
  cont.querySelector('#mgMes').addEventListener('change', e => { estado.mes = e.target.value; avisar(); });
  // onclick (no addEventListener): el contenedor se reutiliza entre pantallas
  cont.onclick = e => {
    const b = e.target.closest('button');
    if (!b || !cont.contains(b)) return;
    if (b.dataset.cat !== undefined && b.classList.contains('mg-chip')) {
      ver.categoria = b.dataset.cat; ver.sel = null; ui.encuadrado = false; pintar(cont); return;
    }
    if (b.dataset.punto) {
      seleccionar(b.dataset.punto);
      cont.querySelector('#mgMapa').scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (b.dataset.tx) { const t = estado.transacciones.find(x => x.id === b.dataset.tx); if (t) abrirRegistro(t); return; }
    if (b.hasAttribute('data-todos')) { ver.todos = !ver.todos; pintar(cont); return; }
    if (b.hasAttribute('data-ubicar')) { irAMiUbicacion(true); return; }
    if (b.hasAttribute('data-sinlugar')) { abrirSinLugar(); return; }
    if (b.hasAttribute('data-nombrar')) { const p = puntos.find(x => x.clave === ver.sel); if (p) abrirNombrar(p); return; }
    if (b.hasAttribute('data-editar')) { const p = puntos.find(x => x.clave === ver.sel); if (p?.lugar) abrirNombrar(p); }
  };
}

/* ---------- Gastos del mes sin lugar ---------- */
function abrirSinLugar() {
  const lista = estado.transacciones
    .filter(t => t.tipo === 'Gasto' && t.fecha.startsWith(estado.mes) && !tieneUbicacion(t) && (!ver.categoria || t.categoria === ver.categoria))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  abrirHoja({
    titulo: 'Gastos sin lugar',
    cuerpo: `
      <p class="ayuda">Toca un gasto para ponerle el lugar donde lo hiciste.</p>
      <div class="card av-card">${lista.map(t => `
        <button type="button" class="mg-mov" data-tx="${esc(t.id)}">
          <span class="izq"><span class="d">${esc(t.descripcion)}</span><span class="f">${diaCorto(t.fecha)} · ${esc(t.categoria)}</span></span>
          <span class="der"><b>${soles(t.monto_cent)}</b><span aria-hidden="true">›</span></span>
        </button>`).join('') || '<p class="ayuda">No hay gastos sin lugar.</p>'}</div>`,
    alMontar: hoja => hoja.addEventListener('click', e => {
      const b = e.target.closest('[data-tx]');
      if (!b) return;
      const t = estado.transacciones.find(x => x.id === b.dataset.tx);
      cerrarHojaYVolver();
      if (t) setTimeout(() => abrirRegistro(t, null, { lugarAbierto: true }), 300);
    }),
  });
}

/* ---------- Ponerle nombre a un punto (o cambiar el de un lugar) ---------- */
async function abrirNombrar(p) {
  const existente = p.lugar;
  let icono = existente?.icono || emojiDePunto(p);
  const sugerido = existente ? { nombre: existente.nombre, direccion: existente.direccion } : await buscarDireccion(p.lat, p.lng);
  abrirHoja({
    titulo: existente ? 'Editar lugar' : 'Ponerle nombre',
    cuerpo: `
      <div class="campo">
        <label for="lgNombre">Nombre del lugar</label>
        <input id="lgNombre" class="entrada" maxlength="60" placeholder="Ej: Plaza Vea, Mercado Central" value="${esc(sugerido.nombre || '')}" />
        <div id="eLg" class="error-campo" aria-live="polite"></div>
      </div>
      <div class="campo">
        <span class="etiqueta">Ícono</span>
        <div class="lg-iconos" role="radiogroup" aria-label="Ícono">${ICONOS_LUGAR.map(i => `<button type="button" role="radio" data-ico="${i}" aria-checked="${i === icono}">${i}</button>`).join('')}</div>
      </div>
      ${sugerido.direccion ? `<p class="ayuda">📍 ${esc(sugerido.direccion)}</p>` : ''}
      ${existente ? '' : `<p class="ayuda">La próxima vez que gastes cerca de aquí, la app lo reconocerá sola.</p>`}`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="lgGuardar">Guardar lugar</button>`,
    alMontar: hoja => {
      hoja.querySelector('.lg-iconos').addEventListener('click', e => {
        const b = e.target.closest('[data-ico]');
        if (!b) return;
        icono = b.dataset.ico;
        hoja.querySelectorAll('[data-ico]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      });
      hoja.querySelector('#lgGuardar').addEventListener('click', async () => {
        const nombre = hoja.querySelector('#lgNombre').value.trim();
        if (!nombre) { hoja.querySelector('#eLg').textContent = 'Escribe un nombre'; return; }
        try {
          if (existente) await editarLugar(existente, { nombre, icono });
          else {
            const lugar = await crearLugar({ nombre, icono, lat: p.lat, lng: p.lng, direccion: sugerido.direccion || '' });
            const sueltos = p.movs.filter(t => t.lugar_id !== lugar.id);
            if (sueltos.length) await guardarJuntos(sueltos.map(t => ({ tabla: 'transacciones', datos: { id: t.id, lugar_id: lugar.id } })));
            ver.sel = lugar.id;
          }
          cerrarHojaYVolver();
          aviso('Lugar guardado');
        } catch (e) {
          console.error(e);
          aviso('No se pudo guardar el lugar');
        }
      });
    },
  });
}
