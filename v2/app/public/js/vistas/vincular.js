/* ============================================================
   Agregar y editar cuentas y tarjetas.
   Nunca se pide el número completo, el vencimiento ni la clave.
   ============================================================ */

import { estado, guardarNegocio, guardarJuntos } from '../estado.js';
import { cicloDe, inicioSugerido, sumarDias, comprasDe, cuentaTarjeta } from '../tarjeta.js';
import { BANCOS, nombreCorto, tienePlin, madreDe } from '../cuentas.js';
import { htmlSegmento, conectarSegmento } from './negocio-comun.js';
import { misCuentas } from '../revisar.js';
import { puedeCompartir } from '../compartir.js';
import { aCentimos, centimosATexto, hoyISO, fechaCorta, mesSolo, sumarMeses, soles, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { htmlDisenos, ponerDiseno, disenoElegido, logoApp, logoCuenta, logoEfectivo } from './plastico.js';
import { ordenarCuentas } from './pago-campo.js';
import { nombrePila } from '../personas.js';

const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
const limpio = t => t.trim().replace(/\s+/g, ' ');
const CUENTAS = {
  yape: { nombre: 'Yape', clase: 'billetera', sub: 'Solo cuenta' },
  sip: { nombre: 'Sip', clase: 'billetera', sub: 'Solo cuenta' },
  efectivo: { nombre: 'Efectivo', clase: 'efectivo', sub: 'Lo que tienes en la mano' },
};
const logoIcono = ico => `<span class="logo-l claro" aria-hidden="true">${ico}</span>`;
const filaOpcion = (attr, logo, titulo, meta) => `
  <button type="button" class="mov" ${attr}>${logo}
    <span class="izq"><span class="desc" style="display:block">${esc(titulo)}</span><span class="meta completa" style="display:block">${esc(meta)}</span></span>
    <span class="der c-muted">${icono.der(18)}</span></button>`;

/* ---------- Qué agregar ---------- */
/** persona: si la cuenta es de alguien por quien se anota (personas.js) */
export function abrirAgregar(persona = null) {
  const ya = new Set((persona ? estado.cuentas.filter(c => !c.archivado && c.persona_id === persona.id) : misCuentas()).map(c => c.clase === 'efectivo' ? 'efectivo' : c.banco));
  abrirHoja({
    titulo: persona ? `Agregar cuenta de ${nombrePila(persona)}` : 'Agregar cuenta o tarjeta',
    cuerpo: `
      <div class="lista">
        ${Object.entries(CUENTAS).filter(([k]) => !ya.has(k)).map(([k, c]) => filaOpcion(`data-cuenta="${k}"`, k === 'efectivo' ? logoEfectivo() : logoApp(k), c.nombre, persona && k === 'efectivo' ? 'Lo que tiene en la mano' : c.sub)).join('')}
        ${persona ? '' : filaOpcion('data-tarjeta', logoIcono(icono.tarjeta(19)), 'Tarjeta de débito o crédito', 'De Interbank, BCP, BBVA u otro banco')}
        ${filaOpcion('data-banco', logoIcono(icono.billetera(19)), 'Otra cuenta', 'De un banco u otra app, sin tarjeta')}
      </div>
      <p class="ayuda">Los bancos no dejan leer tu saldo desde otra app. Lo escribes una vez y desde ahí se suma y resta con cada pago.${!persona && puedeCompartir() ? ' O toma una captura donde se vea tu saldo y compártela con Finanzas E&amp;K.' : ''}</p>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-cuenta]').forEach(b => b.addEventListener('click', () => luego(() => abrirCuentaNueva(b.dataset.cuenta, null, persona))));
      hoja.querySelector('[data-tarjeta]')?.addEventListener('click', () => luego(() => abrirVincular()));
      hoja.querySelector('[data-banco]').addEventListener('click', () => luego(() => abrirCuentaNueva('', null, persona)));
    },
  });
}

const nuevaCuenta = datos => {
  const ahora = new Date().toISOString();
  return {
    banco: '', desde: hoyISO(), abierta_en: ahora, comprobado_en: ahora,
    tarjeta: 0, tarjeta_nombre: '', tarjeta_banco: '', termina: '', diseno: '', archivado: 0, tarjeta_de: '', persona_id: '', alcancia: 0, inicial_ok: 0, ...datos,
  };
};
const campoSaldo = (etiqueta, id) => `
  <div class="campo"><label for="${id}">${esc(etiqueta)}</label>
    <div class="monto-grande"><span aria-hidden="true">S/</span><input id="${id}" inputmode="decimal" autocomplete="off" placeholder="0.00" /></div></div>`;
/** Saldo escrito: céntimos, o null si está vacío o mal. */
const leerSaldo = input => input.value.trim() ? aCentimos(input.value) : null;

/** Crea Yape, Sip, efectivo o la cuenta de un banco, con el saldo de ahora. */
export function crearCuenta(tipo, saldo_cent, persona_id = '') {
  const c = CUENTAS[tipo];
  return guardarNegocio('cuentas', nuevaCuenta({ nombre: c?.nombre || BANCOS[tipo], clase: c?.clase || 'banco', banco: tipo === 'efectivo' ? '' : tipo, saldo_cent, persona_id }));
}

/** saldo: el que se leyó de una captura, para corregirlo */
export function abrirCuentaNueva(tipo, saldo = null, persona = null) {
  const c = CUENTAS[tipo] || (BANCOS[tipo] ? { nombre: BANCOS[tipo] } : null);
  abrirHoja({
    titulo: persona ? (c ? `${c.nombre} de ${nombrePila(persona)}` : `Otra cuenta de ${nombrePila(persona)}`) : c ? c.nombre : 'Otra cuenta',
    cuerpo: `
      <form id="fCta" novalidate autocomplete="off">
        ${c ? '' : '<div class="campo"><label for="cNombre">Nombre</label><input id="cNombre" class="entrada" maxlength="40" placeholder="Ej: ahorros, otra app" /></div>'}
        ${campoSaldo(persona ? (tipo === 'efectivo' ? `¿Cuánto tiene ${nombrePila(persona)} en la mano ahora?` : c ? `¿Cuánto dice su ${c.nombre} ahora?` : '¿Cuánto tiene ahora?') : tipo === 'efectivo' ? '¿Cuánto tienes en la mano ahora?' : c ? `¿Cuánto dice ${c.nombre} ahora?` : '¿Cuánto tienes ahora?', 'cSaldo')}
        <p class="ayuda" style="text-align:left">Cuenta desde este momento. Lo que ya anotaste antes no cambia este saldo.</p>
        <div id="cErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: '<button type="submit" form="fCta" class="btn btn-primario btn-bloque">Guardar</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      if (saldo !== null) $('#cSaldo').value = centimosATexto(saldo);
      setTimeout(() => ($('#cNombre') || $('#cSaldo')).focus(), 280);
      $('#fCta').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = c ? c.nombre : limpio($('#cNombre').value), saldo_cent = leerSaldo($('#cSaldo'));
        if (!nombre) { $('#cErr').textContent = 'Escribe un nombre'; $('#cNombre').focus(); return; }
        if (saldo_cent === null) { $('#cErr').textContent = 'Escribe cuánto hay (0 si está vacía)'; $('#cSaldo').focus(); return; }
        if (c) await crearCuenta(tipo, saldo_cent, persona?.id || '');
        else await guardarNegocio('cuentas', nuevaCuenta({ nombre, clase: 'banco', banco: 'otro', saldo_cent, persona_id: persona?.id || '' }));
        cerrarHojaYVolver();
        aviso(`${nombre}: empieza con ${soles(saldo_cent)}`);
      });
    },
  });
}

