/* Cobrar lo fiado: con cuánto pagó el cliente y qué pasó con el vuelto.
   Paga justo, una parte o de más. El vuelto que se le debe queda a su favor
   (todo lo que dio entra como abono); el que se le dio queda escrito. */

import { datosNegocio, saldosClientes, pendientePorVenta } from '../negocio.js';
import { soles, esc, hoyISO, fechaCorta, aCentimos } from '../formato.js';
import { estado, guardarNegocio, borrarNegocio } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { MEDIOS, inicial, describirSaldo, rapidos, htmlConCuanto, htmlVueltoDado, SIN_VUELTO } from './negocio-comun.js';

/** Qué debe: "Papitas · fiado hoy" o "3 compras fiadas" */
function queDebe(d, clienteId) {
  const falta = pendientePorVenta(d), ventas = d.ventas.filter(v => v.cliente_id === clienteId && falta.get(v.id) > 0);
  if (ventas.length !== 1) return ventas.length ? `${ventas.length} compras fiadas` : 'Saldo pendiente';
  const dia = fechaCorta(ventas[0].fecha);
  return `${ventas[0].items.map(it => `${it.cantidad > 1 ? `${it.cantidad} ` : ''}${it.nombre}`).join(', ')} · fiado ${dia === 'Hoy' || dia === 'Ayer' ? dia.toLowerCase() : `el ${dia}`}`;
}

/**
 * monto: lo que dio, si ya se sabe (de un aviso o de una venta) · previo: el abono que se corrige
 * alGuardar(fila): puede devolver cómo deshacer todo junto
 */
