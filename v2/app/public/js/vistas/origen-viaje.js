/* ============================================================
   "¿De dónde vienes?": el recorrido de un pasaje que se paga al llegar.
   · El destino es donde está el teléfono: un lugar guardado, el que dice
     el mapa o, si el mapa no lo halla, uno al que se le pone nombre.
   · El origen siempre lo toca la persona; no se marca solo.
   · Si la ruta es nueva se puede guardar; si ya existe, se reconoce.
   También: por qué un pasaje costó distinto (crearMotivo).
   ============================================================ */

import { estado } from '../estado.js';
import { nuevoId } from '../db.js';
import { MOTIVOS, claveRuta, nombreRuta, escribirViaje, viajeDe } from '../rutas.js';
import { lugarEn, lugaresCercanos } from '../lugares.js';
import { crearLugar } from '../lugar-acciones.js';
import { ubicacionActual, buscarDireccion } from '../ubicacion.js';
import { soles, esc, normalizar } from '../formato.js';
import { icono } from '../iconos.js';
import { crearSelectorMapa } from './lugar-mapa.js';
import { chipsMedio, lugaresOrdenados, montarElegir } from './viaje-campo.js';

const lugarDe = id => estado.lugares.find(l => l.id === id) || null;
const SUGERIDOS = 3;

/* ---------- ¿Por qué costó distinto? ---------- */
/** Elemento que conserva lo elegido aunque la pantalla se redibuje. valor(): "🌧️ Lluvia" o ''. */
export function crearMotivo() {
  let elegido = '', texto = '';
  const el = document.createElement('div');
  el.className = 'campo ov-motivo';
  const pintar = () => {
    el.innerHTML = `<span class="sm-tit">¿POR QUÉ? (OPCIONAL)</span>
      <div class="chips ov-chips" role="radiogroup" aria-label="¿Por qué costó distinto?">${[...MOTIVOS, 'Otro'].map(m => `<button type="button" class="chip" role="radio" data-motivo="${m}" aria-checked="${m === elegido}">${m}</button>`).join('')}</div>
      ${elegido === 'Otro' ? `<input class="entrada" data-motivo-otro maxlength="60" placeholder="Ej: llevaba bultos" aria-label="¿Por qué?" value="${esc(texto)}" />` : ''}`;
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-motivo]');
    if (!b) return;
    elegido = elegido === b.dataset.motivo ? '' : b.dataset.motivo;
    pintar();
    (el.querySelector('[data-motivo-otro]') || [...el.querySelectorAll('[data-motivo]')].find(x => x.dataset.motivo === b.dataset.motivo)).focus();
  });
  el.addEventListener('input', e => { if (e.target.matches('[data-motivo-otro]')) texto = e.target.value; });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-motivo-otro]')) e.preventDefault(); });
  pintar();
  const limpio = () => texto.replace(/·/g, '-').replace(/\s+/g, ' ').trim();
  return { el, valor: () => elegido === 'Otro' ? (limpio() ? `📝 ${limpio()}` : '') : elegido };
}
/** "S/ 1.00 más" | "S/ 0.50 menos" */
export const diferencia = (cent, precio) => `${soles(Math.abs(cent - precio))} ${cent > precio ? 'más' : 'menos'}`;

/* ---------- El recorrido ---------- */
/** Los lugares para "¿De dónde vienes?": primero el último donde estuvo. */
function sugeridos(excluir) {
  const yo = estado.usuario?.email;
  const ultimo = estado.transacciones.filter(t => t.tipo === 'Gasto' && t.creado_por === yo && t.lugar_id && t.lugar_id !== excluir && lugarDe(t.lugar_id))
    .reduce((m, t) => !m || (t.fecha + t.creado_en) > (m.fecha + m.creado_en) ? t : m, null);
  const xs = lugaresOrdenados().filter(l => l.id !== excluir);
  const l = ultimo && lugarDe(ultimo.lugar_id);
  return (l ? [l, ...xs.filter(x => x !== l)] : xs).slice(0, SUGERIDOS);
}
/** El medio del último viaje: casi siempre es el mismo. */
function medioHabitual() {
  let u = null;
  for (const t of estado.transacciones) if (viajeDe(t) && (!u || t.fecha + t.creado_en > u.fecha + u.creado_en)) u = t;
  return u ? viajeDe(u).medio : 'moto';
}

