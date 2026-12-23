/* ============================================================
   Tarjeta de crédito: cuánto debes, las compras de cada pago,
   pagarla y los cobros que se repiten cada mes.
   Los cálculos están en tarjeta.js.
   ============================================================ */

import { textoHora } from '../momento.js';
import { estado, guardarNegocio, guardarJuntos } from '../estado.js';
import { nuevoId } from '../db.js';
import { CATEGORIAS_GASTO } from '../categorias.js';
import {
  cuentaTarjeta, cicloDe, cierreDe, ultimoCambio, aSoles, leerDiferencia, estadoRecurrente, idPagoPrevio,
} from '../tarjeta.js';
import { soles, dolares, aCentimos, centimosATexto, hoyISO, fechaCorta, mesSolo, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono, iconoMovimiento, chipIcono } from '../iconos.js';
import { BANCOS, saldoCuenta, nombreCorto, formasDePago, leerClave } from '../cuentas.js';
import { misCuentas } from '../revisar.js';
import { htmlPlastico } from './plastico.js';
import { abrirVincular, htmlGuia } from './vincular.js';
import { htmlSegmento, conectarSegmento, valorSegmento } from './negocio-comun.js';
import { abrirRegistro } from './registro.js';
import { abrirMovimiento } from './gasto.js';
import { tarjetasActivas, nombrePila, ordenarCuentas } from './pago-campo.js';

export const cuentaDe = t => cuentaTarjeta(t, estado.transacciones, estado.tarjeta_pagos);
const cambio = () => ultimoCambio(estado.transacciones, estado.tarjeta_pagos);
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
/** "15 de febrero" */
const diaMes = iso => `${Number(iso.slice(8))} de ${mesSolo(iso.slice(0, 7))}`;
const VOLVER = `<a href="#/cuentas" class="volver">${icono.izq(18)}Cuentas y tarjetas</a>`;

/* ---------- Lo que ya se debía antes de empezar ---------- */
const CLAVE_SIN = 'tarjeta-sin-previo';
const sinPrevio = () => { try { return JSON.parse(localStorage.getItem(CLAVE_SIN)) || []; } catch { return []; } };
/** ¿Se pregunta? Hasta que se responda o pase la fecha de pagarlo. */
const faltaPrevio = (t, c) => !c.previo.cent && !c.previo.pagos.length && hoyISO() <= c.previo.limite && !sinPrevio().includes(t.id);

const htmlPrevio = (t, p) => p.resto ? `
  <div class="sm-tit con-total"><span>ANTES DE EMPEZAR</span><span>${soles(p.resto)}</span></div>
  ${p.pagado ? `<p class="ayuda tj-nota">Ya pagaste ${soles(p.pagado)} de ${soles(p.cent)}.</p>` : ''}
  <div class="lista"><button type="button" class="mov" data-previo>
    ${chipIcono(icono.reloj(19), 'neutro')}
    <span class="izq"><span class="desc" style="display:block">Lo que ya debías</span><span class="meta" style="display:block">Compras hasta el ${esc(fechaCorta(p.hasta))}</span></span>
    <span class="der"><span class="monto">${soles(p.resto)}</span></span></button></div>
  <p class="ayuda tj-nota">Tócalo para corregir el monto.</p>` : '';

