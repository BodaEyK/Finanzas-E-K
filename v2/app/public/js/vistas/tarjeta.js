/* ============================================================
   Tarjeta de crédito: cuánto debes, las compras de cada pago,
   pagarla y los cobros que se repiten cada mes.
   Los cálculos están en tarjeta.js.
   ============================================================ */

import { estado, guardarNegocio, guardarJuntos, borrarNegocio } from '../estado.js';
import { nuevoId } from '../db.js';
import { CATEGORIAS_GASTO } from '../categorias.js';
import { resumenMes } from '../calculos.js';
import {
  cuentaTarjeta, cicloDe, inicioSugerido, sumarDias, ultimoCambio, aSoles, leerDiferencia,
  estadoRecurrente, comprasDe,
} from '../tarjeta.js';
import { soles, dolares, aCentimos, centimosATexto, hoyISO, mesActual, sumarMeses, fechaCorta, mesSolo, mesCorto, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono, iconoMovimiento, chipIcono } from '../iconos.js';
import { htmlSegmento, conectarSegmento, valorSegmento } from './negocio-comun.js';
import { abrirRegistro } from './registro.js';
import { tarjetasActivas, nombrePila } from './pago-campo.js';

export const cuentaDe = t => cuentaTarjeta(t, estado.transacciones, estado.tarjeta_pagos);
const cambio = () => ultimoCambio(estado.transacciones, estado.tarjeta_pagos);
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
/** "15 de febrero" */
const diaMes = iso => `${Number(iso.slice(8))} de ${mesSolo(iso.slice(0, 7))}`;
const nombreTarjeta = t => /tarjeta/i.test(t.nombre) ? t.nombre : `Tarjeta ${t.nombre}`;

const COLORES = [['verde', 'Verde'], ['terracota', 'Terracota'], ['noche', 'Noche'], ['grafito', 'Grafito']];
const colorDe = t => COLORES.some(([k]) => k === t.color) ? t.color : 'verde';

/** Dibujo propio de la tarjeta: nunca lleva el número ni logos del banco. */
function htmlPlastico(t, etiqueta, monto) {
  const titular = nombrePila(estado.miembros.find(m => m.email === t.creado_por));
  return `
    <section class="plastico ${colorDe(t)}" aria-label="${esc(nombreTarjeta(t))}">
      <div class="pl-cab"><h2>${esc(t.nombre)}</h2><span>Crédito</span></div>
      <div class="pl-chip" aria-hidden="true">
        <svg width="38" height="28" viewBox="0 0 38 28"><rect x=".5" y=".5" width="37" height="27" rx="5" fill="#E7C98A" stroke="#B9965A"/><path d="M0 9.5h12M0 18.5h12M26 9.5h12M26 18.5h12M12 1v26M26 1v26" stroke="#B9965A" fill="none"/></svg>
        <svg width="20" height="24" viewBox="0 0 20 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8.5a7 7 0 0 1 0 7M8 5.5a12 12 0 0 1 0 13M13 2.5a17 17 0 0 1 0 19"/></svg>
      </div>
      <div><p class="pl-et">${esc(etiqueta)}</p>${monto ? `<p class="pl-monto">${monto}</p>` : ''}</div>
      <div class="pl-pie"><strong>${esc(titular)}</strong><span>Cierra ${t.dia_cierre} · Paga antes del ${t.dia_pago}</span></div>
    </section>`;
}

