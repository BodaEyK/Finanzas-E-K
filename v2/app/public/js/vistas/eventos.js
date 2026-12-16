/* Eventos: movimientos agrupados por ocasión (viaje, bono, cumpleaños…).
   Se crean aquí o al anotar un movimiento. No se filtran por mes. */

import { conHora } from '../momento.js';
import { agruparEventos } from '../calculos.js';
import { soles, rangoFechas, fechaCorta, esc, normalizar } from '../formato.js';
import { estado, agregarAEvento, deshacerEvento, renombrarEvento, borrarEvento } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { filaMovimiento } from './inicio.js';
import { abrirMovimiento } from './gasto.js';

const MAX_LISTA = 40;
const todos = () => agruparEventos(estado.transacciones, estado.eventos);
const mismo = (a, b) => a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
const buscar = nombre => todos().find(e => mismo(e.nombre, nombre));
const limpio = t => t.trim().replace(/\s+/g, ' ');

/** "De S/ 820.00 quedan S/ 267.03" o "Te pasaste por…" */
const queda = e => e.ingresos >= e.gastos
  ? `De ${soles(e.ingresos)} quedan <strong class="c-ingreso">${soles(e.ingresos - e.gastos)}</strong>`
  : `De ${soles(e.ingresos)} te pasaste por <strong class="c-gasto">${soles(e.gastos - e.ingresos)}</strong>`;

export function vistaEventos(cont) {
  const eventos = todos();
  const tarjeta = (e, i) => {
    const cats = [...e.porCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `
    <button type="button" class="card evento" data-i="${i}">
      <span class="cab">
        <span><span class="nombre" style="display:block">${esc(e.nombre)}</span>
          <span class="meta" style="display:block">${e.n ? `${e.n} movimiento${e.n > 1 ? 's' : ''} · ${esc(rangoFechas(e.desde, e.hasta))}` : 'Sin movimientos todavía'}</span></span>
        <span class="total">${soles(e.gastos)}</span>
      </span>
      ${e.ingresos ? `
        <span class="barra${e.gastos > e.ingresos ? ' excedido' : ''}" style="display:block"><span style="width:${Math.min(100, Math.round(e.gastos / e.ingresos * 100))}%"></span></span>
        <span class="ev-queda">${queda(e)}</span>`
      : cats.length ? `<span class="barras" style="gap:8px">${cats.map(([c, cent]) => `
        <span class="barra-fila" style="display:flex">
          <span class="linea"><span>${esc(c)}</span><strong>${soles(cent)}</strong></span>
          <span class="barra" style="display:block"><span style="width:${Math.round(cent / e.gastos * 100)}%"></span></span>
        </span>`).join('')}</span>` : ''}
    </button>`;
  };

  cont.innerHTML = `
    <div class="ev-cab"><h2>Eventos</h2>
      <button type="button" class="btn-texto" id="evNuevo">${icono.mas(17)}Nuevo evento</button></div>
    ${eventos.length ? `<div class="rejilla">${eventos.map(tarjeta).join('')}</div>` : `
      <div class="card vacio">
        ${icono.etiqueta(44)}
        <h3>Todavía no hay eventos</h3>
        <p>Crea uno para un viaje, un bono o un cumpleaños. Verás cuánto entró, cuánto gastaste y cuánto queda.</p>
      </div>`}`;
  cont.querySelector('#evNuevo').addEventListener('click', () => abrirElegir());
  cont.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => detalle(eventos[Number(b.dataset.i)].nombre)));
}

/** Crear un evento (sin nombre) o agregar movimientos a uno que ya existe. */
function abrirElegir(nombre = '') {
  const elegidos = new Set();
  const libres = estado.transacciones.filter(t => !t.evento)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || ''));
  let q = '';
  const filas = () => {
    const lista = libres.filter(t => !q || normalizar(`${t.descripcion} ${t.categoria}`).includes(q)).slice(0, MAX_LISTA);
    return lista.map(t => `
      <button type="button" class="mov ev-mov" role="checkbox" data-tx="${esc(t.id)}" aria-checked="${elegidos.has(t.id)}">
        <span class="casilla" aria-hidden="true">${icono.check(14)}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(t.descripcion)}</span>
          <span class="meta" style="display:block">${esc(fechaCorta(t.fecha) + conHora(t))} · ${esc(t.categoria)}</span></span>
        <span class="der"><span class="monto${t.tipo === 'Ingreso' ? ' c-ingreso' : ''}">${t.tipo === 'Ingreso' ? '+ ' : ''}${soles(t.monto_cent)}</span></span>
      </button>`).join('') || '<p class="ayuda" style="padding:14px">Nada coincide.</p>';
  };
  abrirHoja({
    titulo: nombre ? 'Agregar movimientos' : 'Nuevo evento',
    cuerpo: `
      ${nombre ? `<p class="ayuda" style="text-align:left;margin:0">Para <strong>${esc(nombre)}</strong>. Salen los que no están en ningún evento.</p>` : `
        <div class="campo"><label for="evNombre">Nombre</label>
          <input id="evNombre" class="entrada" maxlength="60" autocomplete="off" placeholder="Ej: Viaje a Cusco" /></div>
        <div id="evErr" class="error-campo" aria-live="polite"></div>
        <div class="sm-tit">AGREGAR MOVIMIENTOS (OPCIONAL)</div>`}
      ${libres.length > 8 ? `<div class="buscador">${icono.buscar(18)}<label for="evBuscar" class="sr-only">Buscar movimiento</label>
        <input id="evBuscar" class="entrada" type="search" autocomplete="off" placeholder="Buscar movimiento" /></div>` : ''}
      <div class="lista" id="evLista">${filas()}</div>`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="evGuardar"></button>
      ${nombre ? '' : '<p class="ayuda">Puede quedar vacío y llenarse después.</p>'}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const pintarBoton = () => {
        const n = elegidos.size;
        $('#evGuardar').textContent = nombre ? (n ? `Agregar ${n} movimiento${n > 1 ? 's' : ''}` : 'Elige al menos uno') : 'Crear evento';
        $('#evGuardar').disabled = !!nombre && !n;
      };
      pintarBoton();
      if (!nombre) setTimeout(() => $('#evNombre').focus(), 280);
      $('#evBuscar')?.addEventListener('input', e => { q = normalizar(e.target.value); $('#evLista').innerHTML = filas(); });
      $('#evLista').addEventListener('click', e => {
        const b = e.target.closest('[data-tx]');
        if (!b) return;
        const si = !elegidos.has(b.dataset.tx);
        if (si) elegidos.add(b.dataset.tx); else elegidos.delete(b.dataset.tx);
        b.setAttribute('aria-checked', String(si));
        pintarBoton();
      });
      $('#evGuardar').addEventListener('click', async () => {
        const n = nombre || limpio($('#evNombre').value);
        if (!n) { $('#evErr').textContent = 'Escribe el nombre del evento'; $('#evNombre').focus(); return; }
        if (!nombre && buscar(n)) { $('#evErr').textContent = 'Ya hay un evento con ese nombre.'; $('#evNombre').focus(); return; }
        $('#evGuardar').disabled = true;
        const hecho = await agregarAEvento(n, [...elegidos]);
        cerrarHojaYVolver();
        const k = elegidos.size;
        aviso(nombre ? `${k} movimiento${k > 1 ? 's' : ''} en ${n}` : `Evento “${n}” creado`, { accion: 'Deshacer', ms: 8000, alAccion: () => deshacerEvento(hecho) });
      });
    },
  });
}