function abrirPrevio(t) {
  const c = cuentaDe(t), { previo } = c, antes = hoyISO() < t.desde, nuevas = c.deuda - previo.resto;
  abrirHoja({
    titulo: 'Lo que ya debías',
    cuerpo: `
      <form id="fPrevio" class="cobrar" novalidate autocomplete="off">
        <div class="campo"><label for="vMonto">${antes ? '¿Cuánto dice “Consumido” ahora?' : `¿Cuánto debías hasta el ${esc(diaMes(previo.hasta))}?`}</label>
          <div class="monto-grande"><span>S/</span><input id="vMonto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${previo.cent ? centimosATexto(previo.cent) : ''}" /></div></div>
        <div id="vCuenta" class="cobrar" aria-live="polite"></div>
        <div class="aviso bien"><strong>No cuenta como gasto todavía.</strong> Se anota cuando lo pagues en ${esc(mesSolo(previo.ciclo))}, como siempre.</div>
        <div id="vErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: `<button type="submit" form="fPrevio" class="btn btn-primario btn-bloque">Guardar</button>
      ${antes ? `<p class="ayuda">Si compras algo más hasta el ${Number(previo.hasta.slice(8))}, vuelve a escribir el monto que diga ${esc(t.banco && BANCOS[t.banco] && t.banco !== 'otro' ? BANCOS[t.banco] : 'la app de tu banco')}.</p>` : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const leer = () => { const v = $('#vMonto').value.trim(); return v && !/^0+([.,]0*)?$/.test(v) ? aCentimos(v) : 0; };
      const pintar = () => {
        const cent = leer() || 0, queda = t.linea_cent - nuevas - Math.max(0, cent - previo.pagado);
        const fila = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
        $('#vCuenta').innerHTML = `
          <div class="cuenta-bloque">
            ${fila('Línea total', soles(t.linea_cent))}
            ${fila('Ya consumido', `− ${soles(cent)}`)}
            ${previo.pagado ? fila('Ya pagaste', `+ ${soles(previo.pagado)}`) : ''}
            ${nuevas ? fila('Compras anotadas', `− ${soles(nuevas)}`) : ''}
            <div class="fin"><span>Te queda</span><span>${queda < 0 ? '− ' : ''}${soles(Math.abs(queda))}</span></div>
          </div>
          ${cent > t.linea_cent ? '<div class="aviso warn">Es más que tu línea total. Revisa el monto.</div>' : ''}`;
      };
      pintar();
      $('#vMonto').addEventListener('input', () => { $('#vErr').textContent = ''; pintar(); });
      $('#fPrevio').addEventListener('submit', async e => {
        e.preventDefault();
        const cent = leer();
        if (cent === null) { $('#vErr').textContent = 'Escribe el monto (ej: 590.50), o 0 si no debías nada'; return; }
        if (!cent) try { localStorage.setItem(CLAVE_SIN, JSON.stringify([...new Set([...sinPrevio(), t.id])])); } catch { /* sin almacenamiento */ }
        const atras = previo.cent;
        await guardarNegocio('tarjetas', { id: t.id, previo_cent: cent });
        cerrarHojaYVolver();
        aviso(cent ? `Te quedan ${soles(Math.max(0, cuentaDe(estado.tarjetas.find(x => x.id === t.id) || t).libre))} en la tarjeta` : 'Listo: no debías nada',
          { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('tarjetas', { id: t.id, previo_cent: atras }) });
      });
    },
  });
}

