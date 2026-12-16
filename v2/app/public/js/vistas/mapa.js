/* ============================================================
   Dónde gastas: mapa de los gastos por lugar (un mes, 3 meses o todo).
   · Cada punto es un lugar; más color alrededor = más plata gastada ahí.
   · Al tocarlo se ven sus compras; abajo, el ranking de lugares.
   Cálculos en lugares.js; mapa en mapa-base.js.
   ============================================================ */

import { estado, avisar, guardarJuntos } from '../estado.js';
import {
  enRango, puntosDe, resumenUbicacion, categoriasConLugar, emojiDePunto, conclusionLugares,
  EMOJI_CATEGORIA, ICONOS_LUGAR, ultimoPunto,
} from '../lugares.js';
import { crearLugar, editarLugar } from '../lugar-acciones.js';
import { crearMapa, enlaceComoLlegar, marcarAqui } from '../mapa-base.js';
import { buscarDireccion, puedeUbicar, ubicacionActual } from '../ubicacion.js';
import { soles, esc, mesActual } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { abrirMovimiento } from './gasto.js';
import { abrirLugaresDeAntes } from './lugares-antes.js';
import { resumenViajes } from '../rutas.js';
import { filaRuta, dibujarRecorrido, encuadrarPuntos } from './viaje-campo.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const mesNombre = mes => MESES[Number(mes.slice(5, 7)) - 1];
const Mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
const diaCorto = f => { const d = new Date(f + 'T12:00'); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}${f.slice(0, 4) === mesActual().slice(0, 4) ? '' : ` ${f.slice(0, 4)}`}`; };
const solesRedondo = c => `S/ ${Math.round(c / 100).toLocaleString('es-PE')}`;
const VISIBLES = 5;

// Lo que se recuerda mientras la app está abierta
const ver = { categoria: '', sel: null, todos: false, mes: null, rango: 'todo', orden: 'monto', todosMovs: false, modo: 'lugares', ruta: null };
const MOVS_VISIBLES = 8;
let pedido = null;   // punto que se quiere ver al abrir el mapa: { lat, lng }
const vale = () => enRango(estado.mes, ver.rango);
const cuando = () => ver.rango === 'todo' ? 'en total' : ver.rango === '3m' ? 'en 3 meses' : estado.mes === mesActual() ? 'este mes' : `en ${mesNombre(estado.mes)}`;
const veces = p => { const n = p.movs.length, viaje = p.movs.every(t => t.categoria === 'Transporte'); return `${n} ${viaje ? 'viaje' : 'compra'}${n === 1 ? '' : 's'}`; };
let ui = null;   // { root, mapa, L, capa, encuadrado }

/** Abre el mapa en un punto. clave: además, ese lugar queda elegido. */
export function verEnMapa({ lat, lng }, clave = null) {
  Object.assign(ver, { rango: 'todo', categoria: '', mes: estado.mes, sel: clave, todosMovs: false, modo: 'lugares' });
  pedido = { lat, lng };
  if (ui) ui.encuadrado = false;
  if (location.hash === '#/mapa') avisar(); else location.hash = '#/mapa';
}

export async function vistaMapa(cont) {
  if (ver.mes !== estado.mes) {
    if (ver.mes && ver.rango === 'todo') ver.rango = 'mes';   // cambió de mes con las flechas: quiere ver ese mes
    ver.mes = estado.mes; ver.sel = null; ver.todos = false; if (ui) ui.encuadrado = false;
  }
  const cats = categoriasConLugar(estado.transacciones, vale());
  if (ver.categoria && !cats.includes(ver.categoria)) ver.categoria = '';

  // El mapa se crea una vez; después solo se actualiza lo de alrededor
  if (!ui || !ui.root.isConnected || ui.root.parentElement !== cont) {
    cont.innerHTML = `
      <div class="col-a mg" id="mgRaiz">
        <div class="mg-tit">
          <h2>Dónde gastas</h2>
        </div>
        <div class="segmento" id="mgModo" role="radiogroup" aria-label="Qué ver en el mapa"></div>
        <div class="segmento" id="mgRango" role="radiogroup" aria-label="Cuánto tiempo"></div>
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
let puntos = [], rutas = [];
function pintar(cont) {
  cont.querySelector('#mgModo').innerHTML = [['lugares', 'Lugares'], ['rutas', 'Rutas']]
    .map(([v, t]) => `<button type="button" role="radio" data-modo="${v}" aria-checked="${ver.modo === v}">${t}</button>`).join('');
  puntos = puntosDe(estado.transacciones, estado.lugares, vale(), ver.categoria);
  if (ver.sel && !puntos.some(p => p.clave === ver.sel)) ver.sel = null;

  cont.querySelector('#mgRango').innerHTML = [['mes', estado.mes === mesActual() ? 'Este mes' : Mayus(mesNombre(estado.mes))], ['3m', '3 meses'], ['todo', 'Todo']]
    .map(([v, t]) => `<button type="button" role="radio" data-rango="${v}" aria-checked="${ver.rango === v}">${t}</button>`).join('');

  if (ver.modo === 'rutas') { pintarRutas(cont); return; }

  const cats = categoriasConLugar(estado.transacciones, vale());
  cont.querySelector('#mgChips').hidden = cats.length < 2;
  cont.querySelector('#mgChips').innerHTML = [['', 'Todo'], ...cats.map(c => [c, `${EMOJI_CATEGORIA[c] || ''} ${c}`])]
    .map(([v, t]) => `<button type="button" class="mg-chip" role="radio" data-cat="${esc(v)}" aria-checked="${ver.categoria === v}">${esc(t.trim())}</button>`).join('');

  cont.querySelector('#mgCard').innerHTML = ver.sel ? htmlLugar(puntos.find(p => p.clave === ver.sel)) : puntos.length ? '' : htmlResumen();
  cont.querySelector('#mgLado').innerHTML = htmlRanking();
  pintarPines();
  // Llegó el primer gasto con lugar mientras se pedía la ubicación: se va hacia él
  if (puntos.length && !cont.querySelector('#mgPedir')?.hidden) ui.encuadrado = false;
  encuadrar();
}