/**
 * monto(): céntimos del pago. aqui: el teléfono está en el destino (pago recién hecho).
 * ofrecerAqui: se ofrece "Estoy aquí" como destino, sin ponerlo solo (anotado a mano).
 * alCambiar(): cambió algo del recorrido.
 */
export function montarViajeNuevo(caja, { monto, aqui = false, ofrecerAqui = false, alCambiar = () => {} }) {
  const s = {
    origen: '', destino: '',
    nuevo: null,          // destino sin guardar: { lat, lng, nombre, direccion, como: 'mapa' | 'elegido' | 'mano' }
    estaAqui: false, buscando: false, cerca: null,
    medio: medioHabitual(), medioTocado: false, guardar: true, vuelta: false,
    panel: '',            // '' | origen | destino | otro-origen | otro-destino | nombre | mapa
  };
  const motivo = crearMotivo();
  let panel = null, turno = 0;

  async function dondeEstoy(poner) {
    const mio = ++turno;
    if (poner) { s.buscando = true; pintar(); }
    let p = null;
    try { p = await ubicacionActual({ timeout: 10000, maximumAge: 30000 }); } catch { /* sin permiso o sin señal: se elige a mano */ }
    if (mio !== turno || !caja.isConnected) return;
    s.buscando = false;
    if (p) {
      const punto = { lat: p.lat, lng: p.lng }, l = lugarEn(estado.lugares, punto);
      s.cerca = l ? { id: l.id, nombre: l.nombre } : { nuevo: { ...punto, nombre: '', direccion: '', como: 'mano' }, nombre: '' };
      if (!l) nombrar(s.cerca.nuevo);
      if (poner && !s.destino && !s.nuevo) usarAqui();
    }
    pintar();
  }
  /** Primero se busca en el mapa; si no lo halla, queda para ponerlo a mano. */
  function nombrar(n) {
    n.buscando = true;
    buscarDireccion(n.lat, n.lng).then(d => {
      n.buscando = false;
      n.direccion = d.direccion || '';
      if (d.nombre && !n.nombre) { n.nombre = d.nombre; n.como = 'mapa'; }
      if (s.cerca?.nuevo === n) s.cerca.nombre = d.nombre || d.direccion;
      if (caja.isConnected) pintar();
    });
  }
  function usarAqui() {
    if (s.cerca.id) { s.destino = s.cerca.id; s.nuevo = null; if (s.origen === s.destino) s.origen = ''; }
    else { s.nuevo = s.cerca.nuevo; s.destino = ''; }
    s.estaAqui = true;
  }

  const hayDestino = () => !!(s.destino || s.nuevo);
  const nombreNuevo = () => s.nuevo?.nombre.trim().replace(/\s+/g, ' ') || '';
  const completo = () => !!s.origen && !!(s.destino || nombreNuevo());
  const nombreDestino = () => lugarDe(s.destino)?.nombre || nombreNuevo();
  const buscarRuta = (puntos, medio) => estado.rutas.find(r => claveRuta(r) === claveRuta({ puntos, medio })) || null;
  const rutaIgual = () => s.origen && s.destino ? buscarRuta([s.origen, s.destino], s.medio) : null;
  const hayVuelta = () => s.origen && s.destino ? buscarRuta([s.destino, s.origen], s.medio) : null;
  /** Al completar el recorrido, si esa ruta se hace en un solo medio, es ese. */
  function verMedio() {
    if (s.medioTocado || !s.origen || !s.destino) return;
    const xs = estado.rutas.filter(r => r.puntos.length === 2 && r.puntos[0] === s.origen && r.puntos[1] === s.destino);
    const x = xs.find(r => r.precio_cent === monto()) || (xs.length === 1 ? xs[0] : null);
    if (x) s.medio = x.medio;
  }

  const punto = (rol, titulo, sub, { fin = false, falta = false } = {}) => `
    <div class="vj-punto"><span class="ov-bola${fin ? ' fin' : ''}" aria-hidden="true"></span>
      <button type="button" class="vj-lugar${falta ? ' falta' : ''}" data-ov="${rol}"><strong>${esc(titulo)}</strong><span>${esc(sub)}</span></button></div>`;
  const chip = (attr, texto, marcado = null) => `<button type="button" class="chip" ${attr}${marcado === null ? '' : ` aria-pressed="${marcado}"`}>${texto}</button>`;
  const casilla = (id, marcada, titulo, sub) => `
    <button type="button" class="card ov-casilla" data-ov="${id}" role="checkbox" aria-checked="${marcada}"><span class="casilla" aria-hidden="true">${icono.check(15)}</span>
      <span class="izq"><span class="t">${titulo}</span><span class="d" data-nombre-${id === 'guardar' ? 'ruta' : 'vuelta'}>${esc(sub)}</span></span></button>`;
  const textoVuelta = () => `${nombreDestino() || 'Lugar nuevo'} » ${lugarDe(s.origen)?.nombre}`;
  const textoRuta = () => `${lugarDe(s.origen)?.nombre} » ${nombreDestino() || 'Lugar nuevo'}${monto() ? ` · ${soles(monto())} de siempre` : ''}`;

  function htmlDestino() {
    if (s.buscando) return punto('destino', 'Buscando dónde estás…', 'Un momento', { fin: true });
    const l = lugarDe(s.destino);
    if (l) return punto('destino', l.nombre, s.estaAqui && !s.origen ? 'Estás aquí' : 'Destino', { fin: true });
    if (!s.nuevo) return punto('destino', '¿A dónde llegaste?', 'Toca un lugar', { fin: true, falta: true });
    const { como, direccion, buscando } = s.nuevo;
    if (como !== 'mano') return punto('destino', nombreNuevo() || 'Lugar nuevo', [como === 'mapa' ? '🗺️ Según el mapa' : '🗺️ Elegido en el mapa', direccion].filter(Boolean).join(' · '), { fin: true });
    return punto('destino', 'Lugar nuevo', buscando ? 'Buscando en el mapa…' : direccion ? `📍 Cerca de ${direccion}` : 'No lo tienes guardado', { fin: true, falta: true });
  }

  function htmlElegir(rol) {
    const xs = sugeridos(rol === 'origen' ? s.destino : s.origen), c = rol === 'destino' && s.cerca && (!s.cerca.id || s.cerca.id !== s.origen) ? s.cerca : null;
    return `<div class="chips ov-chips" role="group" aria-label="${rol === 'origen' ? '¿De dónde vienes?' : '¿A dónde llegaste?'}">
      ${c ? chip('data-ov="aqui"', `📍 Estoy aquí${c.nombre ? `: ${esc(c.nombre)}` : ''}`) : ''}
      ${xs.filter(l => l.id !== c?.id).map(l => chip(`data-poner="${rol}" data-id="${esc(l.id)}"`, `${esc(l.icono || '📍')} ${esc(l.nombre)}`, (rol === 'origen' ? s.origen : s.destino) === l.id)).join('')}
      ${chip(`data-ov="otro-${rol}"`, 'Otro lugar')}</div>
      ${rol === 'origen' && !s.origen && xs.length ? '<p class="mg-nota">Primero sale el último lugar donde estuviste. No se marca solo: tú lo confirmas.</p>' : ''}`;
  }

  function htmlResto() {
    const r = rutaIgual(), cent = monto(), n = s.nuevo;
    const lugar = !n ? '' : n.como === 'mano' || s.panel === 'nombre' ? `
      <div class="campo"><label for="ovNombre">¿Cómo se llama este lugar?</label><input id="ovNombre" class="entrada" maxlength="60" placeholder="Ej: Consultorio" autocomplete="off" value="${esc(n.nombre)}" /></div>
      <div class="chips ov-chips">${chip('data-ov="mapa"', 'Buscar en el mapa')}</div>` : `
      <div class="chips ov-chips">${chip('data-ov="si"', '✓ Sí, es aquí', true)}${chip('data-ov="nombre"', 'Cambiar nombre')}${chip('data-ov="mapa"', 'Buscar en el mapa')}</div>`;
    const ruta = r ? `<div class="aviso bien"><strong>Ya tienes esta ruta:</strong> ${soles(r.precio_cent)} de siempre.${cent && cent !== r.precio_cent ? ` ${aqui ? 'Hoy pagaste' : 'Pagaste'} ${diferencia(cent, r.precio_cent)}.` : ''}</div>${cent && cent !== r.precio_cent ? '<div data-motivo-aqui></div>' : ''}`
      : casilla('guardar', s.guardar, 'Guardar como ruta', textoRuta())
        + (s.guardar && !hayVuelta() ? casilla('vuelta', s.vuelta, 'Crear también la vuelta', textoVuelta()) : '');
    return `${lugar}<div class="chips ov-chips" role="radiogroup" aria-label="En qué viajaste">${chipsMedio(s.medio)}</div>${ruta}
      ${n ? `<p class="mg-nota">${n.como === 'mano' ? 'Queda entre tus lugares, y la próxima vez ya lo reconoce.' : 'Queda guardado entre tus lugares. La próxima vez ya lo reconoce.'}</p>` : ''}`;
  }

  function pintar() {
    // Mientras escribe el nombre, una respuesta del mapa no debe quitarle el teclado
    const escribia = document.activeElement?.id === 'ovNombre' && caja.contains(document.activeElement);
    panel?.cerrar(); panel = null;
    const l = lugarDe(s.origen), falta = !s.origen ? 'origen' : !hayDestino() && !s.buscando ? 'destino' : '';
    const ver = s.panel && s.panel !== 'nombre' ? s.panel : falta;
    caja.innerHTML = `<div class="card ov-rec">${punto('origen', l?.nombre || '¿De dónde vienes?', l ? 'Origen' : 'Toca un lugar', { falta: !l })}<div class="ov-linea" aria-hidden="true"></div>${htmlDestino()}</div>
      ${ver === 'origen' || ver === 'destino' ? htmlElegir(ver) : ver ? '<div class="lc-panel" data-panel></div>' : hayDestino() ? htmlResto() : ''}`;
    const sitio = caja.querySelector('[data-panel]');
    if (ver === 'mapa') {
      panel = crearSelectorMapa({ punto: () => s.nuevo, estaAqui: () => s.estaAqui, alElegir: p => {
        s.nuevo = { lat: p.lat, lng: p.lng, nombre: p.nombre || '', direccion: p.direccion || '', como: p.nombre ? 'elegido' : 'mano' };
        if (!p.nombre || !p.direccion) nombrar(s.nuevo);
        s.destino = ''; s.estaAqui = false; s.panel = ''; cambio();
      } });
      sitio.append(panel.el); panel.abrir();
    } else if (sitio) {
      const rol = ver.slice(5);
      panel = montarElegir(sitio, { excluir: [rol === 'origen' ? s.destino : s.origen].filter(Boolean), alElegir: id => poner(rol, id) });
    }
    caja.querySelector('[data-motivo-aqui]')?.replaceWith(motivo.el);
    if (escribia) { const i = caja.querySelector('#ovNombre'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    alCambiar();
  }
  const cambio = () => { verMedio(); pintar(); };
  function poner(rol, id) {
    if (rol === 'origen') s.origen = id; else { s.destino = id; s.nuevo = null; s.estaAqui = false; turno++; s.buscando = false; }
    s.panel = ''; cambio();
  }

  caja.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.closest('[data-panel]')) { if (s.panel === 'mapa' && b.dataset.lugar && b.dataset.lugar !== s.origen) poner('destino', b.dataset.lugar); return; }
    if (b.dataset.poner) { poner(b.dataset.poner, b.dataset.id); return; }
    if (b.dataset.medio) { s.medio = b.dataset.medio; s.medioTocado = true; pintar(); return; }
    const a = b.dataset.ov;
    if (!a) return;
    if (a === 'aqui') { usarAqui(); s.panel = ''; cambio(); }
    else if (a === 'guardar' || a === 'vuelta') { s[a] = !s[a]; pintar(); }
    else if (a === 'si') { s.panel = ''; pintar(); }
    else { s.panel = s.panel === a ? '' : a; pintar(); if (a === 'nombre') caja.querySelector('#ovNombre')?.select(); }
  });
  caja.addEventListener('input', e => {
    if (e.target.id !== 'ovNombre') return;
    s.nuevo.nombre = e.target.value;
    const sub = caja.querySelector('[data-nombre-ruta]');
    if (sub) sub.textContent = textoRuta();
    const vuelta = caja.querySelector('[data-nombre-vuelta]');
    if (vuelta) vuelta.textContent = textoVuelta();
    alCambiar();
  });
  // Enter en el nombre no debe enviar el formulario del gasto
  caja.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'ovNombre') { e.preventDefault(); e.target.blur(); } });

  /** El destino como lugar guardado; si es nuevo y tiene nombre, se crea una sola vez. */
  async function asentarDestino() {
    const n = s.nuevo, nombre = nombreNuevo();
    if (!n || !nombre) return;
    const igual = lugaresCercanos(estado.lugares, n, 150).find(x => normalizar(x.lugar.nombre) === normalizar(nombre));
    s.destino = (igual?.lugar || await crearLugar({ nombre, icono: '📍', lat: n.lat, lng: n.lng, direccion: n.direccion })).id;
    s.nuevo = null;
  }

  pintar();
  if (aqui || ofrecerAqui) dondeEstoy(aqui);
  return {
    completo, conOrigen: () => !!s.origen, medio: () => s.medio, refrescar: () => { if (!caja.contains(document.activeElement)) pintar(); },
    nombre: () => completo() ? `${lugarDe(s.origen)?.nombre} » ${nombreDestino()}` : '',
    error: () => !s.origen ? 'Elige de dónde vienes, o toca “Sin recorrido”' : s.buscando ? 'Espera un momento: buscando dónde estás' : !hayDestino() ? 'Elige a dónde llegaste' : !completo() ? 'Ponle nombre al lugar donde llegaste' : '',
    cerrar: () => { turno++; panel?.cerrar(); panel = null; },
    async puntos() { await asentarDestino(); return [s.origen, s.destino]; },
    /** Lo que se guarda: { viaje, ubicacion, nombre, motivo, rutas: filas nuevas para guardar con el gasto }. */
    async preparar(cent) {
      // Sin origen no se crean lugares que nadie nombró: solo queda dónde fue
      if (s.origen || s.nuevo?.como === 'mano' || s.nuevo?.como === 'elegido') await asentarDestino();
      const l = lugarDe(s.destino), puntos = [s.origen, s.destino];
      const ubicacion = l ? { lat: l.lat, lng: l.lng, lugar_id: l.id } : s.nuevo ? { lat: s.nuevo.lat, lng: s.nuevo.lng, lugar_id: '' } : null;
      if (!s.origen || !l || s.origen === s.destino) return { viaje: '', ubicacion, nombre: '', motivo: '', rutas: [] };
      const r = rutaIgual(), fila = p => ({ tabla: 'rutas', datos: { id: nuevoId(), puntos: p, medio: s.medio, precio_cent: cent } });
      return {
        viaje: escribirViaje({ medio: s.medio, puntos }, cent), ubicacion, nombre: nombreRuta(puntos, estado.lugares),
        motivo: r && r.precio_cent !== cent ? motivo.valor() : '',
        rutas: r || !s.guardar ? [] : [fila(puntos), ...(s.vuelta && !hayVuelta() ? [fila([...puntos].reverse())] : [])],
      };
    },
  };
}
