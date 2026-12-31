/* ============================================================
   Rutas: tus viajes de siempre y cuánto gastas en moverte.
   · Anotar un viaje con un toque (desde +), para hoy u otro día.
   · Crear una ruta, con paradas y su vuelta.
   · El mes: por medio de transporte y por ruta.
   · Ponerles ruta a los pasajes de antes, por grupos.
   ============================================================ */

import { estado, guardarNegocio, guardarJuntos } from '../estado.js';
import { nuevoId } from '../db.js';
import { MEDIOS, SIN_RUTA, conMotivo, montosSugeridos, precioNuevo, claveRuta, nombreRuta, ordenarRutas, resumenViajes, ahorroPosible, pasajesSinRuta, gruposSinRuta, escribirViaje, viajeDe } from '../rutas.js';
import { enRango } from '../lugares.js';
import { porRevisar, misCuentas } from '../revisar.js';
import { soles, esc, hoyISO, mesActual, mesSolo, fechaCorta, fechaBoton, aCentimos, centimosATexto } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { guardarDirecto } from './por-revisar.js';
import { crearMotivo, diferencia } from './origen-viaje.js';
import { filaRuta, chipsMedio, montarPuntos, lugaresOrdenados } from './viaje-campo.js';
import { abrirLugar } from './lugar-editar.js';
import { ultimaCuenta } from './pago-campo.js';
import { canalDe } from '../cuentas.js';
import { cuantos, abrirListaDeGastos } from './lugares-antes.js';