/** Pagar lo que ya se debía: el único pago de la tarjeta que sí es un gasto. */
function abrirPagarPrevio(t) {
  const { previo } = cuentaDe(t), propias = ordenarCuentas(misCuentas());
  const { fijas, otras } = formasDePago(propias);
  const opciones = fijas.filter(x => x.clase !== 'alcancia').map(x => ({ ...leerClave(x.clave), texto: x.texto })).filter(x => x.canal !== 'plin');
  let cuenta = (opciones.find(o => { const c = propias.find(x => x.id === o.cuenta_id); return t.banco && c?.banco === t.banco; }) || opciones[0])?.cuenta_id || '';
  let verOtras = false, porque = 'parte';
  abrirHoja({
    titulo: 'Pagar lo que ya debías',
    cuerpo: `
      <form id="fPagarP" class="cobrar" novalidate autocomplete="off">
        <div class="campo"><label for="pMonto">¿Cuánto pagaste?</label>
          <div class="monto-grande"><span>S/</span><input id="pMonto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${centimosATexto(previo.resto)}" /></div></div>
        <div id="pMenos" class="cobrar" aria-live="polite"></div>
        <div id="pCuentas"></div>
        <div class="campo"><label for="pFecha">Fecha</label>
          <input id="pFecha" class="entrada" type="date" value="${hoyISO()}" max="${hoyISO()}" /></div>
        <div class="aviso bien">Se anota como <strong>gasto en Deudas/Cuotas</strong>, igual que hasta ahora. Esas compras no están en la app, así que no se repite nada.</div>
        <div id="pErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: `<button type="submit" form="fPagarP" class="btn btn-primario btn-bloque">Guardar pago</button>
      <p class="ayuda">Si el banco te cobró otro monto por los dólares, escribe el que salió de tu cuenta.</p>`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const chip = (id, texto) => `<button type="button" class="chip" role="radio" data-de="${esc(id)}" aria-checked="${id === cuenta}">${esc(texto)}</button>`;
      const pintarCuentas = () => {
        $('#pCuentas').innerHTML = propias.length ? `<div class="campo"><span class="etiqueta" id="pDeE">¿De qué cuenta salió?</span>
          <div class="chips" role="radiogroup" aria-labelledby="pDeE">${opciones.map(o => chip(o.cuenta_id, o.texto)).join('')}
            ${verOtras ? otras.map(c => chip(c.id, c.nombre)).join('') + chip('', 'No sé') : '<button type="button" class="chip" data-otras>Otra…</button>'}</div></div>` : '';
      };
      const pintarMenos = () => {
        const cent = aCentimos($('#pMonto').value) || 0, falta = previo.resto - cent;
        $('#pMenos').innerHTML = cent && falta > 0 ? `
          ${htmlSegmento('pPorque', 'Por qué es menos', [['parte', 'Pagué una parte'], ['menos', 'Costó menos']], porque)}
          <div class="aviso ${porque === 'parte' ? 'warn' : 'bien'}">${porque === 'parte' ? `Quedan <strong>${soles(falta)}</strong> por pagar. El banco cobra intereses por lo que no pagas a tiempo.` : 'Lo que ya debías queda en cero.'}</div>` : '';
        if ($('#pPorque')) conectarSegmento(hoja, 'pPorque', v => { porque = v; pintarMenos(); });
      };
      pintarCuentas();
      $('#pCuentas').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if ('otras' in b.dataset) verOtras = true; else cuenta = b.dataset.de;
        pintarCuentas();
        $(`[data-de="${CSS.escape(cuenta)}"]`)?.focus({ preventScroll: true });
      });
      $('#pMonto').addEventListener('input', () => { $('#pErr').textContent = ''; pintarMenos(); });
      $('#fPagarP').addEventListener('submit', async e => {
        e.preventDefault();
        const monto_cent = aCentimos($('#pMonto').value), fecha = $('#pFecha').value;
        if (!monto_cent) { $('#pErr').textContent = 'Escribe cuánto pagaste (ej: 590.50)'; return; }
        if (!fecha || fecha > hoyISO()) { $('#pErr').textContent = 'Revisa la fecha'; return; }
        const boton = hoja.querySelector('[type="submit"]');
        boton.disabled = true;
        const id = idPagoPrevio(t, nuevoId().slice(0, 12)), menos = monto_cent < previo.resto && porque === 'menos';
        try {
          await guardarJuntos([
            { tabla: 'transacciones', datos: {
              id, fecha, tipo: 'Gasto', monto_cent, categoria: 'Deudas/Cuotas', descripcion: 'Tarjeta: lo que ya debías',
              notas: `${t.nombre}: compras hasta el ${diaMes(previo.hasta)}`, evento: '', boleta_id: '', producto_id: '', cantidad: 0, negocio_id: '', medio: '',
              lat: '', lng: '', lugar_id: '', tarjeta_id: '', usd_cent: 0, usado_por: '', recurrente_id: '', cuenta_id: cuenta, persona_id: '',
            } },
            ...(menos ? [{ tabla: 'tarjetas', datos: { id: t.id, previo_cent: previo.pagado + monto_cent } }] : []),
          ]);
        } catch (err) {
          console.error(err);
          $('#pErr').textContent = 'No se pudo guardar. Inténtalo de nuevo.';
          boton.disabled = false;
          return;
        }
        cerrarHojaYVolver();
        aviso(`Pago anotado: ${soles(monto_cent)} en Deudas/Cuotas`, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarJuntos([
          { tabla: 'transacciones', datos: { id }, borrar: true },
          ...(menos ? [{ tabla: 'tarjetas', datos: { id: t.id, previo_cent: previo.cent } }] : []),
        ]) });
      });
    },
  });
}

/* ---------- La tarjeta y lo que toca pagar ---------- */
function htmlResumen(t, c) {
  const hoy = hoyISO(), empieza = hoy < t.desde && !c.deuda;
  // Antes de empezar, lo que ya se debía todavía puede crecer: se paga cuando cierre
  const toca = c.pagar && !(c.pagar === c.previo && hoy < t.desde) ? c.pagar : null;
  const vencido = c.pagar && c.pagar.limite < hoy;
  const pct = t.linea_cent ? Math.min(100, Math.max(c.deuda > 0 ? 2 : 0, Math.round(c.deuda / t.linea_cent * 1000) / 10)) : 0;
  return `
    ${htmlPlastico(t, { etiqueta: 'Consumido', monto: soles(c.deuda), pie: `Disponible: ${soles(c.libre)}`, pct })}
    ${toca ? `
      <section class="card tj-pagar"><div><p class="et${vencido ? ' c-gasto' : ''}">${vencido ? 'Debías pagar' : 'Pagar'} antes del ${esc(diaMes(c.pagar.limite))}</p>
        <p class="cifra">${soles(c.pagar.resto)}</p></div><button type="button" class="btn btn-primario" data-pagar>Pagar</button></section>`
      : c.previo.resto ? '' : `<p class="ayuda tj-nota">${empieza ? `Empiezas a anotar tus compras el ${esc(diaMes(t.desde))}.` : 'Nada por pagar.'}</p>`}
    ${faltaPrevio(t, c) ? `
      <div class="aviso warn"><strong>¿Ya debías algo en esta tarjeta?</strong> Escríbelo una vez y verás tu disponible real.</div>
      <button type="button" class="btn btn-primario btn-bloque" data-previo>Poner lo que ya debo</button>` : ''}`;
}

/* ---------- Pantalla ---------- */
export function vistaTarjeta(cont) {
  const lista = tarjetasActivas();
  if (!lista.length) {
    cont.innerHTML = `${VOLVER}
      <div class="card vacio">
        ${icono.tarjeta(44)}
        <h3>Tu tarjeta es una forma de pagar</h3>
        <p>Anota cada compra cuando la haces, con su categoría. Verás cuánto debes y cuándo toca pagar.</p>
        <button type="button" class="btn btn-primario" id="tjNueva">${icono.mas(20)}Agregar mi tarjeta</button>
      </div>`;
    cont.querySelector('#tjNueva').addEventListener('click', () => abrirVincular());
    return;
  }
  cont.innerHTML = VOLVER + lista.map(htmlTarjeta).join('');

  const de = b => estado.tarjetas.find(t => t.id === b.closest('[data-tj]').dataset.tj);
  const recur = id => estado.recurrentes.find(r => r.id === id);
  const al = (sel, fn) => cont.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
  al('[data-editar]', b => abrirVincular({ t: de(b) }));
  al('[data-previo]', b => abrirPrevio(de(b)));
  al('[data-pagar]', b => abrirPagar(de(b)));
  al('[data-id]', b => { const t = estado.transacciones.find(x => x.id === b.dataset.id); if (t) abrirMovimiento(t); });
  al('[data-pago]', b => abrirPago(de(b), estado.tarjeta_pagos.find(p => p.id === b.dataset.pago)));
  al('[data-rec]', b => abrirRecurrente(de(b), recur(b.dataset.rec)));
  al('[data-rec-nuevo]', b => abrirRecurrente(de(b)));
  al('[data-cobro]', b => anotarCobro(de(b), recur(b.dataset.cobro), b.dataset.vence));
  al('[data-cancelar]', b => dejarRecurrente(recur(b.dataset.cancelar)));
}

function htmlTarjeta(t) {
  const c = cuentaDe(t);
  const abiertos = c.ciclos.filter(x => x.resto !== 0 && x.compras.length);
  const hoy = hoyISO(), enCurso = cierreDe(t, cicloDe(t, hoy));
  const compra = x => {
    const quien = x.usado_por && x.usado_por !== t.creado_por ? nombrePila(estado.miembros.find(m => m.email === x.usado_por)) : '';
    const meta = [fechaCorta(x.fecha), textoHora(x), x.usd_cent ? `${dolares(x.usd_cent)} · aprox.` : x.categoria, quien].filter(Boolean).join(' · ');
    return `
      <button type="button" class="mov" data-id="${esc(x.id)}">
        ${chipIcono(iconoMovimiento(x))}
        <span class="izq"><span class="desc" style="display:block">${esc(x.descripcion)}</span><span class="meta" style="display:block">${esc(meta)}</span></span>
        <span class="der"><span class="monto">${soles(x.monto_cent)}</span></span>
      </button>`;
  };
  return `
    <div class="tj" data-tj="${esc(t.id)}">
      ${htmlResumen(t, c)}
      ${abiertos.map(x => `
        <div class="sm-tit con-total"><span>${x.cierre >= hoy ? (x.cierre === enCurso ? 'COMPRAS DE ESTE CICLO' : `SE PAGA EN ${esc(mesSolo(x.ciclo).toUpperCase())}`) : 'LO QUE TOCA PAGAR'}</span>
          <span>${soles(x.resto)}</span></div>
        ${x.cubierto > 0 ? `<p class="ayuda tj-nota">Ya pagaste ${soles(x.cubierto)} de ${soles(x.total)}.</p>` : ''}
        <div class="lista">${x.compras.map(compra).join('')}</div>`).join('')}
      ${htmlPrevio(t, c.previo)}
      ${hoy < t.desde ? htmlGuia(t, c.previo.cent > 0) : ''}
      ${!abiertos.length && hoy >= t.desde ? '<p class="ayuda tj-nota">Cuando anotes un gasto, elige “Crédito” en “¿Con qué pagaste?” y aparecerá aquí.</p>' : ''}
      ${c.deuda > 0 ? '<p class="ayuda tj-nota">“Consumido” es todo lo que debes: lo que toca pagar más lo de este ciclo.</p>' : ''}
      ${htmlRecurrentes(t)}
      ${t.notas ? `<p class="ayuda tj-nota">${esc(t.notas)}</p>` : ''}
      ${c.pagos.length || c.previo.pagos.length ? `
        <div class="sm-tit">PAGOS HECHOS</div>
        <div class="lista">${c.pagos.slice(0, 12).map(p => `
          <button type="button" class="mov" data-pago="${esc(p.id)}">
            ${chipIcono(icono.check(18), 'ingreso')}
            <span class="izq"><span class="desc" style="display:block">Pago de ${esc(mesSolo(p.ciclo))}</span><span class="meta" style="display:block">${esc(fechaCorta(p.fecha))} · no cuenta como gasto</span></span>
            <span class="der"><span class="monto">${soles(p.soles_cent + p.dolares_cent)}</span></span>
          </button>`).join('')}${c.previo.pagos.map(p => `
          <button type="button" class="mov" data-id="${esc(p.id)}">
            ${chipIcono(icono.check(18), 'ingreso')}
            <span class="izq"><span class="desc" style="display:block">Lo que ya debías</span><span class="meta" style="display:block">${esc(fechaCorta(p.fecha))} · contó como gasto</span></span>
            <span class="der"><span class="monto">${soles(p.monto_cent)}</span></span>
          </button>`).join('')}</div>` : ''}
      <button type="button" class="btn-texto tj-mas" data-editar>${icono.lapiz(17)}Datos de la tarjeta</button>
    </div>`;
}

/* ---------- Pagar ---------- */
export function abrirPagar(t) {
  const { pagar: x, previo } = cuentaDe(t);
  if (!x) { aviso('No hay nada por pagar en la tarjeta'); return; }
  if (x === previo) { abrirPagarPrevio(t); return; }
  const yaSoles = x.pagos.reduce((s, p) => s + p.soles_cent, 0), yaUsd = x.pagos.reduce((s, p) => s + p.usd_cent, 0);
  const usd = Math.max(0, x.usd_cent - yaUsd);
  const enDolares = usd ? Math.min(x.resto, x.total - x.soles) : 0;
  const enSoles = usd ? Math.max(0, Math.min(x.resto - enDolares, x.soles - yaSoles)) : x.resto;
  // La plata sale de una cuenta propia: por defecto, la del mismo banco
  const propias = ordenarCuentas(misCuentas()), preferida = propias.find(y => t.banco && y.banco === t.banco);
  let porque = null;   // al pagar de menos: 'parte' o 'menos'
  abrirHoja({
    titulo: `Pago de ${mesSolo(x.ciclo)}`,
    cuerpo: `
      <form id="fPagar" novalidate autocomplete="off">
        <p class="ayuda" style="text-align:left">Solo baja la deuda. No se cuenta como otro gasto.</p>
        <div class="${usd ? 'dos-col' : ''}">
          <div class="campo"><label for="pSoles">Pagaste en soles</label>
            <input id="pSoles" class="entrada" inputmode="decimal" value="${centimosATexto(enSoles)}" /></div>
          ${usd ? `<div class="campo"><label for="pDol">Por los ${dolares(usd)}</label>
            <input id="pDol" class="entrada" inputmode="decimal" value="${centimosATexto(enDolares)}" aria-describedby="pDolA" /></div>` : ''}
        </div>
        ${usd ? '<p class="ayuda" id="pDolA" style="text-align:left">En soles: lo que el banco te cobró por los dólares.</p>' : ''}
        <div class="campo"><label for="pFecha">Fecha</label>
          <input id="pFecha" class="entrada" type="date" value="${hoyISO()}" max="${hoyISO()}" /></div>
        ${propias.length ? `<div class="campo"><label for="pDe">¿De qué cuenta pagaste?</label>
          <select id="pDe" class="entrada"><option value="">Otra o no sé</option>${propias.map(x => `<option value="${esc(x.id)}"${x === preferida ? ' selected' : ''}>${esc(nombreCorto(x, propias))} · ${soles(saldoCuenta(x, estado))}</option>`).join('')}</select></div>` : ''}
        <div id="pCuenta" aria-live="polite" class="tj"></div>
        <div id="pErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: '<button type="submit" form="fPagar" class="btn btn-primario btn-bloque" id="pGuardar">Registrar pago</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const leer = s => $(s) ? ($(s).value.trim() ? aCentimos($(s).value) : 0) : 0;
      const calcular = () => {
        const s = leer('#pSoles'), d = leer('#pDol');
        if (s === null || d === null) return null;
        const dif = s + d - x.resto;
        return { s, d, dif, tipo: leerDiferencia(dif, enDolares) };
      };
      const pintar = () => {
        const r = calcular();
        if (!r) { $('#pCuenta').innerHTML = ''; return; }
        const monto = soles(Math.abs(r.dif));
        const motivo = usd ? 'La diferencia es por el tipo de cambio.' : 'La diferencia puede ser un cargo del banco.';
        if (r.tipo === 'menos' && !porque) porque = 'parte';
        $('#pCuenta').innerHTML = `
          <div class="cuenta-bloque">
            <div><span>Pagaste</span><span>${soles(r.s + r.d)}</span></div>
            <div><span>${x.cubierto > 0 ? 'Faltaba pagar' : 'Compras anotadas'}</span><span>− ${soles(x.resto)}</span></div>
            <div class="fin c-link"><span>Diferencia</span><span>${r.dif < 0 ? '− ' : ''}${monto}</span></div>
          </div>
          ${r.tipo === 'igual' ? '<div class="aviso bien">Coincide con lo que anotaste.</div>' : ''}
          ${r.tipo === 'poco' ? `<div class="aviso bien">${motivo} Se anota como un ${r.dif > 0 ? 'gasto' : 'ingreso'} de <strong>${monto}</strong>.</div>` : ''}
          ${r.tipo === 'mucho' ? `<div class="aviso warn"><strong>¿Faltó anotar una compra?</strong><br>Pagaste ${monto} más de lo anotado. Revisa tu estado de cuenta y anótala primero. Si sigues, se anota como un gasto de ${monto} en Deudas/Cuotas.</div>` : ''}
          ${r.tipo === 'menos' ? `
            ${htmlSegmento('pPorque', 'Por qué es menos', [['parte', 'Pagué una parte'], ['menos', 'Costó menos']], porque)}
            <div class="aviso ${porque === 'parte' ? 'warn' : 'bien'}">${porque === 'parte'
              ? `Quedan <strong>${monto}</strong> por pagar. El banco cobra intereses por lo que no pagas a tiempo.`
              : `La deuda queda en cero y ${monto} se anotan como ingreso.`}</div>` : ''}`;
        conectarSegmento(hoja, 'pPorque', v => { porque = v; pintar(); });
        $('#pGuardar').textContent = r.tipo === 'mucho' ? 'Registrar pago igual' : 'Registrar pago';
      };
      $('#fPagar').addEventListener('input', () => { $('#pErr').textContent = ''; pintar(); });
      pintar();
      $('#fPagar').addEventListener('submit', async e => {
        e.preventDefault();
        const r = calcular(), fecha = $('#pFecha').value;
        if (!r || r.s + r.d <= 0) { $('#pErr').textContent = 'Escribe cuánto pagaste (ej: 301.30)'; return; }
        if (!fecha || fecha > hoyISO()) { $('#pErr').textContent = 'Revisa la fecha'; return; }
        $('#pGuardar').disabled = true;
        const ajuste_cent = r.tipo === 'igual' || (r.tipo === 'menos' && porque === 'parte') ? 0 : r.dif;
        const ajuste_id = ajuste_cent ? nuevoId() : '', id = nuevoId();
        const deudaAntes = cuentaDe(t).deuda;
        try {
          await guardarJuntos([
            { tabla: 'tarjeta_pagos', datos: { id, tarjeta_id: t.id, ciclo: x.ciclo, fecha, soles_cent: r.s, dolares_cent: r.d, usd_cent: r.d ? usd : 0, ajuste_cent, ajuste_id, cuenta_id: $('#pDe')?.value || '' } },
            ...(ajuste_cent ? [{ tabla: 'transacciones', datos: {
              id: ajuste_id, fecha, tipo: ajuste_cent > 0 ? 'Gasto' : 'Ingreso', monto_cent: Math.abs(ajuste_cent),
              categoria: ajuste_cent > 0 ? 'Deudas/Cuotas' : 'Otros Ingresos',
              descripcion: ajuste_cent > 0 ? 'Diferencia al pagar la tarjeta' : 'La tarjeta costó menos de lo anotado',
              notas: `Pago de ${mesSolo(x.ciclo)}`, evento: '', boleta_id: '', producto_id: '', cantidad: 0, negocio_id: '', medio: '',
              lat: '', lng: '', lugar_id: '', tarjeta_id: '', usd_cent: 0, usado_por: '', recurrente_id: '', cuenta_id: '',
            } }] : []),
          ]);
        } catch (err) {
          console.error(err);
          $('#pErr').textContent = 'No se pudo guardar. Inténtalo de nuevo.';
          $('#pGuardar').disabled = false;
          return;
        }
        cerrarHojaYVolver();
        const bajo = deudaAntes - cuentaDe(t).deuda;
        aviso(`Pago registrado: tu deuda bajó ${soles(bajo)}`, { accion: 'Deshacer', ms: 8000, alAccion: () => borrarPago(id) });
      });
    },
  });
}

