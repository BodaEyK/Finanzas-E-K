/* Caja del negocio: cuánta plata debería haber (efectivo y Yape), cierre
   de caja, mover plata (aportes, a la casa, traspasos) y préstamos.
   Los cálculos están en negocio.js (cajaNegocio, prestamosNegocio…). */

import { textoHora } from '../momento.js';
import {
  datosNegocio, movimientosCaja, cajaNegocio, diferenciaConteo, prestamosNegocio, aportesCasa, gastoDeCaja,
} from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, nombreMes, aCentimos, centimosATexto } from '../formato.js';
import { estado, guardarNegocio, borrarNegocio, guardarTransaccion, borrarTransaccion } from '../estado.js';
import { icono, chipIcono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { rutaNegocio, cabecera, hayQueMontar, MEDIOS, htmlSegmento, conectarSegmento, valorSegmento } from './negocio-comun.js';
import { abrirPasarCasa } from './negocio-casa.js';
import { abrirCompra } from './negocio-catalogo.js';
import { abrirMovimiento as abrirGasto } from './gasto.js';

const OPC_MEDIO = Object.entries(MEDIOS);
const campoMonto = (id, etiqueta, valor) => `
  <div class="campo"><label for="${id}">${esc(etiqueta)}</label>
    <div class="monto-grande"><span>S/</span><input id="${id}" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${valor ? centimosATexto(valor) : ''}" /></div></div>`;
const campoFecha = (id, valor) => `
  <div class="campo"><label for="${id}">Fecha</label>
    <input id="${id}" type="date" class="entrada" value="${valor || hoyISO()}" max="${hoyISO()}" /></div>`;
const campoNota = (id, valor, ejemplo = 'Opcional') => `
  <div class="campo"><label for="${id}">Nota</label>
    <input id="${id}" class="entrada" maxlength="200" autocomplete="off" value="${esc(valor || '')}" placeholder="${esc(ejemplo)}" /></div>`;
const limpio = t => (t || '').trim().replace(/\s+/g, ' ');
const fechaOk = f => f && f <= hoyISO();

/** Nombres para los textos de la caja: clientes y productos por id. */
function nombresDe(d) {
  const n = {};
  for (const c of d.clientes) n[c.id] = c.nombre;
  for (const p of d.productos) n[p.id] = p.nombre;
  return n;
}

/* ---------- Pantalla ---------- */
export function vistaCaja(cont, negocio) {
  const clave = 'caja:' + negocio.id;
  if (hayQueMontar(cont, clave)) {
    cont.innerHTML = `
      <div class="col-a fija" data-vista="${esc(clave)}">
        ${cabecera(negocio.nombre, rutaNegocio(negocio.id), 'Caja')}
        <div id="kHero"></div>
        <div class="dos-botones">
          <button type="button" class="btn btn-primario" id="kCerrar">Cerrar caja</button>
          <button type="button" class="btn btn-secundario" id="kMover">Mover plata</button>
        </div>
        <div id="kFondos"></div>
      </div>
      <div class="col-b">
        <h3 class="seccion-titulo" id="kTitulo"></h3>
        <div id="kLista" class="dias"></div>
      </div>`;
    cont.querySelector('#kCerrar').addEventListener('click', () => abrirConteo(negocio));
    cont.querySelector('#kMover').addEventListener('click', () => abrirMoverPlata(negocio));
    cont.querySelector('#kFondos').addEventListener('click', e => {
      if (e.target.closest('#kPagar')) return abrirPagoPrestamo(negocio);
      if (e.target.closest('#kNuevoPres')) return abrirPrestamo(negocio);
      const b = e.target.closest('[data-prestamo]');
      if (b) abrirPrestamo(negocio, estado.neg_prestamos.find(p => p.id === b.dataset.prestamo));
    });
    cont.querySelector('#kLista').addEventListener('click', e => {
      const b = e.target.closest('[data-tipo]');
      if (b) abrirMovimiento(negocio, b.dataset.tipo, b.dataset.id);
    });
  }
  pintarCaja(cont, negocio);
}

function pintarCaja(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const nombres = nombresDe(d);
  const caja = cajaNegocio(d, nombres);
  const mes = estado.mes;

  // Arriba: lo que debería haber
  let ultimo = '';
  if (caja.ultimo) {
    const dif = diferenciaConteo(caja.ultimo);
    const total = dif.efectivo + dif.yape;
    const primero = d.caja.filter(c => c.tipo === 'conteo').length === 1;
    const como = primero ? 'desde ahí la app lleva la cuenta'
      : !dif.efectivo && !dif.yape ? 'cuadró' : total < 0 ? `faltaron ${soles(-total)}` : total > 0 ? `sobraron ${soles(total)}` : 'cuadró en total';
    ultimo = `Último cierre: ${esc(tituloDia(caja.ultimo.fecha))} · ${como}`;
  }
  cont.querySelector('#kHero').innerHTML = caja.empieza ? `
    <section class="hero saldo">
      <div><div class="etiqueta">Debería haber</div>
        <div class="cifra${caja.total < 0 ? ' neg' : ''}">${soles(caja.total)}</div></div>
      <div class="hero-cajas">
        <div><span>Efectivo</span><strong>${soles(caja.efectivo)}</strong></div>
        <div><span>Yape/Plin</span><strong>${soles(caja.yape)}</strong></div>
      </div>
    </section>
    <p class="ayuda" style="margin:0 4px">${ultimo}</p>` : `
    <section class="card caja-empezar">
      ${chipIcono(icono.billetera(22), 'ingreso')}
      <div><h3>Cuenta la caja para empezar</h3>
        <p>Cuenta cuánto hay del negocio en efectivo y mira el saldo de Yape. Desde ahí la app lleva la cuenta con cada venta, cobro y compra.</p></div>
    </section>`;
  cont.querySelector('#kCerrar').textContent = caja.empieza ? 'Cerrar caja' : 'Contar la caja';

  // Préstamos y lo que puso la casa
  const pres = prestamosNegocio(d);
  const debe = pres.reduce((s, p) => s + p.debe, 0);
  const casa = aportesCasa(d);
  const prestado = pres.reduce((s, p) => s + p.prestamo.monto_cent, 0);
  const porPersona = new Map();
  for (const p of pres) if (p.debe) porPersona.set(p.prestamo.prestamista, (porPersona.get(p.prestamo.prestamista) || 0) + p.debe);
  cont.querySelector('#kFondos').innerHTML = `
    ${casa.total || prestado ? `
      <div class="kpis">
        <section class="kpi"><div class="etiqueta">Puso la casa</div><div class="cifra">${soles(casa.total)}</div></section>
        <section class="kpi"><div class="etiqueta">Prestado</div><div class="cifra">${soles(prestado)}</div></section>
      </div>` : ''}
    <section class="card prestamos">
      <div class="prestamos-cab">
        <h3>${debe ? `Préstamos · le debes${porPersona.size === 1 ? ' a ' + esc([...porPersona.keys()][0]) : ''}` : 'Préstamos'}</h3>
        ${debe ? `<strong class="c-ahorro">${soles(debe)}</strong>` : ''}
      </div>
      ${pres.length ? pres.map(p => `
        <button type="button" class="prestamo-fila" data-prestamo="${esc(p.prestamo.id)}">
          <span>${esc(p.prestamo.prestamista)} · ${esc(p.prestamo.notas || tituloDia(p.prestamo.fecha))}</span>
          ${p.debe ? `<span class="c-ahorro">${soles(p.debe)}${p.devuelto ? ` de ${soles(p.prestamo.monto_cent)}` : ''}</span>`
            : `<span class="fiado-pagado">${icono.check(12)}pagado</span>`}
        </button>`).join('')
        : '<p class="meta">Si alguien presta plata o mercadería al negocio, anótalo aquí. Se devuelve con lo vendido.</p>'}
      <div class="dos-botones">
        <button type="button" class="btn btn-secundario btn-chico" id="kNuevoPres">${icono.mas(16)}Préstamo</button>
        ${debe ? '<button type="button" class="btn btn-secundario btn-chico" id="kPagar">Pagar préstamo</button>' : ''}
      </div>
    </section>`;

  // Movimientos del mes, por día
  cont.querySelector('#kTitulo').textContent = `Movimientos de ${nombreMes(mes).toLowerCase()}`;
  const delMes = movimientosCaja(d, nombres).filter(m => m.fecha.slice(0, 7) === mes);
  const conteos = d.caja.filter(c => c.tipo === 'conteo' && c.fecha.slice(0, 7) === mes);
  const dias = new Map();
  const del = f => { if (!dias.has(f)) dias.set(f, { ventas: { efectivo: [0, 0], yape: [0, 0] }, filas: [] }); return dias.get(f); };
  const vistos = new Set();
  for (const m of delMes) {
    const dia = del(m.fecha);
    if (m.tipo === 'venta') { dia.ventas[m.medio][0] += m.monto; dia.ventas[m.medio][1]++; continue; }
    if (m.tipo === 'traspaso') {
      if (vistos.has(m.ref.id)) continue;
      vistos.add(m.ref.id);
      dia.filas.push({ ...m, monto: m.ref.monto_cent, neutro: true });
      continue;
    }
    dia.filas.push(m);
  }
  // El primer conteo es el punto de partida: su diferencia no es un faltante
  const primerConteo = d.caja.filter(c => c.tipo === 'conteo')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || ''))[0];
  for (const c of conteos) {
    const dif = diferenciaConteo(c);
    const inicio = c.id === primerConteo?.id;
    del(c.fecha).filas.push({ fecha: c.fecha, orden: c.actualizado_en, tipo: 'conteo', ref: c,
      texto: inicio ? 'Caja contada · punto de partida' : 'Cierre de caja', monto: inicio ? 0 : dif.efectivo + dif.yape, conteo: true, inicio });
  }
  // Lo que entró y salió en un cobro con vuelto (si el vuelto salió por otro lado, va en su propia línea)
  const conVuelto = m => m.tipo === 'ajuste' && m.ref.vuelto_cent && m.monto === m.ref.monto_cent
    ? `<span class="meta completa" style="display:block">Entró ${soles(m.ref.con_cent)} · salió ${soles(m.ref.vuelto_cent)}</span>` : '';
  const fila = m => {
    const entra = m.monto > 0;
    const medio = m.inicio ? `efectivo ${soles(m.ref.efectivo_cent)} · Yape ${soles(m.ref.yape_cent)}`
      : m.conteo ? `contaste ${soles(m.ref.efectivo_cent + m.ref.yape_cent)}` : m.neutro ? '' : MEDIOS[m.medio];
    const monto = m.inicio ? `<span class="monto">${soles(m.ref.efectivo_cent + m.ref.yape_cent)}</span>`
      : m.conteo
      ? (m.monto ? `<span class="monto ${m.monto < 0 ? 'c-gasto' : 'c-ingreso'}">${m.monto < 0 ? '− ' : '+ '}${soles(Math.abs(m.monto))}</span>` : '<span class="monto c-ingreso">cuadró</span>')
      : `<span class="monto${m.neutro ? '' : entra ? ' c-ingreso' : ''}">${m.neutro ? '' : entra ? '+ ' : '− '}${soles(Math.abs(m.monto))}</span>`;
    const ico = m.conteo ? icono.check(18) : m.neutro ? icono.unir(18) : entra ? icono.tendenciaSube(18) : icono.tendenciaBaja(18);
    return `
      <button type="button" class="mov" data-tipo="${esc(m.tipo)}" data-id="${esc(m.ref.id)}">
        ${chipIcono(ico, m.conteo || m.neutro ? 'neutro' : entra ? 'ingreso' : '')}
        <span class="izq"><span class="desc" style="display:block">${esc(m.texto)}</span>${conVuelto(m)}
          <span class="meta completa" style="display:block">${esc([medio, m.ref.notas, textoHora(m.ref)].filter(Boolean).join(' · '))}</span></span>
        <span class="der">${monto}</span>
      </button>`;
  };
  const filaVentas = (medio, [monto, n]) => !n ? '' : `
    <div class="mov">
      ${chipIcono(icono.tendenciaSube(18), 'ingreso')}
      <span class="izq"><span class="desc" style="display:block">Ventas en ${medio === 'yape' ? 'Yape/Plin' : 'efectivo'}</span>
        <span class="meta" style="display:block">${n} venta${n > 1 ? 's' : ''}</span></span>
      <span class="der"><span class="monto c-ingreso">+ ${soles(monto)}</span></span>
    </div>`;
  const orden = [...dias].sort((a, b) => b[0].localeCompare(a[0]));
  cont.querySelector('#kLista').innerHTML = orden.length ? orden.map(([fecha, dia]) => {
    const neto = delMes.filter(m => m.fecha === fecha).reduce((s, m) => s + m.monto, 0);
    dia.filas.sort((a, b) => (b.orden || '').localeCompare(a.orden || ''));
    return `
      <div class="dia"><span>${esc(tituloDia(fecha))}</span><span class="dia-total">${neto < 0 ? '− ' : '+ '}${soles(Math.abs(neto))}</span></div>
      <div class="lista">${filaVentas('efectivo', dia.ventas.efectivo)}${filaVentas('yape', dia.ventas.yape)}${dia.filas.map(fila).join('')}</div>`;
  }).join('')
    : `<div class="card vacio">${icono.billetera(40)}<h3>Sin movimientos en ${esc(nombreMes(mes).toLowerCase())}</h3><p>Aquí aparecen las ventas cobradas, cobros, compras y lo que pasa a la casa.</p></div>`;
}