/* ---------- Vincular una tarjeta, o editar sus datos ----------
   t: tarjeta de crédito a editar · c: cuenta cuya tarjeta de débito se edita o se vincula */
export function abrirVincular({ t = null, c = null } = {}) {
  const editando = !!t || !!c?.tarjeta;
  const propias = ordenarCuentas(misCuentas()).filter(x => !x.tarjeta && x.clase !== 'efectivo');
  const tieneMovs = !!t && (comprasDe(t, estado.transacciones).length > 0 || estado.tarjeta_pagos.some(p => p.tarjeta_id === t.id));
  const bancoDe = b => BANCOS[b] ? b : '';
  const f = {
    tipo: t ? 'credito' : 'debito',
    banco: bancoDe(t?.banco) || bancoDe(c?.tarjeta_banco) || bancoDe(c?.banco) || (editando ? 'otro' : 'interbank'),
    cuenta: c?.id || '',
  };
  let nombreTocado = editando, colorTocado = editando;
  const nombreAuto = () => `${f.tipo === 'credito' ? 'Crédito' : 'Débito'}${f.banco === 'otro' ? '' : ` ${BANCOS[f.banco]}`}`;
  const colorAuto = () => f.tipo === 'debito' && f.banco === 'interbank' ? 'blanco' : 'azul';
  const chip = (v, texto, si) => `<button type="button" class="chip" role="radio" data-v="${v}" aria-checked="${si}">${esc(texto)}</button>`;

  abrirHoja({
    titulo: editando ? 'Datos de la tarjeta' : 'Vincular una tarjeta',
    cuerpo: `
      <form id="fTj" novalidate autocomplete="off">
        <div class="campo"><span class="etiqueta" id="tBancoE">Banco</span>
          <div class="chips" id="tBanco" role="radiogroup" aria-labelledby="tBancoE">${Object.entries(BANCOS).map(([k, n]) => chip(k, n, k === f.banco)).join('')}</div></div>
        ${editando || c ? '' : `<div class="campo"><span class="etiqueta" id="tTipoE">Tipo</span>
          <div class="chips" id="tTipo" role="radiogroup" aria-labelledby="tTipoE">${chip('debito', 'Débito', true)}${chip('credito', 'Crédito', false)}</div></div>`}
        <div id="tDebito" class="campo-pago"${editando || c ? ' hidden' : ''}>
          <div class="campo"><span class="etiqueta" id="tCuentaE">¿De qué cuenta sale la plata?</span>
            <div class="lista" id="tCuenta" role="radiogroup" aria-labelledby="tCuentaE"></div></div>
          <div id="tSaldoCampo">${campoSaldo('¿Cuánto tiene ahora?', 'tSaldo')}</div>
        </div>
        <div id="tCredito" class="campo-pago"${t ? '' : ' hidden'}>
          <div class="campo"><label for="tLinea">Línea total</label>
            <input id="tLinea" class="entrada" inputmode="decimal" placeholder="S/ 0.00" value="${t ? centimosATexto(t.linea_cent) : ''}" /></div>
          <div class="dos-col">
            <div class="campo"><label for="tCierre">Cierra el día</label>
              <input id="tCierre" class="entrada" inputmode="numeric" maxlength="2" placeholder="Ej: 10" value="${t?.dia_cierre ?? ''}" /></div>
            <div class="campo"><label for="tPago">Paga antes del</label>
              <input id="tPago" class="entrada" inputmode="numeric" maxlength="2" placeholder="Ej: 5" value="${t?.dia_pago ?? ''}" /></div>
          </div>
          ${tieneMovs ? '' : `<div class="campo"><label for="tDesde">Empiezo a anotar desde</label>
            <input id="tDesde" class="entrada" type="date" value="${t?.desde || ''}" /></div>`}
        </div>
        <div id="tDentroCampo" class="campo" hidden><span class="etiqueta" id="tDentroE">¿Qué otras cuentas están en esta tarjeta?</span>
          <div class="lista" id="tDentro" role="group" aria-labelledby="tDentroE"></div></div>
        ${htmlDisenos(t ? t.diseno || t.color || 'azul' : (c?.tarjeta && c.diseno) || colorAuto())}
        <div class="dos-col">
          <div class="campo"><label for="tNombre">Nombre</label>
            <input id="tNombre" class="entrada" maxlength="40" value="${esc(t?.nombre || c?.tarjeta_nombre || nombreAuto())}" /></div>
          <div class="campo"><label for="tTermina">Termina en (opcional)</label>
            <input id="tTermina" class="entrada" inputmode="numeric" maxlength="4" placeholder="4 números" value="${esc(t?.termina || c?.termina || '')}" /></div>
        </div>
        ${t ? `<div class="campo"><label for="tNotas">Nota (opcional)</label>
          <input id="tNotas" class="entrada" maxlength="200" value="${esc(t.notas || '')}" placeholder="Ej: la membresía se cobra en marzo" /></div>` : ''}
        <p class="ayuda" style="text-align:left">Nunca se pide el número completo, el vencimiento ni la clave.</p>
        <div id="tErr" class="error-campo" aria-live="polite" tabindex="-1"></div>
        <div id="tGuia" class="tj"></div>
      </form>`,
    pie: `<button type="submit" form="fTj" class="btn btn-primario btn-bloque" id="tGuardar">${editando ? 'Guardar' : 'Vincular'}</button>
      ${editando ? '<button type="button" class="btn-texto" id="tDejar">Ya no uso esta tarjeta</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const credito = () => f.tipo === 'credito';
      const dia = s => { const n = Number($(s).value.trim()); return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null; };
      const mal = (txt, s = '#tErr') => { $('#tErr').textContent = txt; $(s).focus({ preventScroll: true }); $('#tErr').scrollIntoView({ block: 'center' }); };

      const pintarCuentas = () => {
        const fila = (id, logo, titulo, meta) => `
          <button type="button" class="mov" role="radio" data-v="${esc(id)}" aria-checked="${id === f.cuenta}">${logo}
            <span class="izq"><span class="desc" style="display:block">${esc(titulo)}</span><span class="meta" style="display:block">${meta}</span></span>
            <span class="der c-ingreso">${id === f.cuenta ? icono.check(18) : ''}</span></button>`;
        $('#tCuenta').innerHTML = propias.map(x => fila(x.id, logoCuenta(x), x.nombre, 'Ya la tienes')).join('')
          + fila('', logoIcono(icono.mas(18)), 'Una cuenta nueva', 'Escribes su saldo de hoy');
        $('#tSaldoCampo').hidden = !!f.cuenta;
      };
      // Las otras cuentas que se ven con la misma tarjeta (ej. el ahorro)
      const dentro = new Set(c ? misCuentas().filter(x => x.tarjeta_de === c.id).map(x => x.id) : []);
      const posibles = () => credito() ? [] : misCuentas().filter(x => x.clase === 'banco' && !x.tarjeta && x.id !== f.cuenta);
      const pintarDentro = () => {
        const xs = posibles();
        $('#tDentroCampo').hidden = !xs.length;
        $('#tDentro').innerHTML = xs.map(x => `
          <button type="button" class="mov" role="checkbox" data-dentro="${esc(x.id)}" aria-checked="${dentro.has(x.id)}">${logoCuenta(x)}
            <span class="izq"><span class="desc" style="display:block">${esc(x.nombre)}</span></span>
            <span class="casilla" aria-hidden="true">${icono.check(14)}</span></button>`).join('');
      };
      $('#tDentro').addEventListener('click', e => {
        const b = e.target.closest('[data-dentro]');
        if (!b) return;
        const id = b.dataset.dentro;
        if (dentro.has(id)) dentro.delete(id); else dentro.add(id);
        pintarDentro();
        $(`#tDentro [data-dentro="${CSS.escape(id)}"]`).focus({ preventScroll: true });
      });
      const auto = () => {
        if (!nombreTocado) $('#tNombre').value = nombreAuto();
        if (!colorTocado) ponerDiseno(hoja, colorAuto());
      };
      const elegir = (id, alElegir) => $(id)?.addEventListener('click', e => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        $(id).querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
        alElegir(b.dataset.v);
        $('#tErr').textContent = '';
      });
      elegir('#tBanco', v => { f.banco = v; auto(); });
      elegir('#tTipo', v => { f.tipo = v; $('#tDebito').hidden = credito(); $('#tCredito').hidden = !credito(); auto(); pintarGuia(); pintarDentro(); });
      elegir('#tCuenta', v => { f.cuenta = v; pintarCuentas(); pintarDentro(); $(`#tCuenta [data-v="${v}"]`)?.focus({ preventScroll: true }); });
      $('#plColor').addEventListener('click', e => {
        const b = e.target.closest('[data-diseno]');
        if (b) { colorTocado = true; ponerDiseno(hoja, b.dataset.diseno); }
      });
      $('#tNombre').addEventListener('input', () => { nombreTocado = true; });
      pintarCuentas();
      pintarDentro();

      let desdeTocado = !!t;
      function pintarGuia() {
        const dia_cierre = dia('#tCierre'), dia_pago = dia('#tPago');
        if (dia_cierre && !desdeTocado && $('#tDesde')) $('#tDesde').value = inicioSugerido(dia_cierre, hoyISO());
        const desde = $('#tDesde')?.value;
        $('#tGuia').innerHTML = credito() && !t && desde && dia_cierre && dia_pago && dia_cierre !== dia_pago ? htmlGuia({ desde, dia_cierre, dia_pago }) : '';
      }
      ['#tCierre', '#tPago'].forEach(s => $(s).addEventListener('input', pintarGuia));
      $('#tDesde')?.addEventListener('change', () => { desdeTocado = true; pintarGuia(); });

      $('#fTj').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = limpio($('#tNombre').value), termina = $('#tTermina').value.trim(), diseno = disenoElegido(hoja);
        if (!nombre) return mal('Escribe un nombre para la tarjeta', '#tNombre');
        if (termina && !/^\d{4}$/.test(termina)) return mal('Escribe solo los últimos 4 números, o déjalo vacío', '#tTermina');
        if (credito()) {
          const linea_cent = aCentimos($('#tLinea').value), dia_cierre = dia('#tCierre'), dia_pago = dia('#tPago');
          const desde = $('#tDesde') ? $('#tDesde').value : t.desde;
          if (!linea_cent) return mal('Escribe la línea total (ej: 2500)', '#tLinea');
          if (!dia_cierre) return mal('Escribe el día en que cierra (1 a 31)', '#tCierre');
          if (!dia_pago) return mal('Escribe el último día para pagar (1 a 31)', '#tPago');
          if (dia_cierre === dia_pago) return mal('El cierre y el pago no pueden ser el mismo día', '#tPago');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return mal('Elige desde cuándo empiezas', '#tDesde');
          await guardarNegocio('tarjetas', {
            ...(t ? { id: t.id } : {}), nombre, banco: f.banco, termina, diseno, linea_cent, dia_cierre, dia_pago, desde,
            notas: t ? $('#tNotas').value.trim() : '', color: t?.color || 'verde', archivado: 0,
          });
        } else {
          const tarjeta = { tarjeta: 1, tarjeta_nombre: nombre, tarjeta_banco: f.banco, termina, diseno, tarjeta_de: '', alcancia: 0 };
          const otras = posibles();
          let id = f.cuenta;
          if (f.cuenta) await guardarNegocio('cuentas', { id: f.cuenta, ...tarjeta });
          else {
            const saldo_cent = leerSaldo($('#tSaldo'));
            if (saldo_cent === null) return mal('Escribe cuánto tiene la cuenta ahora (0 si está vacía)', '#tSaldo');
            id = (await guardarNegocio('cuentas', nuevaCuenta({ nombre, clase: 'banco', banco: f.banco, saldo_cent, ...tarjeta }))).id;
          }
          const cambian = otras.filter(x => dentro.has(x.id) !== (x.tarjeta_de === id));
          if (cambian.length) await guardarJuntos(cambian.map(x => ({ tabla: 'cuentas', datos: { id: x.id, tarjeta_de: dentro.has(x.id) ? id : '', ...(dentro.has(x.id) ? {} : { alcancia: 0 }) } })));
        }
        cerrarHojaYVolver();
        aviso(editando ? 'Tarjeta guardada' : `${nombre} vinculada`);
      });

      $('#tDejar')?.addEventListener('click', async () => {
        if (t && cuentaTarjeta(t, estado.transacciones, estado.tarjeta_pagos).deuda > 0) return mal('Todavía tiene deuda. Registra el pago y después quítala.');
        const poner = quitar => t
          ? guardarNegocio('tarjetas', { id: t.id, archivado: quitar ? 1 : 0 })
          : guardarNegocio('cuentas', { id: c.id, tarjeta: quitar ? 0 : 1 });
        await poner(true);
        cerrarHojaYVolver();
        aviso(t ? 'Tarjeta quitada. Sus compras siguen en Movimientos.' : 'Tarjeta quitada. La cuenta y su saldo siguen igual.',
          { accion: 'Deshacer', ms: 8000, alAccion: () => poner(false) });
      });
    },
  });
}