/** Quita un pago y la diferencia que anotó. */
async function borrarPago(id) {
  const p = estado.tarjeta_pagos.find(x => x.id === id);
  if (!p) return;
  await guardarJuntos([
    { tabla: 'tarjeta_pagos', datos: { id }, borrar: true },
    ...(p.ajuste_id && estado.transacciones.some(x => x.id === p.ajuste_id) ? [{ tabla: 'transacciones', datos: { id: p.ajuste_id }, borrar: true }] : []),
  ]);
}

function abrirPago(t, p) {
  if (!p) return;
  const linea = (a, b) => `<div><span>${a}</span><span>${b}</span></div>`;
  abrirHoja({
    titulo: `Pago de ${mesSolo(p.ciclo)}`,
    cuerpo: `
      <div class="cuenta-bloque">
        ${linea('Fecha', esc(fechaCorta(p.fecha)))}
        ${linea('En soles', soles(p.soles_cent))}
        ${p.dolares_cent ? linea(`Por los ${p.usd_cent ? dolares(p.usd_cent) : 'dólares'}`, soles(p.dolares_cent)) : ''}
        ${p.ajuste_cent ? linea('Diferencia anotada aparte', `${p.ajuste_cent < 0 ? '− ' : ''}${soles(Math.abs(p.ajuste_cent))}`) : ''}
        <div class="fin"><span>Pagaste</span><span>${soles(p.soles_cent + p.dolares_cent)}</span></div>
      </div>
      <p class="ayuda" style="text-align:left">¿Algo está mal? Elimínalo y regístralo de nuevo: la deuda vuelve a como estaba.</p>`,
    pie: `<button type="button" class="btn btn-peligro btn-bloque" id="pBorrar">${icono.basura(18)}Eliminar pago</button>`,
    alMontar: hoja => hoja.querySelector('#pBorrar').addEventListener('click', async () => {
      await borrarPago(p.id);
      cerrarHojaYVolver();
      aviso('Pago eliminado');
    }),
  });
}

