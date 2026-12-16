/* Movimientos del mes: filtros, búsqueda y lista por día */

import { delMes, esAhorro } from '../calculos.js';
import { soles, solesConSigno, fechaCorta, tituloDia, esc, normalizar, nombreMes } from '../formato.js';
import { estado } from '../estado.js';
import { icono } from '../iconos.js';
import { filaMovimiento } from './inicio.js';
import { abrirMovimiento } from './gasto.js';

const filtro = { tipo: 'Todos', texto: '' };

export function vistaMovimientos(cont) {
  // La cabecera (filtros y buscador) se monta una vez; al cambiar datos
  // solo se repinta la lista, así no se pierde lo que estás escribiendo.
  if (!cont.querySelector('#movLista')) {
    cont.innerHTML = `
      <div class="col-a fija">
      <div class="segmento" role="radiogroup" aria-label="Filtrar por tipo">
        ${['Todos', 'Gastos', 'Ingresos'].map(t => `<button type="button" role="radio" data-tipo="${t}">${t}</button>`).join('')}
      </div>
      <div class="buscador">
        ${icono.buscar(18)}
        <label for="movBuscar" class="sr-only">Buscar</label>
        <input id="movBuscar" class="entrada" type="search" placeholder="Buscar descripción, categoría o evento" value="${esc(filtro.texto)}" />
      </div>
      <div id="movTotales" class="totales" aria-live="polite"></div>
      </div>
      <div class="col-b">
      <div id="movLista" style="display:flex;flex-direction:column;gap:8px"></div>
      </div>`;

    cont.querySelectorAll('[data-tipo]').forEach(b => b.addEventListener('click', () => {
      filtro.tipo = b.dataset.tipo;
      pintarLista(cont);
    }));
    let t;
    cont.querySelector('#movBuscar').addEventListener('input', e => {
      clearTimeout(t);
      t = setTimeout(() => { filtro.texto = e.target.value; pintarLista(cont); }, 120);
    });
    cont.querySelector('#movLista').addEventListener('click', e => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      const tx = estado.transacciones.find(x => x.id === b.dataset.id);
      if (tx) abrirMovimiento(tx);
    });
  }
  pintarLista(cont);
}

function pintarLista(cont) {
  cont.querySelectorAll('[data-tipo]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.tipo === filtro.tipo)));

  const q = normalizar(filtro.texto);
  const txs = delMes(estado.transacciones, estado.mes)
    .filter(t => filtro.tipo === 'Todos' || (filtro.tipo === 'Gastos' ? t.tipo === 'Gasto' : t.tipo === 'Ingreso'))
    .filter(t => !q || normalizar(`${t.descripcion} ${t.categoria} ${t.evento} ${t.notas}`).includes(q))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.actualizado_en.localeCompare(a.actualizado_en));

  // Mismas reglas que Inicio: el traspaso a Ahorro/Inversión no es gasto
  const ing = txs.filter(t => t.tipo === 'Ingreso').reduce((s, t) => s + t.monto_cent, 0);
  const gas = txs.filter(t => t.tipo === 'Gasto' && !esAhorro(t)).reduce((s, t) => s + t.monto_cent, 0);
  const aho = txs.filter(esAhorro).reduce((s, t) => s + t.monto_cent, 0);
  const celda = (etq, cent, clase) => `<div class="total"><span>${etq}</span><strong class="${clase}">${soles(cent)}</strong></div>`;
  cont.querySelector('#movTotales').innerHTML = txs.length
    ? (filtro.tipo !== 'Gastos' ? celda('Ingresos', ing, 'c-ingreso') : '')
      + (filtro.tipo !== 'Ingresos' ? celda('Gastos', gas, 'c-gasto') : '')
      + (aho && filtro.tipo !== 'Ingresos' ? celda('Ahorro', aho, 'c-ahorro') : '')
    : '';

  const lista = cont.querySelector('#movLista');
  if (!txs.length) {
    lista.innerHTML = `
      <div class="card vacio">
        ${icono.lista(40)}
        <h3>${q || filtro.tipo !== 'Todos' ? 'Nada coincide' : 'Sin movimientos'}</h3>
        <p>${q || filtro.tipo !== 'Todos' ? 'Prueba con otra búsqueda o filtro.' : `No hay movimientos en ${esc(nombreMes(estado.mes))}.`}</p>
      </div>`;
    return;
  }

  const porDia = new Map();
  for (const t of txs) {
    if (!porDia.has(t.fecha)) porDia.set(t.fecha, []);
    porDia.get(t.fecha).push(t);
  }
  const totalDia = items => {
    const ing = items.reduce((s, t) => s + (t.tipo === 'Ingreso' ? t.monto_cent : 0), 0);
    const gas = items.reduce((s, t) => s + (t.tipo === 'Gasto' ? t.monto_cent : 0), 0);
    return [
      gas ? `<span>${solesConSigno(gas, 'Gasto')}</span>` : '',
      ing ? `<span class="c-ingreso">${solesConSigno(ing, 'Ingreso')}</span>` : '',
    ].filter(Boolean).join('<span aria-hidden="true"> · </span>');
  };
  lista.innerHTML = [...porDia.entries()].map(([fecha, items]) => `
    <h2 class="dia"><span>${esc(tituloDia(fecha))}</span><span class="dia-total">${totalDia(items)}</span></h2>
    <div class="lista">${items.map(t => filaMovimiento(t, { fecha: false })).join('')}</div>`).join('')
    + `<p class="ayuda" style="text-align:center;margin-top:4px">${txs.length} movimiento${txs.length > 1 ? 's' : ''}</p>`;
}
