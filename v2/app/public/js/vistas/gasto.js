/* ============================================================
   Un gasto abierto: cuánto, cuándo y dónde fue, con su mini mapa.
   Desde aquí se edita o se ven los gastos del mismo sitio y cercanos.
   ============================================================ */

import { estado, nombreDe } from '../estado.js';
import { puntosDe, tieneUbicacion, SIN_LUGAR } from '../lugares.js';
import { crearMapa, GOTA } from '../mapa-base.js';
import { buscarDireccion } from '../ubicacion.js';
import { soles, dolares, centimosATexto, esc, hoyISO } from '../formato.js';
import { textoHora, anotadoEn, hora12 } from '../momento.js';
import { conQue, canalDe } from '../cuentas.js';
import { abrirHoja, cerrarHojaYVolver } from '../ui.js';
import { icono } from '../iconos.js';
import { abrirRegistro } from './registro.js';
import { puedeAdjuntar, adjuntarA } from './adjuntar.js';
import { verEnMapa } from './mapa.js';
import { viajeDe, nombreRuta, MEDIOS } from '../rutas.js';
import { mapaRecorrido } from './viaje-campo.js';
import { esMio, dueno } from '../personas.js';
import { cajaDe, gastoDeCaja, nombreCortoNegocio } from '../negocio.js';

const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };

/** Un gasto se abre con su detalle; un ingreso, directo para editar. */
export const abrirMovimiento = t => {
  const gasto = gastoDeCaja(t, estado.transacciones) || (t.tipo === 'Gasto' ? t : null);   // un "A la casa" unido a su gasto
  return gasto ? abrirGasto(gasto) : abrirRegistro(t);
};

/** "sábado 12 dic" o, corto, "sáb 12 dic" */
function diaLargo(iso, weekday = 'long') {
  const otro = iso.slice(0, 4) !== hoyISO().slice(0, 4), d = new Date(`${iso}T12:00`);
  return `${d.toLocaleDateString('es-PE', { weekday }).replace('.', '')} ${d.getDate()} ${d.toLocaleDateString('es-PE', { month: 'short' }).replace('.', '').toLowerCase()}${otro ? ` ${iso.slice(0, 4)}` : ''}`;
}

/** Los datos del gasto, uno por línea: [nombre, valor] */
function datosDe(t, viaje) {
  const mio = esMio(t), ajeno = !!t.creado_por && t.creado_por !== estado.usuario?.email, anotado = anotadoEn(t), caja = cajaDe(t, estado.transacciones);
  const negocio = caja && estado.negocios.find(n => n.id === caja.negocio_id);
  const notas = canalDe(t) === 'plin' ? (t.notas || '').replace(/^plin\s*(·\s*)?/i, '') : t.notas;
  return [
    viaje && ['Recorrido', nombreRuta(viaje.puntos, estado.lugares)],
    viaje && ['En qué', `${MEDIOS[viaje.medio].emoji} ${MEDIOS[viaje.medio].nombre}${viaje.tramos.length > 1 ? ` · ${viaje.tramos.map(centimosATexto).join(' + ')}` : ''}`],
    !mio && ['Quién pagó', dueno(t)],
    [mio ? 'Con qué pagaste' : 'Con qué pagó', caja ? `Plata de ${nombreCortoNegocio(negocio)}, ${caja.medio === 'yape' ? 'por Yape' : 'en efectivo'}` : conQue(t, estado.cuentas, mio ? 'tu' : 'su').largo],
    ['Evento', t.evento],
    ['Notas', notas],
    (anotado || ajeno) && ['Anotado', [anotado && `${diaLargo(anotado.dia, 'short')}, ${hora12(anotado.hm)}`, ajeno && `por ${nombreDe(t.creado_por)}`].filter(Boolean).join(' ')],
  ].filter(x => x && x[1]);
}

const fila = (attr, ico, titulo, meta) => `
  <button type="button" class="mov" ${attr}><span class="tj-ico" aria-hidden="true">${ico}</span>
    <span class="izq"><span class="desc" style="display:block">${titulo}</span><span class="meta completa" style="display:block">${meta}</span></span></button>`;

export function abrirGasto(t) {
  const punto = tieneUbicacion(t) ? puntosDe(estado.transacciones, estado.lugares, () => true).find(p => p.movs.some(m => m.id === t.id)) : null;
  const lugar = estado.lugares.find(l => l.id === t.lugar_id) || null;
  const otros = punto ? punto.movs.filter(m => m.id !== t.id) : [];
  const conLugar = tieneUbicacion(t);
  const viaje = viajeDe(t);
  const datos = datosDe(t, viaje), hora = textoHora(t);
  const htmlDatos = datos.length ? `<dl class="card ga-datos">${datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '';

  abrirHoja({
    titulo: 'Gasto',
    cuerpo: `
      <section class="card ga-cab">
        <p class="meta">${esc(t.categoria)} · ${esc(diaLargo(t.fecha))}${hora ? `, ${esc(hora)}` : ''}</p>
        <p class="tit">${esc(t.descripcion)}</p>
        <p class="cifra">${t.usd_cent ? dolares(t.usd_cent) : soles(t.monto_cent)}</p>
        ${t.usd_cent ? `<p class="meta">${soles(t.monto_cent)}</p>` : ''}
      </section>
      ${conLugar ? `
        <button type="button" class="card ga-mapa${viaje ? ' solo' : ''}" data-cerca aria-label="Ver en el mapa">
          <span class="mg-mapa" id="gaMapa"></span>
          ${viaje ? '' : `<span class="pie"><strong id="gaNombre">${esc(lugar?.nombre || 'Lugar sin nombre')}</strong><span id="gaDir">${esc(lugar?.direccion || '')}</span></span>`}
        </button>
        ${htmlDatos}
        <div class="lista">
          ${otros.length ? fila('data-aqui', icono.pin(19), 'Otros gastos aquí', `${otros.length} compra${otros.length === 1 ? '' : 's'} · ${soles(otros.reduce((s, m) => s + m.monto_cent, 0))}`) : ''}
          ${fila('data-cerca', icono.buscar(19), 'Ver los gastos cercanos', 'Abre el mapa en este punto')}
        </div>`
      : `${htmlDatos}<div class="lista">${fila('data-poner', icono.pin(19), 'Poner lugar', t.lugar_id === SIN_LUGAR ? 'Dijiste que este gasto no tiene lugar' : 'Todavía no aparece en el mapa')}</div>`}`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" data-editar>Editar</button>
      ${puedeAdjuntar(t) ? `<button type="button" class="btn btn-secundario btn-bloque" data-adjuntar>${icono.recibo(18)}Adjuntar boleta</button>` : ''}`,
    alMontar: hoja => {
      const al = (sel, fn) => hoja.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => luego(fn)));
      al('[data-editar]', () => abrirRegistro(estado.transacciones.find(x => x.id === t.id) || t));
      al('[data-adjuntar]', () => adjuntarA(t));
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
    L.marker([t.lat, t.lng], { icon: L.divIcon({ className: 'mg-pin-caja', html: GOTA, iconSize: null }), interactive: false, keyboard: false }).addTo(mapa);
  } catch {
    caja.innerHTML = '<span class="ayuda mg-sinmapa">No se pudo cargar el mapa. Revisa tu conexión.</span>';
  }
}