function abrirNombre(nombre) {
  abrirHoja({
    titulo: 'Cambiar nombre',
    cuerpo: `<form id="evForm" novalidate><div class="campo"><label for="evNombre">Nombre</label>
      <input id="evNombre" class="entrada" maxlength="60" autocomplete="off" value="${esc(nombre)}" /></div>
      <div id="evErr" class="error-campo" aria-live="polite"></div></form>`,
    pie: '<button type="submit" form="evForm" class="btn btn-primario btn-bloque">Guardar</button>',
    alMontar: hoja => hoja.querySelector('#evForm').addEventListener('submit', async e => {
      e.preventDefault();
      const n = limpio(hoja.querySelector('#evNombre').value);
      const err = hoja.querySelector('#evErr');
      if (!n) { err.textContent = 'Escribe el nombre del evento'; return; }
      if (buscar(n) && !mismo(n, nombre)) { err.textContent = 'Ya hay un evento con ese nombre.'; return; }
      await renombrarEvento(nombre, n);
      cerrarHojaYVolver();
      aviso('Nombre cambiado', { accion: 'Deshacer', ms: 8000, alAccion: () => renombrarEvento(n, nombre) });
    }),
  });
}

function detalle(nombre) {
  const e = buscar(nombre);
  if (!e) return;
  // Primero lo que entró; luego los gastos, del más nuevo al más antiguo
  const txs = [...e.txs].sort((a, b) => (b.tipo === 'Ingreso') - (a.tipo === 'Ingreso') || b.fecha.localeCompare(a.fecha));
  const kpi = (t, v, c = '') => `<section class="kpi"><div class="etiqueta">${t}</div><div class="cifra ${c}">${v}</div></section>`;
  const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
  abrirHoja({
    titulo: e.nombre,
    cuerpo: `
      ${e.ingresos ? `<div class="kpis tres">${kpi('Entró', soles(e.ingresos), 'c-ingreso')}${kpi('Gastado', soles(e.gastos), 'c-gasto')}${
        e.ingresos >= e.gastos ? kpi('Queda', soles(e.ingresos - e.gastos)) : kpi('Te pasaste', soles(e.gastos - e.ingresos), 'c-gasto')}</div>`
      : e.n ? `<div class="kpis">${kpi('Gastado', soles(e.gastos), 'c-gasto')}${kpi('Movimientos', e.n)}</div>` : ''}
      ${e.n ? `<div class="lista">${txs.map(filaMovimiento).join('')}</div>` : '<p class="ayuda" style="text-align:left">Todavía no tiene movimientos.</p>'}`,
    pie: `
      <button type="button" class="btn btn-secundario btn-bloque" id="evAgregar">${icono.mas(17)}Agregar movimientos</button>
      <button type="button" class="btn btn-secundario btn-bloque" id="evRenombrar">${icono.lapiz(17)}Cambiar nombre</button>
      ${e.n ? '' : `<button type="button" class="btn btn-peligro btn-bloque" id="evBorrar">${icono.basura(18)}Eliminar evento</button>`}`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
        const t = estado.transacciones.find(x => x.id === b.dataset.id);
        if (t) luego(() => abrirMovimiento(t));
      }));
      hoja.querySelector('#evAgregar').addEventListener('click', () => luego(() => abrirElegir(e.nombre)));
      hoja.querySelector('#evRenombrar').addEventListener('click', () => luego(() => abrirNombre(e.nombre)));
      hoja.querySelector('#evBorrar')?.addEventListener('click', async () => {
        await borrarEvento(e.nombre);
        cerrarHojaYVolver();
        aviso('Evento eliminado', { accion: 'Deshacer', ms: 8000, alAccion: () => agregarAEvento(e.nombre) });
      });
    },
  });
}
