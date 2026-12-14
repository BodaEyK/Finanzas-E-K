/* Negocios: los emprendimientos de la familia (ej. Tiendita).
   Su plata va aparte de la casa; lo que se lleva a la casa se registra
   como ingreso "Negocio/Emprendimiento" con el negocio marcado. */

import { datosNegocio, resumenNegocio } from '../negocio.js';
import { soles, esc, mesCorto, nombreMes } from '../formato.js';
import { estado, guardarNegocio } from '../estado.js';
import { icono, chipIcono, dibujo } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { vistaNegocio } from './negocio-ver.js';
import { vistaReportes } from './negocio-reportes.js';
import { vistaFiados, vistaCliente, vistaAjustes } from './negocio-clientes.js';
import { vistaCatalogo, vistaCompras } from './negocio-catalogo.js';
import { vistaCaja } from './negocio-caja.js';
import { paramsNegocio } from './negocio-comun.js';
import { abrirImportar } from './negocio-importar.js';

/** id del negocio abierto (#/negocios?id=…), o '' en la lista. */
export const negocioAbierto = () => new URLSearchParams(location.hash.split('?')[1] || '').get('id') || '';

/* Tipos de negocio: solo cambian el ícono */
export const TIPOS_NEGOCIO = [
  ['tienda', 'Tienda', icono.tienda],
  ['comida', 'Comida', t => dibujo('cubiertos', t)],
  ['servicio', 'Servicios', t => dibujo('maletin', t)],
  ['otro', 'Otro', icono.etiqueta],
];
export const iconoNegocio = (n, t = 22) => (TIPOS_NEGOCIO.find(x => x[0] === n?.icono) || TIPOS_NEGOCIO[0])[2](t);

function subtitulo(n) {
  if (n.usa_stock && n.permite_fiado) return 'Con stock y fiado';
  if (n.usa_stock) return 'Con stock';
  if (n.permite_fiado) return 'Con fiado';
  return 'Ventas al contado';
}