/** Tocar un movimiento: abre lo que corresponde para verlo o corregirlo. */
function abrirMovimiento(negocio, tipo, id) {
  const de = t => estado[t].find(x => x.id === id);
  if (tipo === 'compra') return abrirCompra(negocio, de('neg_compras'));
  if (tipo === 'a_casa' && gastoDeCaja(de('transacciones') || { id: '' }, estado.transacciones)) return abrirGasto(de('transacciones'));
  if (tipo === 'a_casa') return abrirPasarCasa(negocio, de('transacciones'));
  if (tipo === 'aporte') return abrirAporte(negocio, de('transacciones'));
  if (tipo === 'prestamo') return abrirPrestamo(negocio, de('neg_prestamos'));
  if (tipo === 'traspaso') return abrirTraspaso(negocio, de('neg_caja'));
  if (tipo === 'pago_prestamo') return abrirPagoPrestamo(negocio, de('neg_caja'));
  if (tipo === 'conteo') return abrirConteo(negocio, de('neg_caja'));
  if (tipo === 'ajuste' || tipo === 'vuelto') { const a = de('neg_ajustes') || de('neg_ventas'); if (a?.cliente_id) location.hash = rutaNegocio(negocio.id, 'cliente', { c: a.cliente_id }); }
}

/** Borrar una fila de la caja con deshacer. */
async function borrarConDeshacer(tabla, fila, texto) {
  await borrarNegocio(tabla, fila.id);
  cerrarHojaYVolver();
  aviso(texto, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio(tabla, fila) });
}