/* ---------- Datos de una cuenta ---------- */
export function abrirEditarCuenta(c) {
  // Una alcancía vive dentro de una cuenta con la que sí se paga
  const mias = misCuentas(), paga = mias.filter(x => x.id !== c.id && x.clase === 'banco' && !x.tarjeta_de && (x.tarjeta || tienePlin(x)));
  const puede = c.clase === 'banco' && !c.tarjeta && !c.persona_id && paga.length > 0;
  let guarda = madreDe(c, mias)?.id || '';
  abrirHoja({
    titulo: 'Datos de la cuenta',
    cuerpo: `
      <form id="fCta" novalidate autocomplete="off">
        <div class="campo"><label for="cNombre">Nombre</label>
          <input id="cNombre" class="entrada" maxlength="40" value="${esc(c.nombre)}" /></div>
        ${puede ? `<div class="campo"><span class="etiqueta">¿Es una alcancía?</span>
          ${htmlSegmento('cAlc', '¿Es una alcancía?', [['', 'No'], ...paga.map(x => [x.id, paga.length > 1 ? `Sí, de ${nombreCorto(x, mias)}` : 'Sí'])], guarda)}
          <p class="ayuda" style="text-align:left">Guarda tu ahorro y no paga directo: la plata pasa primero a ${esc(paga.length > 1 ? 'su cuenta' : nombreCorto(paga[0], mias))} y sale desde ahí.</p></div>` : ''}
        <div id="cErr" class="error-campo" aria-live="polite"></div>
      </form>
      ${c.clase === 'efectivo' || c.persona_id ? '' : `<div class="lista">${filaOpcion('data-tj', logoIcono(icono.tarjeta(19)),
        c.tarjeta ? c.tarjeta_nombre : 'Vincular una tarjeta', c.tarjeta ? 'Cambiar color, nombre o los últimos 4 números' : 'Si tienes una de débito de esta cuenta')}</div>`}`,
    pie: `<button type="submit" form="fCta" class="btn btn-primario btn-bloque">Guardar</button>
      <button type="button" class="btn-texto" id="cDejar">Ya no uso esta cuenta</button>`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      $('[data-tj]')?.addEventListener('click', () => luego(() => abrirVincular({ c })));
      if (puede) conectarSegmento(hoja, 'cAlc', v => { guarda = v; });
      $('#fCta').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = limpio($('#cNombre').value);
        if (!nombre) { $('#cErr').textContent = 'Escribe un nombre'; return; }
        await guardarNegocio('cuentas', { id: c.id, nombre, ...(puede ? { alcancia: guarda ? 1 : 0, ...(guarda ? { tarjeta_de: guarda } : {}) } : {}) });
        cerrarHojaYVolver();
        aviso('Cuenta guardada');
      });
      $('#cDejar').addEventListener('click', async () => {
        await guardarNegocio('cuentas', { id: c.id, archivado: 1 });
        cerrarHojaYVolver();
        setTimeout(() => { location.hash = '#/cuentas'; }, 250);
        aviso(`${c.nombre} quitada. Sus movimientos no se borran.`, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('cuentas', { id: c.id, archivado: 0 }) });
      });
    },
  });
}

