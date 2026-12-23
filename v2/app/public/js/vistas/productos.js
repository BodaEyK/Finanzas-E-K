/* Productos del mes: en qué productos se va la plata (desde las boletas) */

import { productosDelMes } from '../calculos.js';
import { soles, esc, cantidadTexto, fechaCorta } from '../formato.js';
import { estado } from '../estado.js';
import { icono, iconoProducto, chipIcono } from '../iconos.js';
import { abrirEscaner } from './escanear.js';
import { abrirProducto } from './producto.js';
import { abrirBoleta } from './boleta.js';

const VISTAS = [['gasto', 'Más gasto'], ['compras', 'Más compras'], ['subieron', 'Subieron']];
const VISIBLES = 6;
const filtro = { vista: 'gasto', todos: false, mes: null };

export function vistaProductos(cont) {
  if (filtro.mes !== estado.mes) { filtro.mes = estado.mes; filtro.todos = false; }

  if (!estado.boletas.length) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.recibo(44)}
        <h3>Escanea tu primera boleta</h3>
        <p>Toma una foto de la boleta del súper y la app registra el gasto, separa las categorías y aprende qué compran, cuánto y dónde está más barato.</p>
        <button type="button" class="btn btn-primario" data-escanear>${icono.camara(20)}Escanear boleta</button>
      </div>`;
    cont.querySelector('[data-escanear]').addEventListener('click', () => abrirEscaner());
    return;
  }

  const r = productosDelMes(estado.boletas, estado.mes, estado.transacciones, estado.productos);
  const boletasMes = estado.boletas.filter(b => b.fecha.startsWith(estado.mes))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.actualizado_en.localeCompare(a.actualizado_en));

  const lista = filtro.vista === 'gasto' ? r.masGasto : filtro.vista === 'compras' ? r.masCompras : r.subieron;
  const visibles = filtro.todos || lista.length <= VISIBLES + 1 ? lista : lista.slice(0, VISIBLES);
  const resto = lista.slice(visibles.length);

  const fila = f => {
    const sub = [
      `${cantidadTexto(f.cantidad, f.unidad)}${f.unidad === 'u' ? (f.cantidad === 1 ? ' unidad' : ' unidades') : ''}`,
      `${f.compras} compra${f.compras > 1 ? 's' : ''}`,
      f.categoria !== 'Alimentación' ? f.categoria : '',
    ].filter(Boolean).join(' · ');
    const der = filtro.vista === 'subieron'
      ? `<span class="monto c-gasto" style="display:block">+${f.cambioPct.toFixed(0)}%</span><span class="meta" style="display:block">${soles(f.precioPrevio)} » ${soles(f.precioActual)}</span>`
      : `<span class="monto" style="display:block">${soles(f.total)}</span>`;
    return `
      <button type="button" class="mov" ${f.producto_id ? `data-prod="${esc(f.producto_id)}"` : 'disabled'}>
        ${chipIcono(iconoProducto(f.nombre, f.categoria))}
        <span class="izq"><span class="desc" style="display:block">${esc(f.nombre)}</span><span class="meta" style="display:block">${esc(sub)}</span></span>
        <span class="der">${der}</span>
      </button>`;
  };

  cont.innerHTML = `
    <div class="col-a">
    <section class="card hero">
      <div class="card-titulo" style="margin-bottom:0;align-items:center">
        <div class="etiqueta">Gastado en productos</div>
        <button type="button" class="btn btn-secundario btn-chico" data-escanear>${icono.camara(18)}Escanear</button>
      </div>
      <div class="cifra" style="color:var(--text)">${soles(r.total)}</div>
      <div class="nota">${r.nProductos ? `en ${r.nProductos} producto${r.nProductos > 1 ? 's' : ''}${[r.nBoletas ? `de ${r.nBoletas} boleta${r.nBoletas > 1 ? 's' : ''}` : '', r.nSinBoleta ? `${r.nSinBoleta} compra${r.nSinBoleta > 1 ? 's' : ''} sin boleta` : ''].filter(Boolean).map((x, i) => (i ? ' y ' : ' ') + x).join('')}` : 'Sin compras de productos este mes'}</div>
    </section>

    ${r.nProductos ? `
    <div class="segmento" role="radiogroup" aria-label="Ordenar productos">
      ${VISTAS.map(([v, n]) => `<button type="button" role="radio" data-vista="${v}" aria-checked="${filtro.vista === v}">${n}</button>`).join('')}
    </div>
    ${lista.length ? `
    <section class="lista" aria-label="Productos">
      ${visibles.map(fila).join('')}
      ${resto.length ? `<button type="button" class="mov" data-todos>
        ${chipIcono(icono.bolsa(20), 'neutro')}
        <span class="izq"><span class="desc" style="display:block">Otros ${resto.length} producto${resto.length > 1 ? 's' : ''}</span><span class="meta" style="display:block">Toca para ver todos</span></span>
        <span class="der"><span class="monto c-muted" style="display:block">${soles(resto.reduce((s, f) => s + f.total, 0))}</span></span>
      </button>` : ''}
    </section>` : `<p class="ayuda" style="text-align:center;padding:16px">${filtro.vista === 'subieron' ? 'Ningún producto subió de precio respecto a la compra anterior.' : 'Sin productos.'}</p>`}` : ''}

    </div>
    <div class="col-b">
    ${boletasMes.length ? `
    <h2 class="dia">Boletas del mes</h2>
    <section class="lista">
      ${boletasMes.map(b => `
        <button type="button" class="mov" data-boleta="${esc(b.id)}">
          ${chipIcono(icono.recibo(20))}
          <span class="izq"><span class="desc" style="display:block">${esc(b.tienda)}</span>
            <span class="meta" style="display:block">${esc(fechaCorta(b.fecha))} · ${b.items.length} producto${b.items.length === 1 ? '' : 's'}${b.qr_ok ? ' · QR verificado' : ''}</span></span>
          <span class="der"><span class="monto" style="display:block">${soles(b.items.reduce((s, it) => s + it.total_cent, 0))}</span></span>
        </button>`).join('')}
    </section>` : ''}
    </div>`;

  cont.querySelectorAll('[data-escanear]').forEach(x => x.addEventListener('click', () => abrirEscaner()));
  cont.querySelectorAll('[data-vista]').forEach(x => x.addEventListener('click', () => {
    filtro.vista = x.dataset.vista; filtro.todos = false; vistaProductos(cont);
  }));
  cont.querySelector('[data-todos]')?.addEventListener('click', () => { filtro.todos = true; vistaProductos(cont); });
  cont.querySelectorAll('[data-prod]').forEach(x => x.addEventListener('click', () => abrirProducto(x.dataset.prod)));
  cont.querySelectorAll('[data-boleta]').forEach(x => x.addEventListener('click', () => abrirBoleta(x.dataset.boleta)));
}