/* ---------- Cerrar caja (conteo) ---------- */
export function abrirConteo(negocio, previa = null) {
  const d = datosNegocio(estado, negocio.id);
  if (previa) {
    const dif = diferenciaConteo(previa);
    const inicio = d.caja.filter(c => c.tipo === 'conteo')
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || ''))[0]?.id === previa.id;
    const t = v => inicio ? 'punto de partida' : !v ? 'cuadró' : v < 0 ? `faltó ${soles(-v)}` : `sobró ${soles(v)}`;
    abrirHoja({
      titulo: inicio ? 'Caja contada' : 'Cierre de caja',
      cuerpo: `
        <p class="ayuda" style="margin:0 0 12px">${esc(tituloDia(previa.fecha))}${previa.notas ? ' · ' + esc(previa.notas) : ''}</p>
        <div class="lista">
          <div class="mov"><span class="izq"><span class="desc">Efectivo</span><span class="meta" style="display:block">${inicio ? 'contado' : `la app decía ${soles(previa.esperado_efectivo_cent)}`}</span></span>
            <span class="der"><span class="monto">${soles(previa.efectivo_cent)}</span><span class="meta" style="display:block">${t(dif.efectivo)}</span></span></div>
          <div class="mov"><span class="izq"><span class="desc">Yape/Plin</span><span class="meta" style="display:block">${inicio ? 'contado' : `la app decía ${soles(previa.esperado_yape_cent)}`}</span></span>
            <span class="der"><span class="monto">${soles(previa.yape_cent)}</span><span class="meta" style="display:block">${t(dif.yape)}</span></span></div>
        </div>`,
      pie: '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="kBorrar">Borrar este cierre</button>',
      alMontar: hoja => hoja.querySelector('#kBorrar').addEventListener('click',
        () => borrarConDeshacer('neg_caja', previa, 'Cierre borrado')),
    });
    return;
  }
  const caja = cajaNegocio(d, nombresDe(d));
  const primero = !caja.empieza;
  abrirHoja({
    titulo: primero ? 'Contar la caja' : 'Cerrar caja',
    cuerpo: `
      <form id="fConteo" novalidate>
        <p class="ayuda" style="margin:0 0 12px">${primero
          ? 'Escribe cuánta plata del negocio hay ahora. Desde aquí la app lleva la cuenta.'
          : `Debería haber: efectivo <strong>${soles(caja.efectivo)}</strong> · Yape/Plin <strong>${soles(caja.yape)}</strong>`}</p>
        ${campoMonto('kEfe', 'Efectivo que contaste', 0)}
        ${campoMonto('kYape', 'Saldo del negocio en Yape/Plin', 0)}
        <p class="efecto-ajuste" id="kDif" aria-live="polite"></p>
        <div class="dos-col">${campoFecha('kFecha')}${campoNota('kNota', '', 'Ej: vuelto mal dado')}</div>
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: '<button type="submit" form="fConteo" class="btn btn-primario btn-bloque" id="kGuardar">Guardar</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const leer = () => ({ efe: aCentimos($('#kEfe').value || '0'), yape: aCentimos($('#kYape').value || '0') });
      const pintar = () => {
        const x = leer();
        if (primero || x.efe === null || x.yape === null) { $('#kDif').textContent = ''; return; }
        const de = x.efe - caja.efectivo, dy = x.yape - caja.yape;
        const parte = (v, n) => v < 0 ? `Falta ${soles(-v)} en ${n}` : `Sobra ${soles(v)} en ${n}`;
        const partes = [de && parte(de, 'efectivo'), dy && parte(dy, 'Yape')].filter(Boolean);
        $('#kDif').textContent = partes.length ? partes.join(' · ') + '. Revisa las ventas de hoy o guarda la diferencia con una nota.' : 'Cuadra exacto.';
        $('#kDif').className = 'efecto-ajuste ' + (partes.length ? 'c-ahorro' : 'c-ingreso');
        $('#kGuardar').textContent = partes.length ? 'Cerrar con diferencia' : 'Cerrar caja';
      };
      pintar();
      hoja.addEventListener('input', pintar);
      setTimeout(() => $('#kEfe').focus(), 50);
      $('#fConteo').addEventListener('submit', async e => {
        e.preventDefault();
        const x = leer();
        const fecha = $('#kFecha').value;
        if (x.efe === null || x.efe < 0 || x.yape === null || x.yape < 0) { $('#kErr').textContent = 'Revisa los montos (ej. 18.40).'; return; }
        if (!fechaOk(fecha)) { $('#kErr').textContent = 'Revisa la fecha.'; return; }
        // Lo que la app esperaba justo ahora (con todo lo anotado hasta este momento)
        const dNow = datosNegocio(estado, negocio.id);
        const ahora = cajaNegocio(dNow, nombresDe(dNow));
        const fila = await guardarNegocio('neg_caja', {
          negocio_id: negocio.id, fecha, tipo: 'conteo', monto_cent: 0, medio: '', prestamo_id: '',
          efectivo_cent: x.efe, yape_cent: x.yape,
          esperado_efectivo_cent: ahora.efectivo, esperado_yape_cent: ahora.yape, notas: limpio($('#kNota').value),
        });
        cerrarHojaYVolver();
        aviso(primero ? 'Caja contada: desde ahora la app lleva la cuenta' : 'Caja cerrada', {
          accion: 'Deshacer', ms: 8000, alAccion: () => borrarNegocio('neg_caja', fila.id),
        });
      });
    },
  });
}

/* ---------- Mover plata ---------- */
export function abrirMoverPlata(negocio) {
  const d = datosNegocio(estado, negocio.id);
  const debe = prestamosNegocio(d).some(p => p.debe > 0);
  const op = (id, ico, tipo, nombre, meta) => `
    <button type="button" class="mov" data-op="${id}">
      ${chipIcono(ico, tipo)}
      <span class="izq"><span class="desc" style="display:block">${nombre}</span><span class="meta" style="display:block">${meta}</span></span>
      <span class="der">${icono.der(18)}</span>
    </button>`;
  abrirHoja({
    titulo: 'Mover plata',
    cuerpo: `<div class="lista">
      ${op('aporte', icono.tendenciaSube(18), 'ingreso', 'Aporte de la casa', 'La casa pone plata en el negocio')}
      ${op('casa', icono.tendenciaBaja(18), '', 'Pasar a la casa', 'Ganancias del negocio para la casa')}
      ${op('traspaso', icono.unir(18), 'neutro', 'Efectivo ↔ Yape', 'Depositaste o retiraste')}
      ${op('prestamo', icono.tendenciaSube(18), 'ingreso', 'Préstamo recibido', 'Alguien presta plata o mercadería')}
      ${debe ? op('pago', icono.tendenciaBaja(18), '', 'Pagar préstamo', 'Devolver lo prestado (todo o una parte)') : ''}
    </div>`,
    alMontar: hoja => hoja.addEventListener('click', e => {
      const b = e.target.closest('[data-op]');
      if (!b) return;
      const abrir = { aporte: () => abrirAporte(negocio), casa: () => abrirPasarCasa(negocio), traspaso: () => abrirTraspaso(negocio),
        prestamo: () => abrirPrestamo(negocio), pago: () => abrirPagoPrestamo(negocio) }[b.dataset.op];
      cerrarHojaYVolver();
      setTimeout(abrir, 300);
    }),
  });
}

/* Aporte de la casa: gasto de la casa (categoría Negocio) que entra a la caja */
export function abrirAporte(negocio, previa = null) {
  abrirHoja({
    titulo: previa ? 'Corregir aporte de la casa' : 'Aporte de la casa',
    cuerpo: `
      <form id="fAporte" novalidate>
        <p class="ayuda" style="margin:0 0 12px">Se anota como gasto de la casa (categoría Negocio) y entra a la caja del negocio.</p>
        ${campoMonto('kMonto', 'Monto', previa?.monto_cent)}
        <div class="campo"><span class="etiqueta">¿A dónde entró?</span>${htmlSegmento('kMedio', 'Medio', OPC_MEDIO, previa?.medio || 'efectivo')}</div>
        <div class="dos-col">${campoFecha('kFecha', previa?.fecha)}${campoNota('kNota', previa?.notas, 'Ej: para comprar mercadería')}</div>
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fAporte" class="btn btn-primario btn-bloque">${previa ? 'Guardar cambios' : 'Anotar aporte'}</button>
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="kBorrar">Borrar</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      conectarSegmento(hoja, 'kMedio');
      setTimeout(() => $('#kMonto').focus(), 50);
      $('#fAporte').addEventListener('submit', async e => {
        e.preventDefault();
        const monto = aCentimos($('#kMonto').value || '');
        const fecha = $('#kFecha').value;
        if (!monto || monto <= 0) { $('#kErr').textContent = 'Escribe el monto (ej. 20.00).'; return; }
        if (!fechaOk(fecha)) { $('#kErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarTransaccion({
          ...(previa ? { id: previa.id } : {}),
          fecha, tipo: 'Gasto', categoria: 'Negocio', monto_cent: monto,
          descripcion: `Plata para ${negocio.nombre}`.slice(0, 120), notas: $('#kNota').value,
          evento: previa?.evento || '', negocio_id: negocio.id, medio: valorSegmento(hoja, 'kMedio'),
        });
        cerrarHojaYVolver();
        aviso(`Aporte de ${soles(monto)} anotado`, {
          accion: 'Deshacer', ms: 8000, alAccion: () => previa ? guardarTransaccion(previa) : borrarTransaccion(fila.id),
        });
      });
      $('#kBorrar')?.addEventListener('click', async () => {
        await borrarTransaccion(previa.id);
        cerrarHojaYVolver();
        aviso('Aporte borrado', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarTransaccion(previa) });
      });
    },
  });
}

