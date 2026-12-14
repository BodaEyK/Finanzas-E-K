/* Descargar un negocio en Excel: el mes que se está viendo o todo */

import { estado } from '../estado.js';
import { esc, nombreMes } from '../formato.js';
import { icono } from '../iconos.js';
import { abrirHoja, aviso } from '../ui.js';
import { exportarNegocio, hojasDelNegocio } from '../exportar-negocio.js';
import { htmlSegmento, conectarSegmento, valorSegmento } from './negocio-comun.js';

export function abrirExcelNegocio(negocio) {
  const mes = estado.mes;
  const hojas = hojasDelNegocio(negocio.id);
  abrirHoja({
    titulo: 'Descargar en Excel',
    cuerpo: `
      <p class="ayuda" style="margin:0 2px 12px">${esc(negocio.nombre)}</p>
      ${htmlSegmento('xPeriodo', 'Qué período', [[mes, nombreMes(mes).replace(/^./, c => c.toUpperCase())], ['todo', 'Todo']], mes)}
      <div class="card hojas-excel" aria-label="Hojas del archivo">
        ${hojas.map(([n, t]) => `<div class="fila"><strong>${esc(n)}</strong><span>${esc(t)}</span></div>`).join('')}
      </div>
      <p class="ayuda" style="margin:10px 2px 0">Lo que debes, el stock y la caja siempre salen a hoy.</p>`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="xBajar">${icono.descarga(18)}Descargar Excel</button>`,
    alMontar: hoja => {
      conectarSegmento(hoja, 'xPeriodo');
      hoja.querySelector('#xBajar').addEventListener('click', () => {
        const p = valorSegmento(hoja, 'xPeriodo');
        try {
          exportarNegocio(negocio.id, p === 'todo' ? null : p);
          aviso('Excel descargado');
        } catch (e) {
          console.error(e);
          aviso('No se pudo armar el Excel');
        }
      });
    },
  });
}