export function abrirCobrar(negocioId, clienteId, { previo = null, monto = null, medio = 'yape', fecha = hoyISO(), alGuardar = null } = {}) {
  const d = datosNegocio(estado, negocioId);
  const nombre = d.clientes.find(c => c.id === clienteId)?.nombre || '';
  const sin = previo ? { ...d, ajustes: d.ajustes.filter(a => a.id !== previo.id) } : d;
  const debe = saldosClientes(sin).get(clienteId)?.saldo || 0;
  const dio = previo ? previo.con_cent || previo.monto_cent : monto;
  const f = {
    medio: previo?.medio || medio, con: dio && dio !== debe ? dio : 0, otro: false,
    debo: !!previo && previo.monto_cent > debe, vueltoMedio: previo?.vuelto_medio || 'efectivo',
    fecha: previo?.fecha || fecha, notas: previo?.notas || '', mas: !!previo?.notas || (previo?.fecha || fecha) !== hoyISO(),
  };
  f.otro = !!f.con && !rapidos(debe).includes(f.con);
  const dioAhora = () => f.con || (f.otro ? 0 : debe);

  /** Lo que se guarda y cómo queda el cliente. */
  const cuenta = () => {
    const pago = dioAhora(), sobra = Math.max(0, pago - debe), vuelto = f.debo ? 0 : sobra;
    return { pago, sobra, vuelto, monto: pago - vuelto, queda: debe - pago + vuelto };
  };
  const htmlResultado = () => {
    const { pago, sobra, monto: entra, queda } = cuenta();
    if (!pago) return '';
    const quien = esc(nombre);
    if (queda > 0) return `<div class="aviso warn">Es una parte: ${quien} queda debiendo <strong>${soles(queda)}</strong>.</div>`;
    if (sobra && f.debo) return `<div class="aviso bien">${quien} queda con <strong>${soles(-queda)} a favor</strong>. Cuando se los des, toca “Ya le di”.</div>`;
    return `<div class="aviso bien">${quien} queda en <strong>${soles(0)}</strong>. A la caja entran <strong>${soles(entra)}</strong>.</div>`;
  };
  const htmlVuelto = () => { const { sobra } = cuenta(); return (sobra ? htmlVueltoDado(sobra, f) : '') + htmlResultado(); };

  abrirHoja({
    titulo: previo ? 'Corregir cobro' : 'Cobrar',
    cuerpo: `
      <form id="fCob" class="cobrar" novalidate autocomplete="off">
        <div class="lista"><div class="mov"><span class="avatar" aria-hidden="true">${inicial(nombre)}</span>
          <span class="izq"><span class="desc" style="display:block">Cobrar a ${esc(nombre)}</span><span class="meta completa" style="display:block">${esc(queDebe(sin, clienteId))}</span></span>
          <span class="der"><span class="monto c-ahorro">Debe ${soles(debe)}</span></span></div></div>
        <div class="campo"><span class="etiqueta" id="oMedioEt">¿Cómo pagó?</span>
          <div class="segmento" role="radiogroup" aria-labelledby="oMedioEt">
            ${Object.entries(MEDIOS).map(([v, n]) => `<button type="button" role="radio" data-medio="${v}" aria-checked="${f.medio === v}">${n}</button>`).join('')}</div></div>
        <div id="oCon"></div>
        <div id="oVuelto" class="cobrar" aria-live="polite"></div>
        <button type="button" class="btn-texto" id="oMas" aria-expanded="${f.mas}" ${f.mas ? 'hidden' : ''}>Cambiar la fecha o agregar una nota</button>
        <div class="dos-col" id="oMasCampos" ${f.mas ? '' : 'hidden'}>
          <div class="campo"><label for="oFecha">Fecha</label>
            <input id="oFecha" type="date" class="entrada" value="${f.fecha}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="oNotas">Nota (opcional)</label>
            <input id="oNotas" class="entrada" maxlength="200" value="${esc(f.notas)}" /></div>
        </div>
        <p id="oErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `
      <button type="submit" form="fCob" class="btn btn-primario btn-bloque">${previo ? 'Guardar cambios' : 'Guardar'}</button>
      ${previo ? `<button type="button" class="btn btn-texto btn-bloque c-gasto" id="oBorrar">${icono.basura(16)}Borrar este cobro</button>` : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const pintarCon = () => { $('#oCon').innerHTML = htmlConCuanto(debe, f, 'oOtro'); };
      const pintarVuelto = () => { $('#oVuelto').innerHTML = htmlVuelto(); $('#oErr').textContent = ''; };
      pintarCon();
      pintarVuelto();
      hoja.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const { medio: m, con, otro, debo, vm } = b.dataset;
        if (m) { f.medio = m; hoja.querySelectorAll('[data-medio]').forEach(x => x.setAttribute('aria-checked', String(x === b))); } else if (con !== undefined) { f.con = Number(con); f.otro = false; pintarCon(); pintarVuelto(); $(`[data-con="${con}"]`).focus({ preventScroll: true }); } else if (otro) { f.otro = true; f.con = 0; pintarCon(); pintarVuelto(); $('#oOtro').focus(); } else if (debo !== undefined) { f.debo = debo === '1'; pintarVuelto(); $(`[data-debo="${debo}"]`).focus({ preventScroll: true }); } else if (vm) { f.vueltoMedio = vm; pintarVuelto(); $(`[data-vm="${vm}"]`).focus({ preventScroll: true }); } else if (b.id === 'oMas') { b.hidden = true; $('#oMasCampos').hidden = false; $('#oFecha').focus(); }
      });
      hoja.addEventListener('input', e => {
        if (e.target.id !== 'oOtro') return;
        f.con = aCentimos(e.target.value || '') || 0;
        pintarVuelto();
      });
      $('#fCob').addEventListener('submit', async e => {
        e.preventDefault();
        const r = cuenta(), dia = $('#oFecha').value;
        if (!r.pago) { $('#oErr').textContent = 'Escribe con cuánto pagó (ej. 5.00).'; return; }
        if (!dia || dia > hoyISO()) { $('#oErr').textContent = 'Revisa la fecha.'; return; }
        const boton = hoja.querySelector('[type="submit"]');
        boton.disabled = true;   // un doble toque no debe cobrar dos veces
        try {
          const fila = await guardarNegocio('neg_ajustes', {
            ...(previo ? { id: previo.id } : {}), negocio_id: negocioId, cliente_id: clienteId, fecha: dia, tipo: 'abono', medio: f.medio,
            monto_cent: r.monto, con_cent: r.sobra ? r.pago : 0, vuelto_cent: r.vuelto, vuelto_medio: r.vuelto ? f.vueltoMedio : '',
            notas: $('#oNotas').value.trim().replace(/\s+/g, ' '),
          });
          const atras = await alGuardar?.(fila);
          cerrarHojaYVolver();
          aviso(`${previo ? 'Cobro corregido' : 'Cobro anotado'}. ${nombre} ${describirSaldo(r.queda, soles)}.`, {
            accion: 'Deshacer', ms: 8000,
            alAccion: async () => {
              if (atras) await atras();
              else if (previo) await guardarNegocio('neg_ajustes', { ...SIN_VUELTO, ...previo });
              else await borrarNegocio('neg_ajustes', fila.id);
              aviso('Se deshizo el cobro');
            },
          });
        } catch (err) {
          console.error(err);
          aviso('No se pudo guardar. Inténtalo de nuevo.');
          boton.disabled = false;
        }
      });
      $('#oBorrar')?.addEventListener('click', async () => {
        await borrarNegocio('neg_ajustes', previo.id);
        cerrarHojaYVolver();
        aviso('Cobro borrado', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('neg_ajustes', previo) });
      });
    },
  });
}