/* Efectivo ↔ Yape */
export function abrirTraspaso(negocio, previa = null) {
  abrirHoja({
    titulo: previa ? 'Corregir traspaso' : 'Efectivo ↔ Yape',
    cuerpo: `
      <form id="fTras" novalidate>
        ${htmlSegmento('kDir', 'Dirección', [['yape', 'Efectivo » Yape'], ['efectivo', 'Yape » Efectivo']], previa?.medio || 'yape')}
        <p class="ayuda" style="margin:8px 4px 12px">Ej: depositaste el efectivo a Yape, o retiraste de Yape. El total de la caja no cambia.</p>
        ${campoMonto('kMonto', 'Monto', previa?.monto_cent)}
        <div class="dos-col">${campoFecha('kFecha', previa?.fecha)}${campoNota('kNota', previa?.notas)}</div>
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fTras" class="btn btn-primario btn-bloque">${previa ? 'Guardar cambios' : 'Anotar'}</button>
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="kBorrar">Borrar</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      conectarSegmento(hoja, 'kDir');
      setTimeout(() => $('#kMonto').focus(), 50);
      $('#fTras').addEventListener('submit', async e => {
        e.preventDefault();
        const monto = aCentimos($('#kMonto').value || '');
        const fecha = $('#kFecha').value;
        if (!monto || monto <= 0) { $('#kErr').textContent = 'Escribe el monto.'; return; }
        if (!fechaOk(fecha)) { $('#kErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarNegocio('neg_caja', {
          ...(previa ? { id: previa.id } : {}),
          negocio_id: negocio.id, fecha, tipo: 'traspaso', monto_cent: monto, medio: valorSegmento(hoja, 'kDir'),
          prestamo_id: '', efectivo_cent: 0, yape_cent: 0, esperado_efectivo_cent: 0, esperado_yape_cent: 0,
          notas: limpio($('#kNota').value),
        });
        cerrarHojaYVolver();
        aviso('Traspaso anotado', { accion: 'Deshacer', ms: 8000,
          alAccion: () => previa ? guardarNegocio('neg_caja', previa) : borrarNegocio('neg_caja', fila.id) });
      });
      $('#kBorrar')?.addEventListener('click', () => borrarConDeshacer('neg_caja', previa, 'Traspaso borrado'));
    },
  });
}

/* ---------- Préstamos ---------- */
export function abrirPrestamo(negocio, previa = null) {
  const d = datosNegocio(estado, negocio.id);
  const info = previa ? prestamosNegocio(d).find(p => p.prestamo.id === previa.id) : null;
  const personas = [...new Set(d.prestamos.map(p => p.prestamista))];
  const usado = info && (info.devuelto || info.compras);
  abrirHoja({
    titulo: previa ? `Préstamo de ${previa.prestamista}` : 'Préstamo recibido',
    cuerpo: `
      <form id="fPres" novalidate>
        ${info ? `<p class="ayuda" style="margin:0 0 12px">Devuelto ${soles(info.devuelto)} · ${info.debe ? `falta <strong>${soles(info.debe)}</strong>` : '<strong>pagado</strong>'}${info.compras ? ` · compras con este préstamo ${soles(info.compras)}` : ''}</p>` : ''}
        <div class="campo"><label for="kQuien">¿Quién prestó?</label>
          <input id="kQuien" class="entrada" maxlength="60" autocomplete="off" list="kPersonas" value="${esc(previa?.prestamista || '')}" placeholder="Ej: mi hermana" />
          <datalist id="kPersonas">${personas.map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist></div>
        ${campoMonto('kMonto', 'Monto prestado', previa?.monto_cent)}
        <div class="campo"><span class="etiqueta">¿Cómo llegó?</span>
          ${htmlSegmento('kMedio', 'Cómo llegó', [['', 'Mercadería'], ['efectivo', 'Efectivo'], ['yape', 'Yape/Plin']], previa?.medio ?? '')}</div>
        <p class="ayuda" style="margin:0 4px 8px">Mercadería: la persona compró los productos. Anota cada compra con “Prestado”. En plata: entra a la caja.</p>
        <div class="dos-col">${campoFecha('kFecha', previa?.fecha)}${campoNota('kNota', previa?.notas, 'Ej: Nota 0123')}</div>
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fPres" class="btn btn-primario btn-bloque">${previa ? 'Guardar cambios' : 'Anotar préstamo'}</button>
      ${info?.debe ? '<button type="button" class="btn btn-secundario btn-bloque" id="kPagar">Pagar este préstamo</button>' : ''}
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="kBorrar">Borrar</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      conectarSegmento(hoja, 'kMedio');
      if (!previa) setTimeout(() => $('#kQuien').focus(), 50);
      $('#fPres').addEventListener('submit', async e => {
        e.preventDefault();
        const quien = limpio($('#kQuien').value);
        const monto = aCentimos($('#kMonto').value || '');
        const fecha = $('#kFecha').value;
        if (!quien) { $('#kErr').textContent = 'Escribe quién prestó.'; return; }
        if (!monto || monto <= 0) { $('#kErr').textContent = 'Escribe el monto prestado.'; return; }
        if (!fechaOk(fecha)) { $('#kErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarNegocio('neg_prestamos', {
          ...(previa ? { id: previa.id } : {}),
          negocio_id: negocio.id, fecha, prestamista: quien, monto_cent: monto,
          medio: valorSegmento(hoja, 'kMedio'), notas: limpio($('#kNota').value),
        });
        cerrarHojaYVolver();
        aviso(previa ? 'Préstamo actualizado' : `Préstamo de ${quien} anotado`, { accion: 'Deshacer', ms: 8000,
          alAccion: () => previa ? guardarNegocio('neg_prestamos', previa) : borrarNegocio('neg_prestamos', fila.id) });
      });
      $('#kPagar')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(() => abrirPagoPrestamo(negocio, null, previa.id), 300); });
      $('#kBorrar')?.addEventListener('click', () => {
        if (usado) { $('#kErr').textContent = 'Tiene pagos o compras anotados: bórralos primero.'; return; }
        borrarConDeshacer('neg_prestamos', previa, 'Préstamo borrado');
      });
    },
  });
}

