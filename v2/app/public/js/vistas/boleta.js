/* Detalle de una boleta guardada: sus productos y los gastos que generó */

import { estado, borrarBoleta, restaurarBoleta } from '../estado.js';
import { soles, esc, fechaBoton, cantidadTexto } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { pasoDe } from '../cuentas.js';
import { preguntarPaso } from './adjuntar.js';
import { hora12 } from '../momento.js';
import { abrirProducto } from './producto.js';
import { editarBoleta } from './revision.js';

export function abrirBoleta(id) {
  const b = estado.boletas.find(x => x.id === id);
  if (!b) { aviso('Esa boleta ya no existe'); return; }
  const gastos = estado.transacciones.filter(t => t.boleta_id === id);
  const suma = b.items.reduce((s, it) => s + it.total_cent, 0);

  abrirHoja({
    titulo: 'Boleta',
    cuerpo: `
      <section class="card boleta-cab">
        <div class="boleta-cab-btn" style="cursor:default">
          <span class="izq">
            <span class="tienda">${esc(b.tienda)}</span>
            <span class="meta">${b.comprobante ? `${esc(b.comprobante)} · ` : ''}${esc(fechaBoton(b.fecha))}${b.hora ? `, ${esc(hora12(b.hora))}` : ''}${b.ruc ? ` · RUC ${esc(b.ruc)}` : ''}</span>
          </span>
          <span class="total">${soles(b.total_cent)}</span>
        </div>
        ${b.qr_ok ? `<div class="linea-ok">${icono.check(14)}<span>Verificada con el QR de SUNAT</span></div>` : ''}
      </section>
      ${suma !== b.total_cent ? `<div class="aviso warn">Los productos suman <strong>${soles(suma)}</strong> y la boleta dice <strong>${soles(b.total_cent)}</strong>. Toca <strong>Editar boleta</strong> para agregar lo que falta o corregir el total.</div>` : ''}
      <div class="fila-info"><span>${b.items.length} producto${b.items.length === 1 ? '' : 's'}</span></div>
      <section class="lista">
        ${b.items.map(it => `
          <button type="button" class="item" data-prod="${esc(it.producto_id)}">
            <span class="izq"><span class="nombre">${esc(it.nombre)}</span><span class="texto">${esc(it.texto || '—')}${it.categoria !== 'Alimentación' ? ` · ${esc(it.categoria)}` : ''}</span></span>
            <span class="der"><span class="monto">${soles(it.total_cent)}</span><span class="detalle">${esc(cantidadTexto(it.cantidad, it.unidad))} × ${soles(it.precio_cent)}</span></span>
          </button>`).join('')}
      </section>
      ${gastos.length ? `
        <div class="ayuda" style="text-align:left">Registrada como ${gastos.length} gasto${gastos.length > 1 ? 's' : ''}:</div>
        <div class="reparto">${gastos.map(g => `<span><span>${esc(g.categoria)}</span><strong>${soles(g.monto_cent)}</strong></span>`).join('')}</div>` : ''}`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="bEditar">${icono.lapiz(18)}Editar boleta</button>
      <button type="button" class="btn btn-peligro btn-bloque" id="bBorrar">${icono.basura(18)}Eliminar boleta y sus gastos</button>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-prod]').forEach(x => x.addEventListener('click', () => {
        if (!x.dataset.prod) return;
        cerrarHojaYVolver();
        setTimeout(() => abrirProducto(x.dataset.prod), 300);
      }));
      hoja.querySelector('#bEditar').addEventListener('click', () => {
        cerrarHojaYVolver();
        setTimeout(() => editarBoleta(id), 300);
      });
      hoja.querySelector('#bBorrar').addEventListener('click', async () => {
        cerrarHojaYVolver();
        const paso = gastos[0] && pasoDe(gastos[0], estado.cuenta_movs), conPaso = paso ? await preguntarPaso(paso) : true;
        if (conPaso === null) return;
        await borrarBoleta(id, { paso: conPaso });
        aviso('Boleta eliminada', { accion: 'Deshacer', ms: 8000, alAccion: () => restaurarBoleta(b, gastos, conPaso ? paso : null) });
      });
    },
  });
}