/* ---------- Resumen (Inicio y la pantalla de la tarjeta) ---------- */
function htmlResumen(t, c, { ver = false } = {}) {
  const hoy = hoyISO();
  const empieza = hoy < t.desde && !c.deuda;
  const vencido = c.pagar && c.pagar.limite < hoy;
  const pct = t.linea_cent ? Math.min(100, Math.max(c.deuda > 0 ? 2 : 0, Math.round(c.deuda / t.linea_cent * 100))) : 0;
  const despues = c.despues.reduce((s, x) => s + x.resto, 0);
  const etiqueta = empieza ? `Empiezas a anotar tus compras el ${diaMes(t.desde)}` : !c.pagar ? 'Nada por pagar'
    : `${vencido ? 'Debías pagar' : 'Por pagar'} antes del ${diaMes(c.pagar.limite)}`;
  const monto = empieza ? '' : soles(c.pagar ? c.pagar.resto : 0);
  return `
    ${ver ? '' : htmlPlastico(t, etiqueta, monto)}
    <section class="${ver ? 'card tj-resumen' : 'tj-uso-caja'}" aria-label="${ver ? esc(nombreTarjeta(t)) : 'Línea de crédito'}">
      ${ver ? `<div class="tj-cab"><span class="plastico mini ${colorDe(t)}" aria-hidden="true"></span><h2>${esc(nombreTarjeta(t))}</h2>
        <a class="enlace" href="#/tarjeta">Ver</a></div>
      <p class="tj-et${vencido ? ' c-gasto' : ''}">${esc(etiqueta)}</p>
      ${monto ? `<p class="tj-cifra">${monto}</p>` : ''}` : ''}
      <div class="barra tj-barra"><span style="width:${pct}%"></span></div>
      <div class="tj-uso"><span>Usado ${soles(c.deuda)}</span><span>Libre ${soles(c.libre)} de ${esc((t.linea_cent / 100).toLocaleString('es-PE'))}</span></div>
    </section>
    ${despues > 0 ? `<p class="ayuda tj-nota">Lo usado incluye ${soles(despues)} comprados después del cierre, que se pagan ${c.despues.length > 1 ? 'más adelante' : `en ${esc(mesSolo(c.despues[0].ciclo))}`}.</p>` : ''}`;
}

/** Para Inicio: la tarjeta y lo que de verdad queda. Solo en el mes actual. */
export function htmlTarjetaInicio() {
  if (estado.mes !== mesActual()) return '';
  const lista = tarjetasActivas();
  if (!lista.length) return '';
  const cuentas = lista.map(t => ({ t, c: cuentaDe(t) }));
  const deuda = cuentas.reduce((s, x) => s + x.c.deuda, 0);
  const queda = resumenMes(estado.transacciones, estado.mes).saldo;
  return cuentas.map(({ t, c }) => htmlResumen(t, c, { ver: true })).join('') + (deuda > 0 ? `
    <section class="cuenta-bloque" aria-label="Tu saldo y la tarjeta">
      <div><span>Tienes</span><span>${soles(queda + deuda)}</span></div>
      <div class="c-link"><span>Debes en la tarjeta</span><span>− ${soles(deuda)}</span></div>
      <div class="fin ${queda < 0 ? 'c-gasto' : 'c-ingreso'}"><span>Te queda de verdad</span><span>${soles(queda)}</span></div>
    </section>` : '');
}