export function abrirPagoPrestamo(negocio, previa = null, prestamoId = '') {
  const d = datosNegocio(estado, negocio.id);
  const lista = prestamosNegocio(d).filter(p => p.debe > 0 || p.prestamo.id === previa?.prestamo_id || p.prestamo.id === prestamoId);
  if (!lista.length) { aviso('No hay préstamos por pagar.'); return; }
  const elegido = previa?.prestamo_id || prestamoId || lista[0].prestamo.id;
  const debeDe = id => {
    const p = lista.find(x => x.prestamo.id === id);
    return p ? p.debe + (previa?.prestamo_id === id ? previa.monto_cent : 0) : 0;
  };
  abrirHoja({
    titulo: previa ? 'Corregir pago de préstamo' : 'Pagar préstamo',
    cuerpo: `
      <form id="fPago" novalidate>
        <div class="campo"><label for="kPres">Préstamo</label>
          <select id="kPres" class="entrada">${lista.map(p => `<option value="${esc(p.prestamo.id)}" ${p.prestamo.id === elegido ? 'selected' : ''}>${esc(p.prestamo.prestamista)} · ${esc(p.prestamo.notas || tituloDia(p.prestamo.fecha))} · debe ${soles(debeDe(p.prestamo.id))}</option>`).join('')}</select></div>
        ${campoMonto('kMonto', 'Monto que devuelves', previa?.monto_cent || debeDe(elegido))}
        <div class="campo"><span class="etiqueta">¿De dónde sale?</span>${htmlSegmento('kMedio', 'Medio', OPC_MEDIO, previa?.medio || 'efectivo')}</div>
        <p class="efecto-ajuste" id="kQueda" aria-live="polite"></p>
        <div class="dos-col">${campoFecha('kFecha', previa?.fecha)}${campoNota('kNota', previa?.notas)}</div>
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fPago" class="btn btn-primario btn-bloque">${previa ? 'Guardar cambios' : 'Anotar pago'}</button>
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="kBorrar">Borrar</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      conectarSegmento(hoja, 'kMedio');
      const pintar = () => {
        const m = aCentimos($('#kMonto').value || '');
        const debe = debeDe($('#kPres').value);
        $('#kQueda').textContent = !m ? '' : m > debe ? `Es más de lo que se debe (${soles(debe)}).` : m === debe ? 'Queda pagado.' : `Después falta ${soles(debe - m)}.`;
      };
      pintar();
      hoja.addEventListener('input', pintar);
      $('#kPres').addEventListener('change', () => { $('#kMonto').value = centimosATexto(debeDe($('#kPres').value)); pintar(); });
      $('#fPago').addEventListener('submit', async e => {
        e.preventDefault();
        const monto = aCentimos($('#kMonto').value || '');
        const fecha = $('#kFecha').value;
        const pres = $('#kPres').value;
        if (!monto || monto <= 0) { $('#kErr').textContent = 'Escribe el monto.'; return; }
        if (monto > debeDe(pres)) { $('#kErr').textContent = 'Es más de lo que se debe.'; return; }
        if (!fechaOk(fecha)) { $('#kErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarNegocio('neg_caja', {
          ...(previa ? { id: previa.id } : {}),
          negocio_id: negocio.id, fecha, tipo: 'pago_prestamo', monto_cent: monto, medio: valorSegmento(hoja, 'kMedio'),
          prestamo_id: pres, efectivo_cent: 0, yape_cent: 0, esperado_efectivo_cent: 0, esperado_yape_cent: 0,
          notas: limpio($('#kNota').value),
        });
        cerrarHojaYVolver();
        aviso(`Pago de ${soles(monto)} anotado`, { accion: 'Deshacer', ms: 8000,
          alAccion: () => previa ? guardarNegocio('neg_caja', previa) : borrarNegocio('neg_caja', fila.id) });
      });
      $('#kBorrar')?.addEventListener('click', () => borrarConDeshacer('neg_caja', previa, 'Pago borrado'));
    },
  });
}