/* Las rutas del tiempo elegido: una línea recta de lugar a lugar, más gruesa con más viajes */
function pintarRutas(cont) {
  rutas = resumenViajes(estado.transacciones, vale()).rutas;
  if (!rutas.some(r => r.clave === ver.ruta)) ver.ruta = rutas[0]?.clave || null;
  cont.querySelector('#mgChips').hidden = true;
  cont.querySelector('#mgCard').innerHTML = '';
  cont.querySelector('#mgLado').innerHTML = rutas.length
    ? `<div class="rt-lista">${rutas.map(r => filaRuta(r, { attr: `data-clave="${esc(r.clave)}" aria-pressed="${r.clave === ver.ruta}"`, sel: r.clave === ver.ruta, der: soles(r.total),
      meta: r.puntos.length > 2 ? `${r.veces} ${r.veces === 1 ? 'vez' : 'veces'} · ${r.puntos.length - 1} tramos ${cuando()}` : `${r.viajes} viaje${r.viajes === 1 ? '' : 's'} ${cuando()}` })).join('')}
      <p class="mg-nota">Más gruesa la línea, más viajes. Es una línea de referencia: no sigue la calle exacta.</p></div>`
    : `<section class="card mg-resumen"><p class="mg-vacio">No hay viajes con ruta ${cuando()}. <a class="mg-link" href="#/rutas">Ir a Rutas</a></p></section>`;
  pintarPines();
  encuadrar();
}
function pintarLineas() {
  const { L, capa } = ui, max = Math.max(...rutas.map(r => r.veces));
  const peso = r => 3 + Math.round(6 * r.veces / max);
  for (const r of rutas) if (r.clave !== ver.ruta) dibujarRecorrido(L, capa, r.puntos, { peso: peso(r), color: '#C9A596', rotulos: false });
  const sel = rutas.find(r => r.clave === ver.ruta);
  if (sel) dibujarRecorrido(L, capa, sel.puntos, { peso: peso(sel) });
}

function htmlResumen() {
  const r = resumenUbicacion(estado.transacciones, vale(), ver.categoria);
  if (!r.n) {
    return `<section class="card mg-resumen">
      <p class="mg-vacio">Todavía no hay gastos con lugar${ver.rango === 'todo' ? '' : ` ${cuando()}`}. Al anotar un gasto, la app guarda dónde estás.</p>
      ${r.sinLugar ? `<div class="mg-sub">${r.sinLugar} gasto${r.sinLugar === 1 ? '' : 's'} sin lugar · <button type="button" class="mg-link" data-sinlugar>Ponerles lugar</button></div>` : ''}
    </section>`;
  }
  return `<section class="card mg-resumen">
    <div class="mg-fila"><span class="c-muted">Con ubicación ${cuando()}</span><b>${soles(r.conLugar)} · ${r.n} gasto${r.n === 1 ? '' : 's'}</b></div>
    ${r.sinLugar ? `<div class="mg-sub">${r.sinLugar} gasto${r.sinLugar === 1 ? '' : 's'} sin lugar · <button type="button" class="mg-link" data-sinlugar>Ponerles lugar</button></div>` : ''}
  </section>`;
}

