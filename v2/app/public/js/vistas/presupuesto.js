/* Presupuesto del mes por categoría */

import { filasPresupuesto, presupuestoVigente } from '../calculos.js';
import { PRESUPUESTO_SUGERIDO, CATEGORIA_AHORRO } from '../categorias.js';
import { soles, aCentimos, centimosATexto, esc, nombreMes } from '../formato.js';
import { estado, guardarPresupuestos } from '../estado.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono, iconoCategoria, chipIcono } from '../iconos.js';

const ETIQUETA = { ok: 'En rango', alerta: 'Cerca del límite', excedido: 'Excedido', sin: 'Sin presupuesto' };

export function vistaPresupuesto(cont) {
  const p = filasPresupuesto(estado.transacciones, estado.presupuestos, estado.mes);

  if (!p.hayPresupuesto) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.presupuesto(44)}
        <h3>Aún no hay presupuesto</h3>
        <p>Empieza con montos sugeridos y ajústalos a tu realidad. Cada mes usa el último presupuesto que definiste.</p>
        <button type="button" class="btn btn-primario" data-sugerido>Usar montos sugeridos</button>
      </div>`;
    cont.querySelector('[data-sugerido]').addEventListener('click', async () => {
      const montos = Object.fromEntries(Object.entries(PRESUPUESTO_SUGERIDO).map(([c, s]) => [c, s * 100]));
      await guardarPresupuestos(estado.mes, montos);
      aviso('Presupuesto creado. Toca una categoría para ajustarla.');
    });
    return;
  }

  // Ahorro/Inversión es una meta, no un gasto: se muestra aparte
  const consumo = p.filas.filter(f => f.categoria !== CATEGORIA_AHORRO);
  const ahorro = p.filas.find(f => f.categoria === CATEGORIA_AHORRO);
  const presConsumo = consumo.reduce((s, f) => s + f.presupuesto, 0);
  const gastoConsumo = consumo.reduce((s, f) => s + f.gastado, 0);
  const disponible = presConsumo - gastoConsumo;
  const pctTotal = presConsumo ? Math.min(100, Math.round(gastoConsumo / presConsumo * 100)) : 0;
  const claseTotal = gastoConsumo > presConsumo ? 'excedido' : pctTotal >= 85 ? 'alerta' : '';

  const orden = { excedido: 0, alerta: 1, sin: 2, ok: 3, vacio: 4 };
  const filas = [...consumo].sort((a, b) => orden[a.estado] - orden[b.estado] || b.gastado - a.gastado);

  cont.innerHTML = `
    <div class="col-a">
    ${p.heredado ? `<div class="aviso info">Usando el presupuesto de <strong>${esc(nombreMes(p.mesOrigen))}</strong>. Si cambias un monto, ${esc(nombreMes(estado.mes))} tendrá su propio presupuesto.</div>` : ''}
    <section class="card hero">
      <div class="etiqueta">${disponible >= 0 ? 'Disponible para gastar' : 'Te pasaste del presupuesto'}</div>
      <div class="cifra${disponible < 0 ? ' neg' : ''}" style="color:${disponible < 0 ? '' : 'var(--ingreso)'}">${soles(Math.abs(disponible))}</div>
      <div class="nota">Gastado ${soles(gastoConsumo)} de ${soles(presConsumo)}</div>
      <div class="barra ${claseTotal}" style="margin-top:12px;height:8px"><span style="width:${pctTotal}%"></span></div>
    </section>

    ${ahorro && (ahorro.presupuesto || ahorro.gastado) ? `
    <section class="card">
      <div class="linea" style="display:flex;justify-content:space-between;font-size:14px">
        <span><strong>Meta de ahorro</strong></span>
        <span><strong class="c-ahorro">${soles(ahorro.gastado)}</strong> <span class="c-muted">/ ${soles(ahorro.presupuesto)}</span></span>
      </div>
      <div class="barra ok" style="margin-top:8px"><span style="width:${ahorro.presupuesto ? Math.min(100, Math.round(ahorro.gastado / ahorro.presupuesto * 100)) : 0}%"></span></div>
      <button type="button" class="btn-texto" data-cat="${esc(CATEGORIA_AHORRO)}" style="padding:0;height:36px;margin-top:2px">Cambiar meta</button>
    </section>` : ''}

    </div>
    <div class="col-b">
    <section class="lista" aria-label="Categorías">
      ${filas.map(f => {
        const pct = f.presupuesto ? Math.round(f.gastado / f.presupuesto * 100) : 0;
        const resta = f.presupuesto - f.gastado;
        const sub = !f.presupuesto
          ? (f.gastado ? 'Gastaste sin presupuesto' : 'Sin presupuesto · toca para definir')
          : resta >= 0 ? `Quedan ${soles(resta)}` : `Excedido por ${soles(-resta)}`;
        return `
        <button type="button" class="pres-fila con-ico" data-cat="${esc(f.categoria)}">
          ${chipIcono(iconoCategoria(f.categoria))}
          <span class="cuerpo">
          <span class="linea"><span class="nombre">${esc(f.categoria)}</span><span><strong>${soles(f.gastado)}</strong> <span class="c-muted">/ ${soles(f.presupuesto)}</span></span></span>
          <span class="barra ${f.estado === 'excedido' ? 'excedido' : f.estado === 'alerta' ? 'alerta' : ''}" style="display:block"><span style="width:${Math.min(100, pct)}%"></span></span>
          <span class="sub"><span>${esc(sub)}</span>${ETIQUETA[f.estado] && (f.gastado || f.estado === 'sin') ? `<span class="etiqueta-estado ${f.estado}">${ETIQUETA[f.estado]}${f.presupuesto ? ` · ${pct}%` : ''}</span>` : ''}</span>
          </span>
        </button>`;
      }).join('')}
    </section>
    </div>`;

  cont.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => editar(b.dataset.cat)));
}

function editar(categoria) {
  const { montos } = presupuestoVigente(estado.presupuestos, estado.mes);
  const actual = montos.get(categoria) || 0;

  abrirHoja({
    titulo: categoria,
    cuerpo: `
      <form id="fPres" novalidate>
        <div class="campo">
          <label for="pMonto">Presupuesto de ${esc(nombreMes(estado.mes))}</label>
          <div class="monto-grande"><span aria-hidden="true">S/</span><input id="pMonto" inputmode="decimal" value="${centimosATexto(actual)}" /></div>
          <div id="ePres" class="error-campo" aria-live="polite"></div>
          <p class="ayuda">Los meses siguientes usarán este monto hasta que lo cambies. Pon 0 para no presupuestar esta categoría.</p>
        </div>
      </form>`,
    pie: `<button type="submit" form="fPres" class="btn btn-primario btn-bloque">Guardar</button>`,
    alMontar: hoja => {
      const input = hoja.querySelector('#pMonto');
      setTimeout(() => { input.focus(); input.select(); }, 280);
      hoja.querySelector('#fPres').addEventListener('submit', async e => {
        e.preventDefault();
        const cent = input.value.trim() === '' ? 0 : aCentimos(input.value);
        if (cent === null) { hoja.querySelector('#ePres').textContent = 'Escribe un monto válido (ej: 600 o 600.50)'; input.setAttribute('aria-invalid', 'true'); return; }
        // Si el mes hereda su presupuesto, se copia completo a este mes antes de cambiar uno
        const cambios = Object.fromEntries(montos);
        if (presupuestoVigente(estado.presupuestos, estado.mes).heredado) {
          await guardarPresupuestos(estado.mes, { ...cambios, [categoria]: cent });
        } else {
          await guardarPresupuestos(estado.mes, { [categoria]: cent });
        }
        cerrarHojaYVolver();
        aviso(`${categoria}: ${soles(cent)}`);
      });
    },
  });
}
