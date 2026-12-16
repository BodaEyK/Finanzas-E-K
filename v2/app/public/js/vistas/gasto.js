/* ============================================================
   Un gasto abierto: cuánto, cuándo y dónde fue, con su mini mapa.
   Desde aquí se edita o se ven los gastos del mismo sitio y cercanos.
   ============================================================ */

import { estado } from '../estado.js';
import { puntosDe, tieneUbicacion, SIN_LUGAR } from '../lugares.js';
import { crearMapa } from '../mapa-base.js';
import { buscarDireccion } from '../ubicacion.js';
import { soles, dolares, esc, hoyISO } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver } from '../ui.js';
import { icono } from '../iconos.js';
import { abrirRegistro } from './registro.js';
import { verEnMapa } from './mapa.js';
import { viajeDe, nombreRuta, MEDIOS } from '../rutas.js';
import { mapaRecorrido } from './viaje-campo.js';

const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };

/** Un gasto se abre con su detalle; un ingreso, directo para editar. */
export const abrirMovimiento = t => t.tipo === 'Gasto' ? abrirGasto(t) : abrirRegistro(t);

/** "sábado 12 dic, 18:20". La hora solo se sabe si el gasto vino de un aviso de pago. */
function cuando(t) {
  const otro = t.fecha.slice(0, 4) !== hoyISO().slice(0, 4);
  const d = new Date(`${t.fecha}T12:00`);
  const dia = `${d.toLocaleDateString('es-PE', { weekday: 'long' })} ${d.getDate()} ${d.toLocaleDateString('es-PE', { month: 'short' }).replace('.', '').toLowerCase()}${otro ? ` ${t.fecha.slice(0, 4)}` : ''}`;
  const visto = estado.avisos_vistos.find(v => v.ref_id === t.id);
  const aviso = visto && estado.avisos.find(a => a.id === visto.id);
  if (!aviso) return dia;
  const h = new Date(aviso.recibido_en);
  return `${dia}, ${h.getHours()}:${String(h.getMinutes()).padStart(2, '0')}`;
}

const gota = `<span class="mg-gota"><svg width="34" height="40" viewBox="0 0 24 28" aria-hidden="true"><path d="M12 27S3 17.6 3 11a9 9 0 0 1 18 0c0 6.6-9 16-9 16z" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="11" r="3.3" fill="#fff"/></svg></span>`;

const fila = (attr, ico, titulo, meta) => `
  <button type="button" class="mov" ${attr}><span class="tj-ico" aria-hidden="true">${ico}</span>
    <span class="izq"><span class="desc" style="display:block">${titulo}</span><span class="meta completa" style="display:block">${meta}</span></span></button>`;

export function abrirGasto(t) {
  const punto = tieneUbicacion(t) ? puntosDe(estado.transacciones, estado.lugares, () => true).find(p => p.movs.some(m => m.id === t.id)) : null;
  const lugar = estado.lugares.find(l => l.id === t.lugar_id) || null;
  const otros = punto ? punto.movs.filter(m => m.id !== t.id) : [];
  const conLugar = tieneUbicacion(t);
  const viaje = viajeDe(t);
  const deViaje = viaje && `${MEDIOS[viaje.medio].emoji} ${MEDIOS[viaje.medio].nombre}${viaje.tramos.length > 1 ? ` · ${viaje.tramos.length} tramos: ${viaje.tramos.map(x => soles(x)).join(' + ')}` : ''}`;

  abrirHoja({
    titulo: 'Gasto',
    cuerpo: `
      <section class="card ga-cab">
        <p class="meta">${esc(t.categoria)} · ${esc(cuando(t))}</p>
        <p class="tit">${esc(t.descripcion)}</p>
        <p class="cifra">${t.usd_cent ? dolares(t.usd_cent) : soles(t.monto_cent)}</p>
        ${t.usd_cent ? `<p class="meta">${soles(t.monto_cent)}</p>` : ''}
      </section>
      ${conLugar ? `
        <button type="button" class="card ga-mapa" data-cerca aria-label="Ver en el mapa">
          <span class="mg-mapa" id="gaMapa"></span>
          <span class="pie"><strong id="gaNombre">${esc(viaje ? nombreRuta(viaje.puntos, estado.lugares) : lugar?.nombre || 'Lugar sin nombre')}</strong><span id="gaDir">${esc(viaje ? deViaje : lugar?.direccion || '')}</span></span>
        </button>
        <div class="lista">
          ${otros.length ? fila('data-aqui', icono.pin(19), 'Otros gastos aquí', `${otros.length} compra${otros.length === 1 ? '' : 's'} · ${soles(otros.reduce((s, m) => s + m.monto_cent, 0))}`) : ''}
          ${fila('data-cerca', icono.buscar(19), 'Ver los gastos cercanos', 'Abre el mapa en este punto')}
        </div>`
      : `<div class="lista">${fila('data-poner', icono.pin(19), 'Poner lugar', t.lugar_id === SIN_LUGAR ? 'Dijiste que este gasto no tiene lugar' : 'Todavía no aparece en el mapa')}</div>`}`,
    pie: '<button type="button" class="btn btn-primario btn-bloque" data-editar>Editar</button>',
    alMontar: hoja => {
      const al = (sel, fn) => hoja.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => luego(fn)));
      al('[data-editar]', () => abrirRegistro(estado.transacciones.find(x => x.id === t.id) || t));
      al('[data-poner]', () => abrirRegistro(t, null, { lugarAbierto: true }));
      al('[data-cerca]', () => verEnMapa(t));
      al('[data-aqui]', () => verEnMapa(punto, punto.clave));
      if (conLugar) pintarMapa(hoja, t, lugar, viaje);
    },
  });
}

async function pintarMapa(hoja, t, lugar, viaje) {
  if (!viaje && !lugar?.direccion) buscarDireccion(t.lat, t.lng).then(d => {
    if (!lugar && d.nombre) hoja.querySelector('#gaNombre').textContent = d.nombre;
    hoja.querySelector('#gaDir').textContent = d.direccion;
  });
  const caja = hoja.querySelector('#gaMapa');
  try {
    if (viaje && viaje.puntos.every(p => estado.lugares.some(l => l.id === p))) { await mapaRecorrido(caja, viaje.puntos); return; }
    const { L, mapa } = await crearMapa(caja, { centro: t, zoom: 16, interactivo: false });
    L.marker([t.lat, t.lng], { icon: L.divIcon({ className: 'mg-pin-caja', html: gota, iconSize: null }), interactive: false, keyboard: false }).addTo(mapa);
  } catch {
    caja.innerHTML = '<span class="ayuda mg-sinmapa">No se pudo cargar el mapa. Revisa tu conexión.</span>';
  }
}
