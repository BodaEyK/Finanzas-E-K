/* ============================================================
   Un gasto ya anotado: adjuntarle su boleta, y qué pasa con el paso de
   la alcancía cuando se borra.
   ============================================================ */

import { estado } from '../estado.js';
import { conQue } from '../cuentas.js';
import { cajaDe } from '../negocio.js';
import { soles, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver } from '../ui.js';
import { abrirEscaner } from './escanear.js';

/** Solo un gasto en soles, sin boleta, que no sea un viaje ni un pago especial. */
export const puedeAdjuntar = t => t.tipo === 'Gasto' && !t.boleta_id && !t.usd_cent && !t.viaje && !t.medio
  && !t.id.includes('-previo-') && !cajaDe(t, estado.transacciones);

export function adjuntarA(t) {
  const fila = estado.transacciones.find(x => x.id === t.id) || t, corto = conQue(fila, estado.cuentas).corto.split(' · ')[0];
  abrirEscaner({ titulo: fila.descripcion, cent: fila.monto_cent, como: corto ? `pago de ${corto}` : 'pago', base: fila });
}

/** Al borrar un pago que salió de la alcancía: true = borra también su paso · false = lo deja · null = no borra nada. */
export function preguntarPaso(paso) {
  return new Promise(res => {
    let r = null;
    // Se espera a que cierre la hoja anterior
    setTimeout(() => abrirHoja({
      titulo: '¿Borrar también el paso de la alcancía?',
      cuerpo: `<p class="ayuda" style="text-align:left">Con este pago se anotaron <strong>${esc(soles(paso.monto_cent))}</strong> que salieron de la alcancía hacia tu cuenta. Si el pago no existió, borra los dos.</p>`,
      pie: `<button type="button" class="btn btn-peligro btn-bloque" data-paso="1">Borrar los dos</button>
        <button type="button" class="btn btn-secundario btn-bloque" data-paso="">Borrar solo el pago</button>`,
      alCerrar: () => res(r),
      alMontar: hoja => hoja.querySelectorAll('[data-paso]').forEach(b => b.addEventListener('click', () => { r = !!b.dataset.paso; cerrarHojaYVolver(); })),
    }), 300);
  });
}