function htmlLugar(p) {
  const n = p.movs.length;
  const nombre = p.lugar ? p.lugar.nombre : 'Lugar sin nombre';
  const sub = p.lugar
    ? `${p.lugar.referencia || p.lugar.direccion ? esc(p.lugar.referencia || p.lugar.direccion) + ' · ' : ''}${veces(p)} ${cuando()}`
    : `${veces(p)} ${cuando()} · <button type="button" class="mg-link" data-nombrar>Ponerle nombre</button>`;
  return `<section class="card mg-lugar">
    <div class="mg-lugar-cab">
      ${p.lugar ? `<button type="button" class="mg-ico" data-editar aria-label="Cambiar nombre o ícono">${emojiDePunto(p)}</button>` : `<span class="mg-ico" aria-hidden="true">${emojiDePunto(p)}</span>`}
      <div class="medio"><strong>${esc(nombre)}</strong><div class="sub">${sub}</div></div>
      <strong class="total">${soles(p.total)}</strong>
    </div>
    ${(ver.todosMovs ? p.movs : p.movs.slice(0, MOVS_VISIBLES)).map(t => `
      <button type="button" class="mg-mov" data-tx="${esc(t.id)}">
        <span class="izq"><span class="d">${esc(t.descripcion)}</span><span class="f">${diaCorto(t.fecha)}</span></span>
        <span class="der"><b>${soles(t.monto_cent)}</b><span aria-hidden="true">›</span></span>
      </button>`).join('')}
    ${n > MOVS_VISIBLES ? `<button type="button" class="btn btn-texto mg-mas" data-movs>${ver.todosMovs ? 'Ver menos' : `Ver los ${n}`}</button>` : ''}
    <div class="mg-pie">
      <span>Promedio por compra: <b>${soles(Math.round(p.total / n))}</b></span>
      <a href="${enlaceComoLlegar(p.lat, p.lng)}" target="_blank" rel="noopener">Cómo llegar ›</a>
    </div>
  </section>`;
}

function htmlRanking() {
  if (!puntos.length) {
    return '';
  }
  const porVeces = ver.orden === 'veces', valor = p => porVeces ? p.movs.length : p.total;
  const orden = porVeces ? [...puntos].sort((a, b) => b.movs.length - a.movs.length || b.total - a.total) : puntos;
  const max = valor(orden[0]);
  const visibles = ver.todos ? orden : orden.slice(0, VISIBLES);
  const conclusion = conclusionLugares(puntos, esc);
  return `
    <section class="card mg-rank">
      <div class="mg-rank-tit"><strong>Lugares</strong><button type="button" class="mg-link" data-orden aria-label="Ordenar: ahora ${porVeces ? 'por veces' : 'por monto'}">${porVeces ? 'Por veces' : 'Por monto'} ▾</button></div>
      ${visibles.map((p, i) => `
        <button type="button" class="mg-rank-fila" data-punto="${esc(p.clave)}">
          <span class="pos">${i + 1}</span>
          <span class="emo" aria-hidden="true">${emojiDePunto(p)}</span>
          <span class="medio">
            <span class="nom">${esc(p.lugar ? p.lugar.nombre : 'Lugar sin nombre')}</span>
            <span class="pista"><span style="width:${Math.max(3, valor(p) / max * 100)}%"></span></span>
            <span class="sub">${veces(p)}</span>
          </span>
          <strong>${soles(p.total)}</strong>
        </button>`).join('')}
      ${puntos.length > VISIBLES ? `<button type="button" class="btn btn-texto mg-mas" data-todos>${ver.todos ? 'Ver menos' : `Ver los ${puntos.length} lugares`}</button>` : ''}
    </section>
    ${conclusion ? `<div class="aviso bien"><strong>${conclusion}</strong></div>` : ''}
    ${puntos.length > 1 ? '<p class="mg-nota">También se ordena por veces, para ver dónde vas más seguido.</p>' : ''}
    ${htmlResumen()}`;
}