/* ---------- Pantalla ---------- */
export function vistaTarjeta(cont) {
  const lista = tarjetasActivas();
  if (!lista.length) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.tarjeta(44)}
        <h3>Tu tarjeta es una forma de pagar</h3>
        <p>Anota cada compra cuando la haces, con su categoría. Verás cuánto debes y cuándo toca pagar.</p>
        <button type="button" class="btn btn-primario" id="tjNueva">${icono.mas(20)}Agregar mi tarjeta</button>
      </div>`;
    cont.querySelector('#tjNueva').addEventListener('click', () => abrirTarjeta());
    return;
  }
  cont.innerHTML = lista.map(htmlTarjeta).join('')
    + `<button type="button" class="btn-texto tj-mas" id="tjNueva">${icono.mas(17)}Agregar otra tarjeta</button>`;
  cont.querySelector('#tjNueva').addEventListener('click', () => abrirTarjeta());

  const de = b => estado.tarjetas.find(t => t.id === b.closest('[data-tj]').dataset.tj);
  const recur = id => estado.recurrentes.find(r => r.id === id);
  const al = (sel, fn) => cont.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
  al('[data-editar]', b => abrirTarjeta(de(b)));
  al('[data-pagar]', b => abrirPagar(de(b)));
  al('[data-id]', b => { const t = estado.transacciones.find(x => x.id === b.dataset.id); if (t) abrirRegistro(t); });
  al('[data-pago]', b => abrirPago(de(b), estado.tarjeta_pagos.find(p => p.id === b.dataset.pago)));
  al('[data-rec]', b => abrirRecurrente(de(b), recur(b.dataset.rec)));
  al('[data-rec-nuevo]', b => abrirRecurrente(de(b)));
  al('[data-cobro]', b => anotarCobro(de(b), recur(b.dataset.cobro), b.dataset.vence));
  al('[data-cancelar]', b => dejarRecurrente(recur(b.dataset.cancelar)));
}

function htmlTarjeta(t) {
  const c = cuentaDe(t);
  const abiertos = c.ciclos.filter(x => x.resto !== 0 && x.compras.length);
  const hoy = hoyISO();
  const compra = x => {
    const quien = x.usado_por && x.usado_por !== t.creado_por ? nombrePila(estado.miembros.find(m => m.email === x.usado_por)) : '';
    const meta = [fechaCorta(x.fecha), x.usd_cent ? `${dolares(x.usd_cent)} · aprox.` : x.categoria, quien].filter(Boolean).join(' · ');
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
      ${hoy < t.desde ? htmlGuia(t) : ''}
      ${abiertos.map(x => `
        <div class="sm-tit con-total"><span>${c.pagar === x ? `PAGAR ANTES DEL ${Number(x.limite.slice(8))} ${esc(mesCorto(x.ciclo).toUpperCase())}` : `SE PAGA EN ${esc(mesSolo(x.ciclo).toUpperCase())}`}</span>
          <span${c.pagar === x ? ' class="c-link"' : ''}>${soles(x.resto)}</span></div>
        ${x.cubierto > 0 ? `<p class="ayuda tj-nota">Ya pagaste ${soles(x.cubierto)} de ${soles(x.total)}.</p>` : ''}
        <div class="lista">${x.compras.map(compra).join('')}</div>`).join('')}
      ${!abiertos.length && hoy >= t.desde ? '<p class="ayuda tj-nota">Cuando anotes un gasto, elige “Tarjeta” en “¿Con qué pagaste?” y aparecerá aquí.</p>' : ''}
      ${c.pagar ? '<button type="button" class="btn btn-primario btn-bloque" data-pagar>Pagar tarjeta</button>' : ''}
      ${htmlRecurrentes(t)}
      ${t.notas ? `<p class="ayuda tj-nota">${esc(t.notas)}</p>` : ''}
      ${c.pagos.length ? `
        <div class="sm-tit">PAGOS HECHOS</div>
        <div class="lista">${c.pagos.slice(0, 12).map(p => `
          <button type="button" class="mov" data-pago="${esc(p.id)}">
            ${chipIcono(icono.check(18), 'ingreso')}
            <span class="izq"><span class="desc" style="display:block">Pago de ${esc(mesSolo(p.ciclo))}</span><span class="meta" style="display:block">${esc(fechaCorta(p.fecha))} · no cuenta como gasto</span></span>
            <span class="der"><span class="monto">${soles(p.soles_cent + p.dolares_cent)}</span></span>
          </button>`).join('')}</div>` : ''}
      <button type="button" class="btn-texto tj-mas" data-editar>${icono.lapiz(17)}Datos de la tarjeta</button>
    </div>`;
}

/** Cómo se empieza sin perder ni duplicar nada. */
function htmlGuia({ desde, dia_cierre, dia_pago }) {
  const primero = cicloDe({ dia_cierre, dia_pago }, desde), anterior = sumarMeses(primero, -1);
  const fila = (ico, t, d, on) => `
    <div class="mov" style="cursor:default"><span class="tj-ico${on ? '' : ' apagado'}" aria-hidden="true">${ico}</span>
      <span class="izq" style="flex:1"><span class="desc" style="display:block">${t}</span><span class="meta completa" style="display:block">${d}</span></span></div>`;
  return `
    <div class="lista tj-guia">
      ${fila(icono.calendario(20), `Hasta el ${esc(fechaCorta(sumarDias(desde, -1)))}`, 'Como ahora. No anotas esas compras una por una.')}
      ${fila(icono.calendario(20), `Desde el ${esc(fechaCorta(desde))}`, 'Anotas cada compra con “Tarjeta”.', true)}
      ${fila(icono.check(20), `Pago de ${esc(mesSolo(anterior))}`, 'Pagas lo anterior y lo anotas como gasto, igual que siempre.')}
      ${fila(icono.check(20), `Pago de ${esc(mesSolo(primero))}`, 'Primer pago nuevo: ya no es un gasto, baja la deuda.', true)}
    </div>
    <div class="aviso bien">Nada se pierde ni se cuenta dos veces. En ${esc(mesSolo(anterior))} verás juntos el pago anterior y las compras nuevas: ese mes saldrá más alto, solo una vez.</div>`;
}