export function vistaNegocios(cont) {
  const { id: abierto, ver, c } = paramsNegocio();
  if (abierto) {
    const negocio = estado.negocios.find(n => n.id === abierto);
    if (negocio && ver === 'fiados') return vistaFiados(cont, negocio);
    if (negocio && ver === 'cliente') return vistaCliente(cont, negocio, c);
    if (negocio && ver === 'ajustes') return vistaAjustes(cont, negocio);
    if (negocio && ver === 'catalogo') return vistaCatalogo(cont, negocio);
    if (negocio && ver === 'compras') return vistaCompras(cont, negocio);
    if (negocio && ver === 'caja') return vistaCaja(cont, negocio);
    if (negocio && ver === 'reportes') return vistaReportes(cont, negocio);
    return vistaNegocio(cont, abierto);
  }
  const negocios = estado.negocios.filter(n => !n.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const mes = estado.mes;
  const mesTxt = mesCorto(mes);

  if (!negocios.length) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.tienda(44)}
        <h3>Todavía no hay negocios</h3>
        <p>Lleva aquí las ventas, los fiados y el stock de un emprendimiento, separado de la plata de la casa.</p>
        <button type="button" class="btn btn-primario" id="nNuevo">${icono.mas(20)}Crear negocio</button>
        <button type="button" class="btn btn-texto" id="nImportar">Cargar desde un archivo</button>
      </div>`;
    cont.querySelector('#nNuevo').addEventListener('click', () => abrirNuevoNegocio());
    cont.querySelector('#nImportar').addEventListener('click', () => abrirImportar());
    return;
  }

  // Lo que pasó entre los negocios y la casa este mes
  const aCasa = estado.transacciones.filter(t => t.negocio_id && t.tipo === 'Ingreso' && t.fecha.slice(0, 7) === mes)
    .reduce((s, t) => s + t.monto_cent, 0);

  cont.innerHTML = `
    <p class="ayuda" style="margin:0 4px">Cada negocio lleva sus ventas, clientes y stock aparte de la plata de la casa.</p>
    <div class="rejilla">
      ${negocios.map(n => tarjeta(n, mes, mesTxt)).join('')}
      <button type="button" class="card negocio-nuevo" id="nNuevo">
        ${chipIcono(icono.mas(20), 'neutro')}
        <span><span class="nombre">Nuevo negocio</span><span class="meta">Productos con stock, pedidos o servicios</span></span>
      </button>
    </div>
    <section class="card negocio-casa">
      ${chipIcono(icono.inicio(18), 'ingreso')}
      <div>
        <div class="nombre">Pasado a la casa en ${esc(nombreMes(mes).toLowerCase())}</div>
        <div class="meta">${soles(aCasa)}. Cuando saques ganancias, quedan como ingreso “Negocio/Emprendimiento”.</div>
      </div>
    </section>
    <button type="button" class="btn btn-texto" id="nImportar" style="align-self:center">Cargar un negocio desde un archivo</button>`;

  cont.querySelector('#nNuevo').addEventListener('click', () => abrirNuevoNegocio());
  cont.querySelector('#nImportar').addEventListener('click', () => abrirImportar());
  cont.querySelectorAll('[data-negocio]').forEach(b => b.addEventListener('click', () => {
    location.hash = '#/negocios?id=' + encodeURIComponent(b.dataset.negocio);
  }));
}

function tarjeta(n, mes, mesTxt) {
  const d = datosNegocio(estado, n.id);
  const r = resumenNegocio(d, { mes });
  const bajos = n.usa_stock ? r.stockBajo.length : 0;
  return `
    <button type="button" class="card negocio" data-negocio="${esc(n.id)}">
      <span class="cab">
        <span class="ico grande" aria-hidden="true">${iconoNegocio(n, 24)}</span>
        <span class="cuerpo"><span class="nombre">${esc(n.nombre)}</span><span class="meta">${esc(subtitulo(n))}</span></span>
        <span class="c-muted">${icono.der(20)}</span>
      </span>
      <span class="cifras">
        <span><span class="etq">Vendido ${esc(mesTxt)}</span><strong>${soles(r.vendido)}</strong></span>
        <span><span class="etq">Ganancia</span><strong class="c-ingreso">${soles(r.ganancia)}</strong></span>
        ${n.permite_fiado
          ? `<span><span class="etq">Por cobrar</span><strong class="c-ahorro">${soles(r.porCobrar)}</strong></span>`
          : `<span><span class="etq">Cobrado</span><strong>${soles(r.cobrado)}</strong></span>`}
      </span>
      ${bajos ? `<span class="alerta-stock">${bajos} producto${bajos > 1 ? 's' : ''} con stock bajo</span>` : ''}
    </button>`;
}

/* ---------- Crear un negocio ---------- */
export function abrirNuevoNegocio() {
  let tipo = 'tienda';
  abrirHoja({
    titulo: 'Nuevo negocio',
    cuerpo: `
      <form id="fNeg" novalidate>
        <div class="campo"><label for="nNombre">Nombre</label>
          <input id="nNombre" class="entrada" maxlength="60" autocomplete="off" placeholder="Ej: Tiendita del barrio" required /></div>
        <div class="campo"><span class="etiqueta" id="nTipoEt">Tipo</span>
          <div class="chips" role="radiogroup" aria-labelledby="nTipoEt">
            ${TIPOS_NEGOCIO.map(([v, txt, ico]) => `<button type="button" class="chip" role="radio" data-tipo="${v}" aria-checked="${v === tipo}">${ico(18)}${txt}</button>`).join('')}
          </div></div>
        <label class="opcion"><span><span class="nombre">Controlar stock</span><span class="meta">Descuenta lo vendido y avisa cuando se acaba</span></span>
          <input type="checkbox" class="interruptor" id="nStock" checked /></label>
        <label class="opcion"><span><span class="nombre">Permitir fiado</span><span class="meta">Anota quién te debe y cóbrale después</span></span>
          <input type="checkbox" class="interruptor" id="nFiado" checked /></label>
        <p id="nErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: '<button type="submit" form="fNeg" class="btn btn-primario btn-bloque">Crear negocio</button>',
    alMontar: hoja => {
      setTimeout(() => hoja.querySelector('#nNombre').focus(), 50);
      hoja.querySelectorAll('[data-tipo]').forEach(b => b.addEventListener('click', () => {
        tipo = b.dataset.tipo;
        hoja.querySelectorAll('[data-tipo]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      }));
      hoja.querySelector('#fNeg').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = hoja.querySelector('#nNombre').value.trim().replace(/\s+/g, ' ');
        const err = hoja.querySelector('#nErr');
        if (!nombre) { err.textContent = 'Escribe el nombre del negocio.'; return; }
        if (estado.negocios.some(n => n.nombre.toLowerCase() === nombre.toLowerCase())) {
          err.textContent = 'Ya tienes un negocio con ese nombre.'; return;
        }
        const n = await guardarNegocio('negocios', {
          nombre, icono: tipo, archivado: 0,
          usa_stock: hoja.querySelector('#nStock').checked ? 1 : 0,
          permite_fiado: hoja.querySelector('#nFiado').checked ? 1 : 0,
        });
        cerrarHojaYVolver();
        aviso(`Listo: “${nombre}” creado.`);
        // Abre el negocio recién creado para empezar a vender
        window.addEventListener('popstate', () => { location.hash = '#/negocios?id=' + encodeURIComponent(n.id); }, { once: true });
      });
    },
  });
}
