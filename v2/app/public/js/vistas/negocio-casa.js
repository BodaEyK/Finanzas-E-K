/* "A la casa": cuando se saca plata del negocio para la casa, queda como
   ingreso "Negocio/Emprendimiento" de la casa con el negocio marcado.
   No cambia las cuentas del negocio (vendido, fiados, stock); sí baja su
   caja por el medio elegido (efectivo o Yape). */

import { conHora } from '../momento.js';
import { datosNegocio, resumenNegocio } from '../negocio.js';
import { soles, esc, hoyISO, nombreMes, tituloDia, aCentimos, centimosATexto } from '../formato.js';
import { estado, guardarTransaccion, borrarTransaccion } from '../estado.js';
import { icono, chipIcono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { MEDIOS, htmlSegmento, conectarSegmento, valorSegmento } from './negocio-comun.js';

const CATEGORIA = 'Negocio/Emprendimiento';

export const pasadoACasa = (negocioId, mes) => estado.transacciones
  .filter(t => t.negocio_id === negocioId && t.tipo === 'Ingreso' && t.fecha.slice(0, 7) === mes);

/** Tarjeta "A la casa" para la pantalla del negocio. */
export function htmlCasa(negocio, mes) {
  const lista = pasadoACasa(negocio.id, mes);
  const total = lista.reduce((s, t) => s + t.monto_cent, 0);
  return `
    <section class="card negocio-casa">
      ${chipIcono(icono.inicio(18), 'ingreso')}
      <div style="flex:1;min-width:0">
        <div class="nombre">A la casa en ${esc(nombreMes(mes).toLowerCase())}</div>
        <div class="meta">${total ? `${soles(total)} en ${lista.length} vez${lista.length > 1 ? 'es' : ''}` : 'Nada todavía'}. Aparece como ingreso en Movimientos.</div>
      </div>
      <button type="button" class="btn btn-secundario btn-chico" id="nCasa">Pasar</button>
    </section>`;
}

/** Hoja para pasar plata del negocio a la casa (o corregir una pasada). */
export function abrirPasarCasa(negocio, previa = null) {
  const mes = (previa?.fecha || hoyISO()).slice(0, 7);
  const r = resumenNegocio(datosNegocio(estado, negocio.id), { mes });
  const ya = pasadoACasa(negocio.id, mes).filter(t => t.id !== previa?.id).reduce((s, t) => s + t.monto_cent, 0);
  const sugerido = previa ? previa.monto_cent : Math.max(0, r.ganancia - ya);

  abrirHoja({
    titulo: previa ? 'Corregir lo pasado a la casa' : 'Pasar a la casa',
    cuerpo: `
      <form id="fCasa" novalidate>
        <p class="ayuda" style="margin:0 0 12px">Ganancia de ${esc(nombreMes(mes).toLowerCase())}: <strong>${soles(r.ganancia)}</strong>${ya ? ` · ya pasaste ${soles(ya)}` : ''}.
          Se anota como ingreso de la casa; las cuentas del negocio no cambian.</p>
        <div class="campo"><label for="cMonto">Monto</label>
          <div class="monto-grande"><span>S/</span><input id="cMonto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${sugerido ? centimosATexto(sugerido) : ''}" /></div></div>
        <div class="campo"><span class="etiqueta">¿De dónde sale?</span>
          ${htmlSegmento('cMedio', 'De dónde sale', Object.entries(MEDIOS), previa?.medio || 'efectivo')}</div>
        <div class="dos-col">
          <div class="campo"><label for="cFecha">Fecha</label>
            <input id="cFecha" type="date" class="entrada" value="${previa?.fecha || hoyISO()}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="cNotas">Nota (opcional)</label>
            <input id="cNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(previa?.notas || '')}" placeholder="Ej: ganancia de la semana" /></div>
        </div>
        <p id="cErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `
      <button type="submit" form="fCasa" class="btn btn-primario btn-bloque">${previa ? 'Guardar cambios' : 'Pasar a la casa'}</button>
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="cBorrar">Borrar</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      setTimeout(() => $('#cMonto').focus(), 50);
      conectarSegmento(hoja, 'cMedio');
      $('#fCasa').addEventListener('submit', async e => {
        e.preventDefault();
        const monto = aCentimos($('#cMonto').value || '');
        const fecha = $('#cFecha').value;
        if (!monto || monto <= 0) { $('#cErr').textContent = 'Escribe el monto (ej. 20.00).'; return; }
        if (!fecha || fecha > hoyISO()) { $('#cErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarTransaccion({
          ...(previa ? { id: previa.id } : {}),
          fecha, tipo: 'Ingreso', categoria: CATEGORIA, monto_cent: monto,
          descripcion: `Ganancia de ${negocio.nombre}`.slice(0, 120),
          notas: $('#cNotas').value, evento: previa?.evento || '', negocio_id: negocio.id,
          medio: valorSegmento(hoja, 'cMedio'),
        });
        cerrarHojaYVolver();
        aviso(`${soles(monto)} pasados a la casa`, {
          accion: 'Deshacer', ms: 8000,
          alAccion: () => previa ? guardarTransaccion(previa) : borrarTransaccion(fila.id),
        });
      });
      $('#cBorrar')?.addEventListener('click', async () => {
        await borrarTransaccion(previa.id);
        cerrarHojaYVolver();
        aviso('Borrado', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarTransaccion(previa) });
      });
    },
  });
}

/** Lista corta de lo pasado a la casa en el mes (para la pantalla del negocio). */
export function htmlListaCasa(negocio, mes) {
  const lista = pasadoACasa(negocio.id, mes).sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (!lista.length) return '';
  return `<div class="lista">${lista.map(t => `
    <button type="button" class="mov" data-casa="${esc(t.id)}">
      <span class="izq"><span class="desc" style="display:block">A la casa${t.notas ? ' · ' + esc(t.notas) : ''}</span>
        <span class="meta" style="display:block">${esc(tituloDia(t.fecha) + conHora(t))}</span></span>
      <span class="der"><span class="monto c-ingreso">${soles(t.monto_cent)}</span></span>
    </button>`).join('')}</div>`;
}