/* ---------- Datos de la tarjeta ---------- */
function abrirTarjeta(t = null) {
  const tieneMovs = !!t && (comprasDe(t, estado.transacciones).length > 0 || estado.tarjeta_pagos.some(p => p.tarjeta_id === t.id));
  abrirHoja({
    titulo: t ? 'Datos de la tarjeta' : 'Agregar mi tarjeta',
    cuerpo: `
      <form id="fTj" novalidate autocomplete="off">
        <div class="dos-col">
          <div class="campo"><label for="tLinea">Línea total</label>
            <input id="tLinea" class="entrada" inputmode="decimal" placeholder="S/ 0.00" value="${t ? centimosATexto(t.linea_cent) : ''}" /></div>
          <div class="campo"><label for="tCierre">Cierra el día</label>
            <input id="tCierre" class="entrada" inputmode="numeric" maxlength="2" placeholder="Ej: 10" value="${t?.dia_cierre ?? ''}" /></div>
        </div>
        <div class="dos-col">
          <div class="campo"><label for="tPago">Paga antes del</label>
            <input id="tPago" class="entrada" inputmode="numeric" maxlength="2" placeholder="Ej: 5" value="${t?.dia_pago ?? ''}" /></div>
          <div class="campo"><label for="tNombre">Banco</label>
            <input id="tNombre" class="entrada" maxlength="40" value="${esc(t?.nombre || '')}" placeholder="Ej: mi banco" /></div>
        </div>
        ${tieneMovs ? '' : `<div class="campo"><label for="tDesde">Empiezo a anotar desde</label>
          <input id="tDesde" class="entrada" type="date" value="${t?.desde || ''}" /></div>`}
        <div class="campo"><label for="tNotas">Nota (opcional)</label>
          <input id="tNotas" class="entrada" maxlength="200" value="${esc(t?.notas || '')}" placeholder="Ej: la membresía se cobra en marzo" /></div>
        <div class="campo"><span class="etiqueta" id="tColorE">Color de la tarjeta</span>
          <div class="pl-colores" id="tColor" role="radiogroup" aria-labelledby="tColorE">${COLORES.map(([k, n]) => `
            <button type="button" role="radio" data-color="${k}" aria-checked="${k === colorDe(t || {})}"><span class="plastico mini ${k}" aria-hidden="true"></span>${n}</button>`).join('')}</div></div>
        <p class="ayuda">No escribas el número de tu tarjeta ni su clave: no hacen falta.</p>
        <div id="tErr" class="error-campo" aria-live="polite"></div>
        <div id="tGuia" class="tj"></div>
      </form>`,
    pie: `<button type="submit" form="fTj" class="btn btn-primario btn-bloque">Guardar</button>
      ${t ? '<button type="button" class="btn-texto" id="tDejar">Ya no uso esta tarjeta</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const dia = s => { const n = Number($(s).value.trim()); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null; };
      $('#tColor').addEventListener('click', e => {
        const b = e.target.closest('[data-color]');
        if (b) $('#tColor').querySelectorAll('[data-color]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      });
      let tocado = !!t;
      const pintarGuia = () => {
        const dia_cierre = dia('#tCierre'), dia_pago = dia('#tPago');
        if (dia_cierre && !tocado && $('#tDesde')) $('#tDesde').value = inicioSugerido(dia_cierre, hoyISO());
        const desde = $('#tDesde')?.value;
        $('#tGuia').innerHTML = !t && desde && dia_cierre && dia_pago && dia_cierre !== dia_pago ? htmlGuia({ desde, dia_cierre, dia_pago }) : '';
      };
      ['#tCierre', '#tPago'].forEach(s => $(s).addEventListener('input', pintarGuia));
      $('#tDesde')?.addEventListener('change', () => { tocado = true; pintarGuia(); });
      $('#fTj').addEventListener('submit', async e => {
        e.preventDefault();
        const linea_cent = aCentimos($('#tLinea').value), dia_cierre = dia('#tCierre'), dia_pago = dia('#tPago');
        const nombre = $('#tNombre').value.trim(), desde = $('#tDesde') ? $('#tDesde').value : t.desde;
        const mal = (txt, s) => { $('#tErr').textContent = txt; $(s).focus(); };
        if (!linea_cent) return mal('Escribe la línea total (ej: 2500)', '#tLinea');
        if (!dia_cierre) return mal('Escribe el día en que cierra (1 a 31)', '#tCierre');
        if (!dia_pago) return mal('Escribe el último día para pagar (1 a 31)', '#tPago');
        if (dia_cierre === dia_pago) return mal('El cierre y el pago no pueden ser el mismo día', '#tPago');
        if (!nombre) return mal('Escribe el banco', '#tNombre');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return mal('Elige desde cuándo empiezas', '#tDesde');
        await guardarNegocio('tarjetas', { ...(t ? { id: t.id } : {}), nombre, linea_cent, dia_cierre, dia_pago, desde, notas: $('#tNotas').value.trim(), color: $('#tColor [aria-checked="true"]').dataset.color, archivado: 0 });
        cerrarHojaYVolver();
        aviso('Tarjeta guardada');
      });
      $('#tDejar')?.addEventListener('click', async () => {
        if (cuentaDe(t).deuda > 0) { $('#tErr').textContent = 'Todavía tiene deuda. Registra el pago y después quítala.'; $('#tErr').scrollIntoView({ block: 'center' }); return; }
        await guardarNegocio('tarjetas', { ...t, archivado: 1 });
        cerrarHojaYVolver();
        aviso('Tarjeta quitada. Sus compras siguen en Movimientos.', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('tarjetas', { ...t, archivado: 0 }) });
      });
    },
  });
}

/* ---------- Pagar ---------- */
export function abrirPagar(t) {
  const x = cuentaDe(t).pagar;
  if (!x) { aviso('No hay nada por pagar en la tarjeta'); return; }
  const yaSoles = x.pagos.reduce((s, p) => s + p.soles_cent, 0), yaUsd = x.pagos.reduce((s, p) => s + p.usd_cent, 0);
  const usd = Math.max(0, x.usd_cent - yaUsd);
  const enDolares = usd ? Math.min(x.resto, x.total - x.soles) : 0;
  const enSoles = usd ? Math.max(0, Math.min(x.resto - enDolares, x.soles - yaSoles)) : x.resto;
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
            { tabla: 'tarjeta_pagos', datos: { id, tarjeta_id: t.id, ciclo: x.ciclo, fecha, soles_cent: r.s, dolares_cent: r.d, usd_cent: r.d ? usd : 0, ajuste_cent, ajuste_id } },
            ...(ajuste_cent ? [{ tabla: 'transacciones', datos: {
              id: ajuste_id, fecha, tipo: ajuste_cent > 0 ? 'Gasto' : 'Ingreso', monto_cent: Math.abs(ajuste_cent),
              categoria: ajuste_cent > 0 ? 'Deudas/Cuotas' : 'Otros Ingresos',
              descripcion: ajuste_cent > 0 ? 'Diferencia al pagar la tarjeta' : 'La tarjeta costó menos de lo anotado',
              notas: `Pago de ${mesSolo(x.ciclo)}`, evento: '', boleta_id: '', producto_id: '', cantidad: 0, negocio_id: '', medio: '',
              lat: '', lng: '', lugar_id: '', tarjeta_id: '', usd_cent: 0, usado_por: '', recurrente_id: '',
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