const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
const GRUPOS_VISIBLES = 4, LUGARES_VISIBLES = 6;
let todosLugares = false;
const misRutas = () => ordenarRutas(estado.rutas, estado.transacciones, hoyISO());
const nombre = r => nombreRuta(r.puntos, estado.lugares);
const unidades = (n, una, varias) => `${n} ${n === 1 ? una : varias}`;
/** El gasto de un viaje queda en su destino: ahí se paga. */
const destinoDe = puntos => {
  const l = estado.lugares.find(x => x.id === puntos.at(-1));
  return l ? { lat: l.lat, lng: l.lng, lugar_id: l.id } : { lat: '', lng: '', lugar_id: '' };
};
const ayerISO = () => { const d = new Date(`${hoyISO()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

/* ---------- Anotar con un toque ---------- */
/** De qué cuenta salió la última vez ese viaje; si no, la del último pasaje o la del último gasto. */
function cuentaHabitual(clave) {
  const mias = new Set(misCuentas().map(c => c.id));
  const xs = estado.transacciones.filter(t => t.cuenta_id && mias.has(t.cuenta_id) && t.categoria === 'Transporte')
    .sort((a, b) => (b.fecha + b.actualizado_en).localeCompare(a.fecha + a.actualizado_en));
  const t = xs.find(x => { const v = viajeDe(x); return v && claveRuta(v) === clave; }) || xs[0];
  return t ? { cuenta_id: t.cuenta_id, canal: canalDe(t) } : ultimaCuenta();
}

async function anotar(r, fecha, cent = r.precio_cent, motivo = '') {
  const viaje = escribirViaje(r, cent), texto = `${nombre(r)}, ${soles(cent)} anotado`;
  // Si el celular ya avisó de ese pago, se anota con él y no queda repetido en "Por revisar"
  const x = porRevisar().find(y => y.tipo === 'pago' && !y.repetido && y.pago.sentido === 'salio' && !y.pago.usd && y.pago.cent === cent && y.fecha === fecha);
  if (x) {
    await guardarDirecto(x, 'Transporte', { descripcion: nombre(r), ubicacion: destinoDe(r.puntos), viaje, motivo, texto: `${texto}, con su aviso de pago` });
    return;
  }
  const id = nuevoId();
  await guardarJuntos([{ tabla: 'transacciones', datos: {
    id, fecha, descripcion: nombre(r).slice(0, 120), categoria: 'Transporte', tipo: 'Gasto', monto_cent: cent, notas: conMotivo(motivo), evento: '',
    boleta_id: '', producto_id: '', cantidad: 0, negocio_id: '', medio: '', ...destinoDe(r.puntos),
    tarjeta_id: '', usd_cent: 0, usado_por: '', recurrente_id: '', ...cuentaHabitual(claveRuta(r)), viaje,
  } }]);
  aviso(fecha === hoyISO() ? texto : `${texto} (${fechaCorta(fecha).toLowerCase()})`, { accion: 'Deshacer', ms: 8000,
    alAccion: () => guardarJuntos([{ tabla: 'transacciones', datos: { id }, borrar: true }]) });
}

/** Esta vez costó distinto: solo cambia este viaje. */
function abrirPrecio(r, fecha) {
  const pagados = estado.transacciones.filter(t => { const v = viajeDe(t); return v && claveRuta(v) === claveRuta(r); })
    .sort((a, b) => (b.fecha + b.creado_en).localeCompare(a.fecha + a.creado_en)).map(t => t.monto_cent);
  const motivo = crearMotivo(), sugeridos = montosSugeridos(r.precio_cent, pagados);
  abrirHoja({
    titulo: '¿Cuánto pagaste?',
    cuerpo: `
      <p class="rt-cual">${MEDIOS[r.medio].emoji} ${esc(nombre(r))}${fecha === hoyISO() ? '' : ` <span class="c-muted">· ${esc(fechaCorta(fecha).toLowerCase())}</span>`}</p>
      <div class="monto-grande rt-pagaste"><span aria-hidden="true">S/</span><input id="rtPagado" inputmode="decimal" autocomplete="off" aria-label="Cuánto pagaste" value="${centimosATexto(r.precio_cent)}" /></div>
      <div class="chips ov-chips" role="group" aria-label="Montos sugeridos">${sugeridos.map(c => `<button type="button" class="chip" data-cent="${c}" aria-pressed="false">${soles(c)}</button>`).join('')}</div>
      <div id="rtMotivo"></div>
      <div class="aviso bien" id="rtDif" hidden></div>
      <div class="error-campo" id="rtErrPago" aria-live="polite"></div>`,
    pie: '<button type="button" class="btn btn-primario btn-bloque" id="rtAnotar"></button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s), campo = $('#rtPagado'), leer = () => aCentimos(campo.value) || 0;
      $('#rtMotivo').replaceWith(motivo.el);
      const pintar = () => {
        const cent = leer(), distinto = cent > 0 && cent !== r.precio_cent;
        hoja.querySelectorAll('[data-cent]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.cent) === cent)));
        motivo.el.hidden = !distinto; $('#rtDif').hidden = !distinto;
        if (distinto) $('#rtDif').innerHTML = `${diferencia(cent, r.precio_cent)} que siempre. <strong>El precio de la ruta sigue en ${soles(r.precio_cent)}.</strong>`;
        $('#rtAnotar').textContent = cent ? `Anotar ${soles(cent)}` : 'Anotar';
        $('#rtErrPago').textContent = '';
      };
      hoja.addEventListener('click', e => { const b = e.target.closest('[data-cent]'); if (b) { campo.value = centimosATexto(Number(b.dataset.cent)); pintar(); } });
      campo.addEventListener('input', pintar);
      campo.addEventListener('focus', () => campo.select());
      campo.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#rtAnotar').click(); } });
      $('#rtAnotar').addEventListener('click', async e => {
        const cent = leer();
        if (!cent) { $('#rtErrPago').textContent = 'Escribe cuánto pagaste'; campo.focus(); return; }
        e.currentTarget.disabled = true;      // un doble toque no lo anota dos veces
        cerrarHojaYVolver();
        try { await anotar(r, fecha, cent, cent !== r.precio_cent ? motivo.valor() : ''); } catch (x) { console.error(x); aviso('No se pudo guardar'); }
      });
      pintar();
    },
  });
}

/* ---------- ¿Cambió el precio de siempre? ---------- */
// "No, fue por esos días": se vuelve a preguntar recién con tres viajes nuevos
const CLAVE_NO = 'rutas-precio-no';
const respuestasNo = () => { try { return JSON.parse(localStorage.getItem(CLAVE_NO)) || {}; } catch { return {}; } };
const preciosPorConfirmar = rutas => {
  const no = respuestasNo();
  return rutas.map(r => ({ r, p: precioNuevo(r, estado.transacciones) })).filter(x => x.p && !x.p.ids.includes(no[x.r.id]));
};
const htmlPrecios = xs => xs.map(({ r, p }) => `
  <section class="card rt-subio"><p class="t">${MEDIOS[r.medio].emoji} ${esc(nombre(r))}</p>
    <div class="aviso warn"><strong>Tus 3 últimos viajes costaron ${soles(p.cent)}.</strong> ¿Ese es el nuevo precio de siempre?</div>
    <button type="button" class="btn btn-primario btn-bloque" data-precio-si="${esc(r.id)}">Sí, cambiar a ${soles(p.cent)}</button>
    <button type="button" class="btn btn-borde btn-bloque" data-precio-no="${esc(r.id)}">No, fue por esos días</button></section>`).join('');
const rangoPagado = movs => {
  const xs = movs.map(t => t.monto_cent), a = Math.min(...xs), b = Math.max(...xs);
  return a === b ? '' : ` · entre ${soles(a)} y ${soles(b)}`;
};

/** Fila para anotar: el nombre anota con el precio de siempre; el precio deja cambiarlo. */
const filaRapida = r => `
  <div class="rt-fila rt-doble"><button type="button" class="rt-anota" data-anotar="${esc(r.id)}"><span class="emo" aria-hidden="true">${MEDIOS[r.medio].emoji}</span>
      <span class="izq"><span class="t">${esc(nombre(r))}</span><span class="d">${MEDIOS[r.medio].nombre}${r.puntos.length > 2 ? ` · ${r.puntos.length - 1} tramos` : ''}</span></span></button>
    <button type="button" class="rt-cambia" data-precio="${esc(r.id)}" aria-label="${soles(r.precio_cent)}. Escribir otro precio">${soles(r.precio_cent)}${icono.lapiz(14)}</button></div>`;

/**
 * Lo primero al tocar +: qué día fue y tus rutas.
 * dia: { leer(), poner(fecha) } es la fecha del formulario, que es la misma.
 */
export function montarRapidas(caja, dia) {
  let todas = false, hecho = false;
  const pintar = () => {
    const rutas = misRutas(), xs = todas || rutas.length <= 4 ? rutas : rutas.slice(0, 3), f = dia.leer(), hoy = hoyISO(), ayer = ayerISO();
    if (!rutas.length) { caja.innerHTML = '<button type="button" class="lc-chip ancho" data-crear-ruta>🛺 Guardar un viaje de siempre</button>'; return; }
    const op = (v, t) => `<button type="button" role="radio" data-dia="${v}" aria-checked="${f === v}">${t}</button>`;
    caja.innerHTML = `
      <span class="etiqueta">¿Qué día fue?</span>
      <div class="segmento rt-dias" role="radiogroup" aria-label="¿Qué día fue?">${op(hoy, 'Hoy')}${op(ayer, 'Ayer')}
        <label class="rt-otro${f !== hoy && f !== ayer ? ' si' : ''}">${f !== hoy && f !== ayer ? esc(fechaBoton(f)) : 'Otro día'}<input type="date" value="${f}" max="${hoy}" aria-label="Otro día" data-otro-dia /></label></div>
      <span class="etiqueta">Tus rutas</span>
      ${xs.map(filaRapida).join('')}
      <p class="mg-nota"><strong>Toca el nombre:</strong> se anota con el precio de siempre.<br><strong>Toca el precio:</strong> escribes cuánto pagaste esta vez.</p>
      <div class="rt-pie">${rutas.length > xs.length ? '<button type="button" class="btn btn-texto" data-todas-rutas>Ver todas</button>' : ''}<button type="button" class="btn btn-texto" data-crear-ruta>+ Crear ruta</button></div>`;
  };
  caja.addEventListener('change', e => { if (e.target.matches('[data-otro-dia]') && e.target.value) dia.poner(e.target.value); });
  caja.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.dia) dia.poner(b.dataset.dia);
    else if (b.hasAttribute('data-todas-rutas')) { todas = true; pintar(); }
    else if (b.hasAttribute('data-crear-ruta')) luego(() => abrirRuta());
    else if (b.dataset.precio) {
      const r = estado.rutas.find(x => x.id === b.dataset.precio), fecha = dia.leer();
      if (r) luego(() => abrirPrecio(r, fecha));
    }
    else if (b.dataset.anotar) {
      const r = estado.rutas.find(x => x.id === b.dataset.anotar), fecha = dia.leer();
      if (!r || hecho) return;
      hecho = true;                 // un doble toque no lo anota dos veces
      cerrarHojaYVolver();
      try { await anotar(r, fecha); } catch (x) { console.error(x); aviso('No se pudo guardar'); }
    }
  });
  pintar();
  return { pintar };
}

/* ---------- Crear o cambiar una ruta ---------- */
/** alGuardar(ruta): por ejemplo, para seguir poniéndola en los pasajes de antes. */
export function abrirRuta(ruta = null, alGuardar = null) {
  const v = { puntos: ruta ? [...ruta.puntos] : ['', ''], medio: ruta?.medio || 'moto' };
  let vuelta = !ruta;
  abrirHoja({
    titulo: ruta ? 'Cambiar ruta' : 'Nueva ruta',
    cuerpo: `
      <div id="rtPuntos" class="rt-puntos"></div>
      <div class="campo"><span class="etiqueta">En qué viajas</span><div class="chips" id="rtMedio" role="radiogroup" aria-label="En qué viajas">${chipsMedio(v.medio)}</div></div>
      <div class="campo"><label for="rtPrecio">Precio de siempre</label><div class="entrada rt-precio"><span aria-hidden="true">S/</span><input id="rtPrecio" inputmode="decimal" placeholder="0.00" value="${ruta?.precio_cent ? centimosATexto(ruta.precio_cent) : ''}" /></div></div>
      ${ruta ? '' : `<button type="button" class="card rt-vuelta" id="rtVuelta" role="checkbox" aria-checked="true"><span class="casilla" aria-hidden="true">${icono.check(15)}</span><span>Crear también la vuelta</span></button>`}
      <div class="error-campo" id="rtErr" aria-live="polite"></div>
      ${ruta ? '<p class="ayuda" style="text-align:left">Los viajes que ya anotaste no cambian.</p>' : ''}`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="rtGuardar">${ruta ? 'Guardar cambios' : 'Guardar ruta'}</button>
      ${ruta ? `<button type="button" class="btn btn-peligro btn-bloque" id="rtBorrar">${icono.basura(18)}Eliminar ruta</button>` : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s), err = $('#rtErr');
      const puntos = montarPuntos($('#rtPuntos'), v, { alCambiar: () => { err.textContent = ''; } });
      $('#rtMedio').addEventListener('click', e => {
        const b = e.target.closest('[data-medio]');
        if (!b) return;
        v.medio = b.dataset.medio;
        hoja.querySelectorAll('#rtMedio [data-medio]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      });
      $('#rtVuelta')?.addEventListener('click', e => { vuelta = !vuelta; e.currentTarget.setAttribute('aria-checked', String(vuelta)); });
      $('#rtGuardar').addEventListener('click', async e => {
        const btn = e.currentTarget, cent = aCentimos($('#rtPrecio').value);
        err.textContent = puntos.error() || (cent > 0 ? '' : 'Escribe el precio de siempre');
        const nuevas = [v, ...(vuelta ? [{ ...v, puntos: [...v.puntos].reverse() }] : [])]
          .filter((x, i, xs) => xs.findIndex(y => claveRuta(y) === claveRuta(x)) === i && !estado.rutas.some(r => r.id !== ruta?.id && claveRuta(r) === claveRuta(x)));
        if (!err.textContent && !nuevas.length) err.textContent = 'Esa ruta ya está guardada';
        if (err.textContent) { err.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
        btn.disabled = true;
        try {
          const filas = await guardarJuntos(nuevas.map(x => ({ tabla: 'rutas', datos: { ...(ruta ? { id: ruta.id } : {}), puntos: x.puntos, medio: x.medio, precio_cent: cent } })));
          if (alGuardar) luego(() => alGuardar(filas[0])); else cerrarHojaYVolver();
          aviso(filas.length > 1 ? 'Ruta guardada, con su vuelta' : 'Ruta guardada');
        } catch (x) { console.error(x); err.textContent = 'No se pudo guardar la ruta'; btn.disabled = false; }
      });
      $('#rtBorrar')?.addEventListener('click', async () => {
        await guardarJuntos([{ tabla: 'rutas', datos: { id: ruta.id }, borrar: true }]);
        cerrarHojaYVolver();
        aviso('Ruta eliminada', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('rutas', ruta) });
      });
    },
  });
}

/* ---------- Pantalla: tu mes ---------- */
function ranking(xs, emoji, titulo, meta, attr) {
  const max = xs[0].total;
  return xs.map((x, i) => {
    const et = attr ? 'button' : 'div';
    return `<${et} ${attr ? `type="button" ${attr(x)}` : ''} class="mg-rank-fila"><span class="pos">${i + 1}</span><span class="emo" aria-hidden="true">${emoji(x)}</span>
      <span class="medio"><span class="nom">${esc(titulo(x))}</span><span class="pista"><span style="width:${Math.max(3, x.total / max * 100)}%"></span></span><span class="sub">${meta(x)}</span></span>
      <strong>${soles(x.total)}</strong></${et}>`;
  }).join('');
}
const textoAhorro = (a, mes) => `Si entre ${esc(nombreRuta([a.puntos[0]], estado.lugares))} y ${esc(nombreRuta([a.puntos[1]], estado.lugares))} fueras siempre en ${MEDIOS[a.medio].nombre.toLowerCase()}, habrías gastado ${soles(a.cent).replace(/\s/, '&nbsp;')} menos ${estado.mes === mesActual() ? 'este mes' : `en ${mes}`}.`;

export function vistaRutas(cont) {
  const vale = enRango(estado.mes, 'mes'), r = resumenViajes(estado.transacciones, vale), rutas = misRutas(), mes = mesSolo(estado.mes).toLowerCase();
  const ahorro = ahorroPosible(r, estado.rutas), sin = pasajesSinRuta(estado.transacciones, vale), grupos = gruposSinRuta(estado.transacciones), lugares = lugaresOrdenados();
  cont.innerHTML = `
    <div class="col-a mg">
      ${r.viajes ? `
        <section class="card rt-total"><p class="meta">Pasajes de ${esc(mes)}</p><p class="cifra">${soles(r.total)}</p><p class="meta">${unidades(r.viajes, 'viaje', 'viajes')} · ${soles(Math.round(r.total / r.viajes))} cada uno</p></section>
        <section class="card mg-rank"><div class="mg-rank-tit"><strong>En qué viajas</strong></div>${ranking(r.medios, m => MEDIOS[m.medio].emoji, m => MEDIOS[m.medio].nombre, m => unidades(m.viajes, 'viaje', 'viajes'))}</section>
        <section class="card mg-rank"><div class="mg-rank-tit"><strong>Tus rutas</strong></div>${ranking(r.rutas, x => MEDIOS[x.medio].emoji, nombre,
          x => x.puntos.length > 2 ? `${unidades(x.veces, 'vez', 'veces')} · ${x.puntos.length - 1} tramos` : `${unidades(x.viajes, 'viaje', 'viajes')}${rangoPagado(x.movs)}`, x => `data-clave="${esc(x.clave)}"`)}</section>
        ${ahorro ? `<div class="aviso bien"><strong>${textoAhorro(ahorro, esc(mes))}</strong></div>` : ''}`
      : `<div class="card vacio"><span class="rt-grande" aria-hidden="true">🛺</span><h3>Sin viajes en ${esc(mes)}</h3><p>${rutas.length ? 'Toca + y elige una ruta para anotar un viaje.' : 'Guarda tus viajes de siempre y anótalos con un toque, aunque sea en la noche.'}</p></div>`}
      ${sin ? `<p class="mg-nota">${unidades(sin, 'pasaje', 'pasajes')} de ${esc(mes)} sin ruta: no ${sin === 1 ? 'suma' : 'suman'} aquí.</p>` : ''}
    </div>
    <div class="col-b mg">
      ${htmlPrecios(preciosPorConfirmar(rutas))}
      ${rutas.length ? `<h2 class="sm-tit">RUTAS GUARDADAS</h2>${rutas.map(x => filaRuta(x, { attr: `data-ruta="${esc(x.id)}"` })).join('')}` : ''}
      <button type="button" class="btn ${rutas.length ? 'btn-borde' : 'btn-primario'} btn-bloque" data-nueva>+ Crear una ruta</button>
      ${lugares.length ? `<h2 class="sm-tit">TUS LUGARES</h2>
        <div class="sm-lista">${(todosLugares ? lugares : lugares.slice(0, LUGARES_VISIBLES)).map(l => `
          <button type="button" class="sm-fila" data-lugar="${esc(l.id)}"><span class="emo" aria-hidden="true">${esc(l.icono || '📍')}</span>
            <span class="medio"><span class="nom">${esc(l.nombre)}</span><span class="sub">${esc(l.referencia || l.direccion || 'Sin referencia')}</span></span><span class="mg-link">Editar</span></button>`).join('')}</div>
        ${!todosLugares && lugares.length > LUGARES_VISIBLES ? `<button type="button" class="lc-chip ancho" data-mas-lugares>Ver los ${lugares.length} lugares</button>` : ''}` : ''}
      ${grupos.length ? `<h2 class="sm-tit">TUS PASAJES DE ANTES</h2>
        ${grupos.slice(0, GRUPOS_VISIBLES).map((g, i) => `
          <section class="card rv"><div class="rv-cab"><span class="la-ico" aria-hidden="true">🛺</span><div><p class="t">${esc(g.nombre)}</p><p class="d">${cuantos(g)}</p></div><strong>${soles(g.total)}</strong></div>
            <div class="rv-botones"><button type="button" class="btn btn-primario" data-poner="${i}">Elegir la ruta</button><button type="button" class="btn btn-borde" data-dejar="${i}">Dejar así</button></div></section>`).join('')}
        ${grupos.length > GRUPOS_VISIBLES ? `<p class="mg-nota">Quedan ${grupos.length - GRUPOS_VISIBLES} grupos más: aparecen al ordenar estos.</p>` : ''}
        <p class="mg-nota">Eliges la ruta una vez y se pone en todo el grupo. Se puede deshacer.</p>` : ''}
    </div>`;
  cont.onclick = e => {
    const b = e.target.closest('button');
    if (!b || !cont.contains(b)) return;
    const conPrecio = b.dataset.precioSi || b.dataset.precioNo;
    if (conPrecio) {
      const ruta = estado.rutas.find(x => x.id === conPrecio), p = ruta && precioNuevo(ruta, estado.transacciones);
      if (!p) return;
      b.disabled = true;
      if (b.dataset.precioSi) {
        guardarJuntos([{ tabla: 'rutas', datos: { id: ruta.id, precio_cent: p.cent } }])
          .then(() => aviso(`Desde ahora, ${soles(p.cent)}`, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarJuntos([{ tabla: 'rutas', datos: { id: ruta.id, precio_cent: ruta.precio_cent } }]) }))
          .catch(x => { console.error(x); aviso('No se pudo guardar'); b.disabled = false; });
      } else {
        try { localStorage.setItem(CLAVE_NO, JSON.stringify({ ...respuestasNo(), [ruta.id]: p.ultimo })); } catch { /* sin espacio: se volverá a preguntar */ }
        vistaRutas(cont);
      }
      return;
    }
    if (b.hasAttribute('data-nueva')) abrirRuta();
    else if (b.dataset.ruta) abrirRuta(estado.rutas.find(x => x.id === b.dataset.ruta));
    else if (b.dataset.lugar) abrirLugar({ lugar: estado.lugares.find(x => x.id === b.dataset.lugar) });
    else if (b.hasAttribute('data-mas-lugares')) { todosLugares = true; vistaRutas(cont); }
    else if (b.dataset.clave) abrirViajes(r.rutas.find(y => y.clave === b.dataset.clave));
    else if (b.dataset.poner) elegirParaGrupo(grupos[Number(b.dataset.poner)]);
    else if (b.dataset.dejar) { b.disabled = true; const g = grupos[Number(b.dataset.dejar)]; cambiarViaje(g.movs, () => ({ viaje: SIN_RUTA }), `“${g.nombre}” queda sin ruta`); }
  };
}

/** Los viajes de una ruta en el mes. */
async function abrirViajes(x) {
  const { abrirMovimiento } = await import('./gasto.js');
  const movs = [...x.movs].sort((a, b) => b.fecha.localeCompare(a.fecha));
  abrirHoja({
    titulo: nombre(x),
    cuerpo: `<div class="lista">${movs.map(t => `<button type="button" class="mov" data-tx="${esc(t.id)}"><span class="izq"><span class="desc" style="display:block">${esc(t.descripcion)}</span><span class="meta" style="display:block">${esc(fechaCorta(t.fecha))}</span></span><span class="der"><span class="monto">${soles(t.monto_cent)}</span></span></button>`).join('')}</div>`,
    alMontar: h => h.querySelectorAll('[data-tx]').forEach(b => b.addEventListener('click', () => luego(() => {
      const t = estado.transacciones.find(y => y.id === b.dataset.tx);
      if (t) abrirMovimiento(t);
    }))),
  });
}

/* ---------- Pasajes de antes ---------- */
async function cambiarViaje(movs, cambio, texto) {
  const antes = movs.map(t => ({ tabla: 'transacciones', datos: { id: t.id, viaje: t.viaje || '', lat: t.lat ?? '', lng: t.lng ?? '', lugar_id: t.lugar_id ?? '' } }));
  await guardarJuntos(movs.map(t => ({ tabla: 'transacciones', datos: { id: t.id, ...cambio(t) } })));
  aviso(texto, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarJuntos(antes.filter(a => estado.transacciones.some(t => t.id === a.datos.id))) });
}
function elegirParaGrupo(g) {
  const rutas = misRutas();
  const seguir = r => abrirListaDeGastos(g, {
    cabecera: filaRuta(r, { attr: 'disabled', sel: true }), etiqueta: 'Viajes de esta ruta', boton: n => `Poner en ${unidades(n, 'viaje', 'viajes')}`,
    guardar: async movs => {
      await cambiarViaje(movs, t => ({ viaje: escribirViaje(r, t.monto_cent), ...destinoDe(r.puntos) }), `Ruta puesta en ${unidades(movs.length, 'viaje', 'viajes')}`);
      cerrarHojaYVolver();
    },
  });
  if (!rutas.length) { abrirRuta(null, seguir); return; }
  abrirHoja({
    titulo: '¿Qué ruta es?',
    cuerpo: `<p class="ayuda" style="text-align:left">${esc(g.nombre)} · ${cuantos(g)}</p>${rutas.map((r, i) => filaRuta(r, { attr: `data-i="${i}"` })).join('')}
      <button type="button" class="lc-chip ancho" data-crear>+ Crear una ruta</button>`,
    alMontar: h => {
      h.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => luego(() => seguir(rutas[Number(b.dataset.i)]))));
      h.querySelector('[data-crear]').addEventListener('click', () => luego(() => abrirRuta(null, seguir)));
    },
  });
}
