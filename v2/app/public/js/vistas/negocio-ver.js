/* Un negocio por dentro: lo vendido hoy, el resumen del mes, lo que se
   está acabando y las ventas del mes (tocar una venta la corrige). */

import { datosNegocio, resumenNegocio, resumenDia } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, mesCorto, nombreMes } from '../formato.js';
import { estado } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirVenta, iconoProductoNeg } from './venta.js';
import { rutaNegocio } from './negocio-comun.js';
import { htmlCasa, htmlListaCasa, abrirPasarCasa } from './negocio-casa.js';

const MEDIO = { yape: 'Yape/Plin', efectivo: 'Efectivo' };

export function vistaNegocio(cont, negocioId) {
  const negocio = estado.negocios.find(n => n.id === negocioId);
  if (!negocio) {
    cont.innerHTML = `
      <div class="card vacio">${icono.tienda(44)}<h3>No encontramos este negocio</h3>
        <p>Puede que se haya borrado desde el otro celular.</p>
        <a class="btn btn-secundario" href="#/negocios">Ver negocios</a></div>`;
    return;
  }

  const d = datosNegocio(estado, negocioId);
  const mes = estado.mes;
  const hoy = hoyISO();
  const r = resumenNegocio(d, { mes });
  const dia = resumenDia(d, hoy);
  const nombreDe = id => d.clientes.find(c => c.id === id)?.nombre || '';
  const conCostos = d.compras.length > 0;

  const ventasMes = d.ventas.filter(v => v.fecha.slice(0, 7) === mes)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || ''));
  const porDia = new Map();
  for (const v of ventasMes) {
    if (!porDia.has(v.fecha)) porDia.set(v.fecha, []);
    porDia.get(v.fecha).push(v);
  }

  const filaVenta = v => {
    const cli = nombreDe(v.cliente_id) || 'Sin nombre';
    const prods = v.items.map(it => `${it.cantidad > 1 ? it.cantidad + ' ' : ''}${it.nombre}`).join(', ');
    const pagos = [];
    if (v.pagado_cent) pagos.push(MEDIO[v.medio] || 'Pagado');
    if (v.saldo_cent) pagos.push('con su saldo');
    if (v.fiado_cent) pagos.push(`<span class="c-ahorro">fiado${v.pagado_cent || v.saldo_cent ? ' ' + soles(v.fiado_cent) : ''}</span>`);
    const vuelto = estado.neg_ajustes.find(a => a.id === `${v.id}-vuelto`);
    if (vuelto) pagos.push(`<span class="c-ingreso">le debes ${soles(vuelto.monto_cent)}</span>`);
    const prod = d.productos.find(p => p.id === v.items[0]?.producto_id);
    return `
      <button type="button" class="mov" data-venta="${esc(v.id)}">
        <span class="ico" aria-hidden="true">${iconoProductoNeg(prod || { nombre: v.items[0]?.nombre })}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(cli)}</span>
          <span class="meta" style="display:block">${esc(prods)} · ${pagos.join(' · ')}</span></span>
        <span class="der"><span class="monto">${soles(v.total_cent)}</span>
          ${estado.pendientes.has(`neg_ventas:${v.id}`) ? '<span class="pend" style="display:block">Por enviar</span>' : ''}</span>
      </button>`;
  };

  cont.innerHTML = `
    <div class="col-a">
      <a href="#/negocios" class="volver">${icono.izq(18)}Negocios</a>
      <h2 class="negocio-titulo">${esc(negocio.nombre)}</h2>
      <section class="hero negocio-hero">
        <div class="hero-fila">
          <div><div class="hero-etq">Vendido hoy · ${esc(tituloDia(hoy).replace(/^Hoy · /, ''))}</div>
            <div class="hero-monto">${soles(dia.vendido)}</div></div>
          ${negocio.permite_fiado ? `<div class="hero-lado">fiado hoy<strong>${soles(dia.fiado)}</strong></div>` : ''}
        </div>
        <button type="button" class="btn btn-claro btn-bloque" id="nVender">${icono.mas(20)}Nueva venta</button>
      </section>
      <div class="negocio-cifras">
        <section class="kpi"><div class="etiqueta">Vendido ${esc(mesCorto(mes))}</div><div class="cifra">${soles(r.vendido)}</div></section>
        <section class="kpi"><div class="etiqueta">Ganancia</div><div class="cifra c-ingreso">${conCostos ? soles(r.ganancia) : '—'}</div>
          ${conCostos ? '' : '<div class="nota">Falta registrar compras</div>'}</section>
        ${negocio.permite_fiado
          ? `<section class="kpi"><div class="etiqueta">Te deben</div><div class="cifra c-ahorro">${soles(r.porCobrar)}</div>
              ${r.aFavor ? `<div class="nota">Debes ${soles(r.aFavor)}</div>` : ''}</section>`
          : `<section class="kpi"><div class="etiqueta">Cobrado</div><div class="cifra">${soles(r.cobrado)}</div></section>`}
      </div>
      <nav class="accesos" aria-label="Secciones del negocio">
        ${negocio.permite_fiado ? `<a href="${rutaNegocio(negocioId, 'fiados')}"><span class="ico" style="background:var(--ahorro-bg,var(--surface-2));color:var(--ahorro)">${icono.cuenta(20)}</span>Fiados</a>` : ''}
        <a href="${rutaNegocio(negocioId, 'catalogo')}"><span class="ico">${icono.bolsa(20)}</span>Catálogo</a>
        <a href="${rutaNegocio(negocioId, 'compras')}"><span class="ico" style="background:var(--surface-2);color:var(--balance)">${icono.recibo(20)}</span>Compras</a>
      </nav>
      ${negocio.usa_stock && r.stockBajo.length ? `
        <section class="card stock-bajo">
          <div class="stock-bajo-cab"><h3>Se está acabando</h3><a href="${rutaNegocio(negocioId, 'catalogo')}">Ver stock</a></div>
          <div class="chips">${r.stockBajo.map(f => `<span class="chip estatico">${esc(f.producto.nombre)} <strong>${f.stock}</strong></span>`).join('')}</div>
        </section>` : ''}
      ${htmlCasa(negocio, mes)}
      ${htmlListaCasa(negocio, mes)}
    </div>
    <div class="col-b">
      <section>
        <h3 class="seccion-titulo">Ventas de ${esc(nombreMes(mes).toLowerCase())}</h3>
        ${ventasMes.length ? [...porDia].map(([fecha, vs]) => `
          <div class="dia"><span>${esc(tituloDia(fecha))}</span><span class="dia-total">${soles(vs.reduce((s, v) => s + v.total_cent, 0))}</span></div>
          <div class="lista">${vs.map(filaVenta).join('')}</div>`).join('')
        : `<div class="card vacio">${icono.recibo(40)}<h3>Sin ventas este mes</h3><p>Toca <strong>Nueva venta</strong> para registrar la primera.</p></div>`}
      </section>
    </div>`;

  cont.querySelector('#nVender').addEventListener('click', () => abrirVenta(negocioId));
  cont.querySelector('#nCasa').addEventListener('click', () => abrirPasarCasa(negocio));
  cont.querySelectorAll('[data-casa]').forEach(b => b.addEventListener('click', () => {
    const t = estado.transacciones.find(x => x.id === b.dataset.casa);
    if (t) abrirPasarCasa(negocio, t);
  }));
  cont.querySelectorAll('[data-venta]').forEach(b => b.addEventListener('click', () => {
    const v = estado.neg_ventas.find(x => x.id === b.dataset.venta);
    if (v) abrirVenta(negocioId, v);
  }));
}