/* ---------- Pagos recurrentes ---------- */
const montoDe = r => r.usd_cent ? aSoles(r.usd_cent, cambio()) : r.monto_cent;

function htmlRecurrentes(t) {
  const hoy = hoyISO();
  const xs = estado.recurrentes.filter(r => r.tarjeta_id === t.id && !r.archivado)
    .map(r => ({ r, e: estadoRecurrente(r, estado.transacciones, hoy) }));
  const detalle = r => {
    const cada = r.dia === t.dia_cierre ? `Al cierre, cada ${r.dia}` : `Cada ${r.dia}`;
    if (r.usd_cent) return `${cada} · ${r.varia ? 'unos' : 'siempre'} ${dolares(r.usd_cent)}`;
    return `${cada} · ${r.varia ? 'varía un poco' : `siempre ${soles(r.monto_cent)}`}`;
  };
  const cuando = e => e.dias <= 0 ? 'Llega hoy' : e.dias === 1 ? 'Llega mañana' : e.dias <= 10 ? `Llega en ${e.dias} días` : `Llega el ${fechaCorta(e.vence)}`;
  const fila = ({ r, e }) => {
    const bien = e.estado === 'cobrado', toca = e.estado === 'confirmar';
    return `
      <button type="button" class="mov" ${toca ? `data-cobro="${esc(r.id)}" data-vence="${e.vence}"` : `data-rec="${esc(r.id)}"`}>
        <span class="tj-ico ${bien ? 'bien' : 'falta'}" aria-hidden="true">${bien ? icono.check(20) : icono.calendario(20)}</span>
        <span class="izq" style="flex:1"><span class="desc" style="display:block">${esc(r.nombre)}</span><span class="meta" style="display:block">${esc(detalle(r))}</span>
          <span class="pildora ${bien ? 'bien' : 'pendiente'}">${bien ? `Cobrado el ${esc(fechaCorta(e.cobro.fecha).toLowerCase())}` : toca ? '¿Ya se cobró? Toca para anotarlo' : esc(cuando(e))}</span></span>
        <span class="der"><span class="monto">${soles(bien ? e.cobro.monto_cent : montoDe(r))}</span></span>
      </button>`.replace('Cobrado el hoy', 'Cobrado hoy').replace('Cobrado el ayer', 'Cobrado ayer');
  };
  const cobrados = xs.filter(x => x.e.estado === 'cobrado');
  const faltan = xs.filter(x => x.e.estado === 'proximo' || x.e.estado === 'confirmar').sort((a, b) => a.e.vence.localeCompare(b.e.vence));
  const noLlegaron = xs.filter(x => x.e.estado === 'nollego');
  const tarjetita = (ico, titulo, texto, pie = '') => `
    <section class="card tj-aviso"><span class="tj-ico" aria-hidden="true">${ico}</span>
      <div><p class="t">${esc(titulo)}</p><p class="d">${texto}</p>${pie}</div></section>`;
  return `
    ${xs.filter(x => x.e.subio).map(({ r, e }) => {
      const f = e.subio.usd ? dolares : soles;
      return tarjetita(icono.repetir(20), `${r.nombre} subió`, `De ${f(e.subio.antes)} a ${f(e.subio.ahora)}.`);
    }).join('')}
    ${noLlegaron.map(({ r, e }) => tarjetita(icono.calendario(20), `${r.nombre} no llegó`,
      `Se esperaba el ${esc(fechaCorta(e.vence))}. ¿Se cobró y falta anotarlo, o ya lo cancelaste?`,
      `<div class="dos-botones"><button type="button" class="btn btn-primario btn-chico" data-cobro="${esc(r.id)}" data-vence="${e.vence}">Anotar</button>
        <button type="button" class="btn btn-secundario btn-chico" data-cancelar="${esc(r.id)}">Lo cancelé</button></div>`)).join('')}
    ${xs.length ? '' : '<div class="sm-tit">PAGOS RECURRENTES</div><p class="ayuda tj-nota">Los que caen solos cada mes: suscripciones, seguros. La app te dice cuáles ya se cobraron y cuáles faltan.</p>'}
    ${cobrados.length ? `<div class="sm-tit con-total"><span>YA SE COBRARON</span><span class="c-ingreso">${cobrados.length} de ${xs.length}</span></div><div class="lista">${cobrados.map(fila).join('')}</div>` : ''}
    ${faltan.length ? `<div class="sm-tit">${faltan.length > 1 ? 'FALTAN' : 'FALTA'}</div><div class="lista">${faltan.map(fila).join('')}</div>` : ''}
    <button type="button" class="btn-texto tj-mas" data-rec-nuevo>${icono.mas(17)}Agregar pago recurrente</button>`;
}