/** Cómo se empieza con la tarjeta de crédito sin perder ni duplicar nada. */
export function htmlGuia({ desde, dia_cierre, dia_pago }, conPrevio = false) {
  const primero = cicloDe({ dia_cierre, dia_pago }, desde), anterior = sumarMeses(primero, -1);
  const fila = (ico, tit, d, on) => `
    <div class="mov" style="cursor:default"><span class="tj-ico${on ? '' : ' apagado'}" aria-hidden="true">${ico}</span>
      <span class="izq" style="flex:1"><span class="desc" style="display:block">${tit}</span><span class="meta completa" style="display:block">${d}</span></span></div>`;
  return `
    <div class="lista tj-guia">
      ${fila(icono.calendario(20), `Hasta el ${esc(fechaCorta(sumarDias(desde, -1)))}`, 'Como ahora. No anotas esas compras una por una.')}
      ${fila(icono.calendario(20), `Desde el ${esc(fechaCorta(desde))}`, 'Anotas cada compra con “Crédito”.', true)}
      ${fila(icono.check(20), `Pago de ${esc(mesSolo(anterior))}`, conPrevio ? 'Toca “Pagar” en esta tarjeta: se anota solo, como gasto.' : 'Pagas lo anterior y lo anotas como gasto, igual que siempre.')}
      ${fila(icono.check(20), `Pago de ${esc(mesSolo(primero))}`, 'Primer pago nuevo: ya no es un gasto, baja la deuda.', true)}
    </div>
    <div class="aviso bien">Nada se pierde ni se cuenta dos veces. En ${esc(mesSolo(anterior))} verás juntos el pago anterior y las compras nuevas: ese mes saldrá más alto, solo una vez.</div>`;
}