/* ---------- Pines (agrupados cuando se tapan entre sí) ---------- */
function pintarPines() {
  if (!ui?.mapa) return;
  const { L, mapa, capa } = ui;
  capa.clearLayers();
  if (ver.modo === 'rutas') { if (rutas.length) pintarLineas(); return; }
  if (!puntos.length) return;
  const max = Math.max(...puntos.map(p => p.total));
  const tam = p => Math.round(24 + 16 * Math.sqrt(p.total / max));   // 24 a 40 px
  // Zona de color: más grande y más intensa donde se gastó más
  const zona = (lat, lng, total) => {
    const f = total / max, d = Math.round(92 + 98 * Math.sqrt(f)), a = .3 + .32 * f;
    capa.addLayer(L.marker([lat, lng], { interactive: false, keyboard: false, zIndexOffset: -500,
      icon: L.divIcon({ className: 'mg-pin-caja', html: `<span class="mg-zona" style="width:${d}px;height:${d}px;--a:${a.toFixed(2)};--b:${(a * .55).toFixed(2)}"></span>`, iconSize: null }) }));
  };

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
      const sel = ver.sel ? p.clave === ver.sel : p === puntos[0];
      zona(p.lat, p.lng, p.total);
      const m = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ className: 'mg-pin-caja', html: `<span class="mg-pin${sel ? ' sel' : ''}" style="min-width:${s}px;height:${s}px">${solesRedondo(p.total)}</span>`, iconSize: null }),
        keyboard: true, title: `${p.lugar ? p.lugar.nombre : 'Lugar sin nombre'}: ${soles(p.total)}`, zIndexOffset: sel ? 1000 : Math.round(p.total / max * 100),
      });
      m.on('click', e => { L.DomEvent.stopPropagation(e); seleccionar(p.clave); });
      capa.addLayer(m);
    } else {
      const lat = g.puntos.reduce((s, x) => s + x.lat, 0) / g.puntos.length;
      const lng = g.puntos.reduce((s, x) => s + x.lng, 0) / g.puntos.length;
      zona(lat, lng, Math.min(max, g.puntos.reduce((s, x) => s + x.total, 0)));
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
  const ruta = ver.modo === 'rutas' && rutas.find(r => r.clave === ver.ruta);
  if (ruta) { encuadrarPuntos(L, mapa, ruta.puntos); mostrarPedirUbicacion(false); return; }
  if (pedido) { mapa.setView([pedido.lat, pedido.lng], 16, { animate: false }); pedido = null; mostrarPedirUbicacion(false); return; }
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
  ver.sel = clave; ver.todosMovs = false;
  const cont = ui.root.parentElement;
  pintar(cont);
  const p = puntos.find(x => x.clave === clave);
  if (p) ui.mapa.panTo([p.lat, p.lng]);
}

/* ---------- Toques ---------- */
function conectar(cont) {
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
    if (b.dataset.tx) { const t = estado.transacciones.find(x => x.id === b.dataset.tx); if (t) abrirMovimiento(t); return; }
    if (b.dataset.modo) { ver.modo = b.dataset.modo; ver.sel = null; ui.encuadrado = false; pintar(cont); return; }
    if (b.dataset.clave) { ver.ruta = b.dataset.clave; ui.encuadrado = false; pintar(cont); cont.querySelector('#mgMapa').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (b.dataset.rango) { ver.rango = b.dataset.rango; ver.sel = null; ver.todos = false; ui.encuadrado = false; avisar(); return; }
    if (b.hasAttribute('data-orden')) { ver.orden = ver.orden === 'monto' ? 'veces' : 'monto'; pintar(cont); return; }
    if (b.hasAttribute('data-movs')) { ver.todosMovs = !ver.todosMovs; pintar(cont); return; }
    if (b.hasAttribute('data-todos')) { ver.todos = !ver.todos; pintar(cont); return; }
    if (b.hasAttribute('data-ubicar')) { irAMiUbicacion(true); return; }
    if (b.hasAttribute('data-sinlugar')) { abrirLugaresDeAntes(); return; }
    if (b.hasAttribute('data-nombrar')) { const p = puntos.find(x => x.clave === ver.sel); if (p) abrirNombrar(p); return; }
    if (b.hasAttribute('data-editar')) { const p = puntos.find(x => x.clave === ver.sel); if (p?.lugar) abrirNombrar(p); }
  };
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
        <label for="lgRef">Referencia <span class="ayuda">(opcional)</span></label>
        <input id="lgRef" class="entrada" maxlength="120" placeholder="Ej: al costado de la botica" value="${esc(existente?.referencia || '')}" />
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
        const nombre = hoja.querySelector('#lgNombre').value.trim(), referencia = hoja.querySelector('#lgRef').value.trim();
        if (!nombre) { hoja.querySelector('#eLg').textContent = 'Escribe un nombre'; return; }
        try {
          if (existente) await editarLugar(existente, { nombre, icono, referencia });
          else {
            const lugar = await crearLugar({ nombre, icono, lat: p.lat, lng: p.lng, direccion: sugerido.direccion || '', referencia });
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
