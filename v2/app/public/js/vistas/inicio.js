/* Inicio: cómo va el mes de un vistazo */

import { resumenMes, gastoPorCategoria, presupuestoVigente } from '../calculos.js';
import { soles, solesConSigno, fechaCorta, esc, nombreMes, mesActual } from '../formato.js';
import { estado, nombreDe, estaPendiente } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirRegistro } from './registro.js';

const MAX_BARRAS = 5;

export function vistaInicio(cont) {
  const r = resumenMes(estado.transacciones, estado.mes);

  if (!estado.transacciones.length) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.billetera(44)}
        <h3>Empieza a registrar</h3>
        <p>Toca el botón <strong>+</strong> para anotar tu primer gasto o ingreso. Se guarda aunque no tengas señal.</p>
        <button type="button" class="btn btn-primario" data-nuevo>${icono.mas(20)}Nuevo movimiento</button>
      </div>`;
    cont.querySelector('[data-nuevo]').addEventListener('click', () => abrirRegistro());
    return;
  }

  const tasa = r.tasaAhorro === null ? '—' : `${r.tasaAhorro.toFixed(1)}%`;
  const notaTasa = r.ahorro > 0 ? `Incluye ${soles(r.ahorro)} en Ahorro` : (r.ingresos ? 'Del total de ingresos' : 'Sin ingresos este mes');
  const notaSaldo = r.saldoAnterior !== 0 ? `Viene ${soles(r.saldoAnterior)} de meses anteriores` : 'Sin arrastre de meses anteriores';

  /* Gastos por categoría (consumo real: sin Ahorro/Inversión) */
  const cats = gastoPorCategoria(r.txMes, { incluirAhorro: false });
  const top = cats.slice(0, MAX_BARRAS);
  const resto = cats.slice(MAX_BARRAS);
  const maximo = Math.max(1, ...top.map(c => c.cent), resto.reduce((s, c) => s + c.cent, 0));
  const { montos } = presupuestoVigente(estado.presupuestos, estado.mes);

  const barra = (nombre, cent, gris = false) => {
    const pres = montos.get(nombre);
    const sub = pres ? ` <span class="c-muted">/ ${soles(pres)}</span>` : '';
    return `
      <div class="barra-fila">
        <div class="linea"><span>${esc(nombre)}</span><strong>${soles(cent)}${gris ? '' : sub}</strong></div>
        <div class="barra${gris ? ' gris' : pres && cent > pres ? ' excedido' : ''}"><span style="width:${Math.max(2, Math.round(cent / maximo * 100))}%"></span></div>
      </div>`;
  };

  const ultimos = [...r.txMes].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.actualizado_en.localeCompare(a.actualizado_en)).slice(0, 4);
  const esteMes = estado.mes === mesActual();

  cont.innerHTML = `
    <section class="card hero" aria-label="Saldo acumulado">
      <div class="etiqueta">Saldo acumulado</div>
      <div class="cifra${r.saldo < 0 ? ' neg' : ''}">${soles(r.saldo)}</div>
      <div class="nota">${esc(notaSaldo)}</div>
    </section>

    <div class="kpis">
      <section class="kpi"><div class="etiqueta">Ingresos</div><div class="cifra c-ingreso">${soles(r.ingresos)}</div></section>
      <section class="kpi"><div class="etiqueta">Gastos</div><div class="cifra c-gasto">${soles(r.gastos)}</div></section>
      <section class="kpi"><div class="etiqueta">Balance del mes</div><div class="cifra c-balance">${soles(r.balance)}</div></section>
      <section class="kpi"><div class="etiqueta">Tasa de ahorro</div><div class="cifra c-ahorro">${tasa}</div><div class="nota">${esc(notaTasa)}</div></section>
    </div>

    <section class="card">
      <div class="card-titulo"><h2>Gastos por categoría</h2><a class="enlace" href="#/presupuesto">Presupuesto</a></div>
      ${top.length ? `<div class="barras">
        ${top.map(c => barra(c.categoria, c.cent)).join('')}
        ${resto.length ? barra(`Otras ${resto.length} categoría${resto.length > 1 ? 's' : ''}`, resto.reduce((s, c) => s + c.cent, 0), true) : ''}
      </div>` : `<p class="ayuda">Sin gastos en ${esc(nombreMes(estado.mes))}.</p>`}
    </section>

    <section class="card" style="padding:0">
      <div class="card-titulo" style="padding:16px 16px 0;margin-bottom:4px"><h2>${esteMes ? 'Últimos movimientos' : 'Movimientos del mes'}</h2><a class="enlace" href="#/movimientos">Ver todos</a></div>
      ${ultimos.length ? ultimos.map(filaMovimiento).join('') : `<p class="ayuda" style="padding:0 16px 16px">Sin movimientos en ${esc(nombreMes(estado.mes))}.</p>`}
    </section>`;

  cont.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
    const t = estado.transacciones.find(x => x.id === b.dataset.id);
    if (t) abrirRegistro(t);
  }));
}

export function filaMovimiento(t, { fecha = true } = {}) {
  const quien = estado.miembros.length > 1 && t.creado_por ? ` · ${esc(nombreDe(t.creado_por))}` : '';
  const evento = t.evento ? ` · ${esc(t.evento)}` : '';
  return `
    <button type="button" class="mov" data-id="${esc(t.id)}">
      <span class="izq">
        <span class="desc" style="display:block">${esc(t.descripcion)}</span>
        <span class="meta" style="display:block">${esc(t.categoria)}${evento}${quien}</span>
      </span>
      <span class="der">
        <span class="monto ${t.tipo === 'Ingreso' ? 'c-ingreso' : ''}" style="display:block">${solesConSigno(t.monto_cent, t.tipo)}</span>
        ${estaPendiente('transacciones', t.id) ? '<span class="pend" style="display:block">Pendiente</span>' : fecha ? `<span class="meta" style="display:block">${esc(fechaCorta(t.fecha))}</span>` : ''}
      </span>
    </button>`;
}