/** Abre el registro ya lleno: solo hay que revisar el monto y guardar. */
function anotarCobro(t, r, vence) {
  if (!r) return;
  abrirRegistro(null, {
    tipo: 'Gasto', descripcion: r.nombre, categoria: r.categoria, fecha: vence,
    monto_cent: montoDe(r), usd_cent: r.usd_cent, tarjeta_id: t.id, usado_por: t.creado_por || '', recurrente_id: r.id,
  });
}

async function dejarRecurrente(r) {
  if (!r) return;
  await guardarNegocio('recurrentes', { ...r, archivado: 1 });
  aviso(`${r.nombre} ya no se espera`, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('recurrentes', { ...r, archivado: 0 }) });
}

function abrirRecurrente(t, r = null) {
  const usd = !!r?.usd_cent;
  abrirHoja({
    titulo: r ? 'Pago recurrente' : 'Nuevo pago recurrente',
    cuerpo: `
      <form id="fRec" novalidate autocomplete="off">
        <div class="campo"><label for="qNombre">Nombre</label>
          <input id="qNombre" class="entrada" maxlength="60" value="${esc(r?.nombre || '')}" placeholder="Ej: música, seguro" /></div>
        ${htmlSegmento('qMoneda', 'Moneda', [['pen', 'Soles'], ['usd', 'Dólares']], usd ? 'usd' : 'pen')}
        <div class="dos-col">
          <div class="campo"><label for="qMonto">Monto</label>
            <input id="qMonto" class="entrada" inputmode="decimal" placeholder="0.00" value="${r ? centimosATexto(usd ? r.usd_cent : r.monto_cent) : ''}" /></div>
          <div class="campo"><label for="qDia">Día del mes</label>
            <input id="qDia" class="entrada" inputmode="numeric" maxlength="2" placeholder="1 a 31" value="${r?.dia ?? ''}" /></div>
        </div>
        ${htmlSegmento('qVaria', '¿Cambia el monto?', [['no', 'Siempre igual'], ['si', 'Varía un poco']], r?.varia ? 'si' : 'no')}
        <div class="campo"><label for="qCat">Categoría</label>
          <select id="qCat" class="entrada">${CATEGORIAS_GASTO.map(c => `<option${c === (r?.categoria || 'Entretenimiento') ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div id="qErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: `<button type="submit" form="fRec" class="btn btn-primario btn-bloque">Guardar</button>
      ${r ? `<div class="dos-botones"><button type="button" class="btn btn-secundario" id="qAnotar">Anotar un cobro</button>
        <button type="button" class="btn btn-secundario" id="qDejar">Lo cancelé</button></div>` : '<p class="ayuda">Guardarlo no anota ningún gasto: lo confirmas tú cuando se cobre.</p>'}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      conectarSegmento(hoja, 'qMoneda');
      conectarSegmento(hoja, 'qVaria');
      $('#qAnotar')?.addEventListener('click', () => luego(() => anotarCobro(t, r, hoyISO())));
      $('#qDejar')?.addEventListener('click', () => { cerrarHojaYVolver(); dejarRecurrente(r); });
      $('#fRec').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = $('#qNombre').value.trim().replace(/\s+/g, ' '), monto = aCentimos($('#qMonto').value), dia = Number($('#qDia').value.trim());
        const mal = (txt, s) => { $('#qErr').textContent = txt; $(s).focus(); };
        if (!nombre) return mal('Escribe el nombre', '#qNombre');
        if (!monto) return mal('Escribe el monto (ej: 26.90)', '#qMonto');
        if (!Number.isInteger(dia) || dia < 1 || dia > 31) return mal('Escribe el día en que se cobra (1 a 31)', '#qDia');
        const enUsd = valorSegmento(hoja, 'qMoneda') === 'usd', hoy = hoyISO();
        await guardarNegocio('recurrentes', {
          ...(r ? { id: r.id } : {}), tarjeta_id: t.id, nombre, categoria: $('#qCat').value, dia,
          monto_cent: enUsd ? 0 : monto, usd_cent: enUsd ? monto : 0, varia: valorSegmento(hoja, 'qVaria') === 'si' ? 1 : 0,
          // No reclama cobros de antes de empezar
          desde: r?.desde || (hoy > t.desde ? hoy : t.desde), archivado: 0,
        });
        cerrarHojaYVolver();
        aviso(`${nombre} guardado`);
      });
    },
  });
}
