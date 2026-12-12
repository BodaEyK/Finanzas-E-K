/* Eventos: gastos agrupados por ocasión (viaje, mudanza, cumpleaños…).
   No se filtra por mes: un evento puede durar varios. */

import { agruparEventos } from '../calculos.js';
import { soles, rangoFechas, esc } from '../formato.js';
import { estado } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirHoja } from '../ui.js';
import { filaMovimiento } from './inicio.js';
import { abrirRegistro } from './registro.js';

export function vistaEventos(cont) {
  const eventos = agruparEventos(estado.transacciones);

  if (!eventos.length) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.etiqueta(44)}
        <h3>Todavía no hay eventos</h3>
        <p>Al registrar un gasto, toca <strong>Evento</strong> y escribe un nombre (ej: “Viaje a Cusco”). Aquí verás cuánto costó en total.</p>
      </div>`;
    return;
  }

  cont.innerHTML = '<div class="rejilla">' + eventos.map((e, i) => {
    const cats = [...e.porCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `
    <button type="button" class="card evento" data-i="${i}">
      <span class="cab">
        <span><span class="nombre" style="display:block">${esc(e.nombre)}</span>
          <span class="meta" style="display:block">${e.n} movimiento${e.n > 1 ? 's' : ''} · ${esc(rangoFechas(e.desde, e.hasta))}</span></span>
        <span class="total">${soles(e.gastos)}</span>
      </span>
      ${cats.length ? `<span class="barras" style="gap:8px">${cats.map(([c, cent]) => `
        <span class="barra-fila" style="display:flex">
          <span class="linea"><span>${esc(c)}</span><strong>${soles(cent)}</strong></span>
          <span class="barra" style="display:block"><span style="width:${Math.round(cent / e.gastos * 100)}%"></span></span>
        </span>`).join('')}</span>` : ''}
      ${e.ingresos ? `<span class="meta">Ingresos asociados ${soles(e.ingresos)} · Neto ${soles(e.gastos - e.ingresos)}</span>` : ''}
    </button>`;
  }).join('') + '</div>';

  cont.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => detalle(eventos[Number(b.dataset.i)])));
}

function detalle(e) {
  const txs = [...e.txs].sort((a, b) => b.fecha.localeCompare(a.fecha));
  abrirHoja({
    titulo: e.nombre,
    cuerpo: `
      <div class="kpis">
        <section class="kpi"><div class="etiqueta">Gastado</div><div class="cifra c-gasto">${soles(e.gastos)}</div></section>
        <section class="kpi"><div class="etiqueta">Movimientos</div><div class="cifra">${e.n}</div><div class="nota">${esc(rangoFechas(e.desde, e.hasta))}</div></section>
      </div>
      <div class="lista">${txs.map(filaMovimiento).join('')}</div>`,
    alMontar: hoja => hoja.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
      const t = estado.transacciones.find(x => x.id === b.dataset.id);
      if (t) { history.back(); setTimeout(() => abrirRegistro(t), 300); }
    })),
  });
}
