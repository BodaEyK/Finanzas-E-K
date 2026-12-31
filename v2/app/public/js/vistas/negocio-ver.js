/* Un negocio por dentro: lo vendido hoy, el resumen del mes, lo que se
   está acabando y las ventas del mes (tocar una venta la corrige).
   Las ventas se pueden buscar por cliente o producto y filtrar por pago. */

import { conHora, masNuevo } from '../momento.js';
import { datosNegocio, resumenNegocio, resumenDia, pendientePorVenta, pagoPorVenta, gastoDeCaja, textoVuelto } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, mesCorto, nombreMes, normalizar } from '../formato.js';
import { estado } from '../estado.js';
import { icono, dibujo } from '../iconos.js';
import { abrirVenta, iconoProductoNeg } from './venta.js';
import { rutaNegocio, hayQueMontar, htmlBuscador, htmlFiltros, conectarFiltros, etiquetaFiado } from './negocio-comun.js';
import { htmlCasa, htmlListaCasa, abrirPasarCasa } from './negocio-casa.js';
import { abrirExcelNegocio } from './negocio-excel.js';
import { abrirDatosNegocio } from './negocio-cobro.js';
import { abrirMovimiento } from './gasto.js';

const MEDIO = { yape: 'Yape/Plin', efectivo: 'Efectivo' };
const FILTROS_PAGO = [['', 'Todas'], ['fiado', 'Fiado'], ['yape', 'Yape/Plin'], ['efectivo', 'Efectivo'], ['saldo', 'Con saldo']];
const filtro = { texto: '', opcion: '' };   // se recuerda mientras la app está abierta
// Días abiertos o cerrados que tocó el usuario (mientras la app está abierta).
// Sin tocar: hoy abierto y los demás cerrados; al buscar o filtrar, todos abiertos.
const diasTocados = new Map();
const claveDia = (negocioId, fecha, filtrando) => `${negocioId}|${filtrando ? 'f' : 'n'}|${fecha}`;

const cumplePago = (v, op) => !op
  || (op === 'fiado' && v.fiado_cent > 0)
  || (op === 'saldo' && v.saldo_cent > 0)
  || ((op === 'yape' || op === 'efectivo') && v.pagado_cent > 0 && v.medio === op);

export function vistaNegocio(cont, negocioId) {
  const negocio = estado.negocios.find(n => n.id === negocioId);
  if (!negocio) {
    cont.innerHTML = `
      <div class="card vacio">${icono.tienda(44)}<h3>No encontramos este negocio</h3>
        <p>Puede que se haya borrado desde el otro celular.</p>
        <a class="btn btn-secundario" href="#/negocios">Ver negocios</a></div>`;
    return;
  }

  const clave = 'negocio:' + negocioId;
  if (hayQueMontar(cont, clave)) {
    cont.innerHTML = `
      <div class="col-a" data-vista="${esc(clave)}" id="nvA"></div>
      <div class="col-b">
        <h3 class="seccion-titulo" id="nvTitulo"></h3>
        <div class="filtros-caja">
          ${htmlBuscador('nvBuscar', 'Buscar cliente o producto', filtro.texto)}
          ${htmlFiltros('Filtrar por pago', FILTROS_PAGO, filtro.opcion)}
        </div>
        <div id="nvResultado" class="resultado-filtro" aria-live="polite"></div>
        <div id="nvLista" class="dias"></div>
      </div>`;
    conectarFiltros(cont, 'nvBuscar', filtro, () => pintarVentas(cont, negocio));
    cont.querySelector('#nvLista').addEventListener('click', e => {
      const cab = e.target.closest('[data-dia]');
      if (cab) {
        const abierto = cab.getAttribute('aria-expanded') !== 'true';
        diasTocados.set(cab.dataset.dia, abierto);
        cab.setAttribute('aria-expanded', String(abierto));
        cab.closest('.dia-grupo').classList.toggle('abierto', abierto);
        return;
      }
      const b = e.target.closest('[data-venta]');
      const v = b && estado.neg_ventas.find(x => x.id === b.dataset.venta);
      if (v) abrirVenta(negocioId, v);
    });
  }
  pintarResumen(cont, negocio);
  pintarVentas(cont, negocio);
}

/** Muestra las ventas del mes de un producto o cliente. */
export function buscarVentas(negocioId, texto) {
  filtro.opcion = ''; filtro.texto = texto;
  const ruta = rutaNegocio(negocioId), caja = document.querySelector('#nvBuscar');
  if (location.hash !== ruta || !caja) { location.hash = ruta; setTimeout(() => document.querySelector('#nvTitulo')?.scrollIntoView(), 300); return; }
  caja.value = texto;
  caja.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector('#nvTitulo').scrollIntoView({ behavior: 'smooth' });
}

function pintarResumen(cont, negocio) {
  const negocioId = negocio.id;
  const d = datosNegocio(estado, negocioId);
  const mes = estado.mes;
  const hoy = hoyISO();
  const r = resumenNegocio(d, { mes });
  const dia = resumenDia(d, hoy);
  const conCostos = d.compras.length > 0;

  cont.querySelector('#nvA').innerHTML = `
      <a href="#/negocios" class="volver">${icono.izq(18)}Negocios</a>
      <div class="neg-cab-fila"><h2 class="negocio-titulo">${esc(negocio.nombre)}</h2>
        <button type="button" class="btn-icono" id="nDatos" aria-label="Datos del negocio">${icono.lapiz(20)}</button></div>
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
        <a href="${rutaNegocio(negocioId, 'fiados')}"><span class="ico" style="background:var(--ahorro-bg,var(--surface-2));color:var(--ahorro)">${icono.cuenta(20)}</span>Clientes</a>
        ${negocio.permite_fiado ? `<a href="${rutaNegocio(negocioId, 'ajustes')}"><span class="ico" style="background:var(--surface-2);color:var(--ingreso)">${icono.billetera(20)}</span>Ajustes</a>` : ''}
        <a href="${rutaNegocio(negocioId, 'caja')}"><span class="ico" style="background:var(--ok-bg);color:var(--ingreso)">${dibujo('monedas', 20)}</span>Caja</a>
        <a href="${rutaNegocio(negocioId, 'catalogo')}"><span class="ico">${icono.bolsa(20)}</span>Catálogo</a>
        <a href="${rutaNegocio(negocioId, 'compras')}"><span class="ico" style="background:var(--surface-2);color:var(--balance)">${icono.recibo(20)}</span>Compras</a>
        <a href="${rutaNegocio(negocioId, 'reportes')}"><span class="ico" style="background:var(--ok-bg);color:var(--ingreso)">${icono.tendenciaSube(20)}</span>Reportes</a>
      </nav>
      ${negocio.usa_stock && r.stockBajo.length ? `
        <section class="card stock-bajo">
          <div class="stock-bajo-cab"><h3>Se está acabando</h3><a href="${rutaNegocio(negocioId, 'catalogo')}">Ver stock</a></div>
          <div class="chips">${r.stockBajo.map(f => `<span class="chip estatico">${esc(f.producto.nombre)} <strong>${f.stock}</strong></span>`).join('')}</div>
        </section>` : ''}
      ${htmlCasa(negocio, mes)}
      ${htmlListaCasa(negocio, mes)}
      <button type="button" class="btn btn-texto btn-excel" id="nExcel">${icono.descarga(18)}Descargar en Excel</button>`;

  const a = cont.querySelector('#nvA');
  a.querySelector('#nVender').addEventListener('click', () => abrirVenta(negocioId));
  a.querySelector('#nCasa').addEventListener('click', () => abrirPasarCasa(negocio));
  a.querySelector('#nExcel').addEventListener('click', () => abrirExcelNegocio(negocio));
  a.querySelector('#nDatos').addEventListener('click', () => abrirDatosNegocio(estado.negocios.find(n => n.id === negocioId) || negocio));
  a.querySelectorAll('[data-casa]').forEach(b => b.addEventListener('click', () => {
    const t = estado.transacciones.find(x => x.id === b.dataset.casa);
    if (!t) return;
    if (gastoDeCaja(t, estado.transacciones)) abrirMovimiento(t); else abrirPasarCasa(negocio, t);
  }));
}

function pintarVentas(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const mes = estado.mes;
  const nombreDe = id => d.clientes.find(c => c.id === id)?.nombre || '';
  const q = normalizar(filtro.texto);
  const filtrando = !!(q || filtro.opcion);

  const delMes = d.ventas.filter(v => v.fecha.slice(0, 7) === mes);
  const ventas = delMes
    .filter(v => cumplePago(v, filtro.opcion))
    .filter(v => !q || normalizar(`${nombreDe(v.cliente_id) || 'sin nombre'} ${v.items.map(it => it.nombre).join(' ')} ${v.notas || ''}`).includes(q))
    .sort(masNuevo);

  cont.querySelector('#nvTitulo').textContent = `Ventas de ${nombreMes(mes).toLowerCase()}`;
  cont.querySelector('.filtros-caja').hidden = !delMes.length;

  // Resumen de lo filtrado. Si la búsqueda coincide con un producto, se suman
  // solo las unidades e importe de ese producto (no el resto de la venta).
  const res = cont.querySelector('#nvResultado');
  if (filtrando && ventas.length) {
    let unidades = 0, importe = 0, porProducto = false;
    for (const v of ventas) {
      const items = q ? v.items.filter(it => normalizar(it.nombre).includes(q)) : [];
      if (items.length) {
        porProducto = true;
        for (const it of items) { unidades += it.cantidad; importe += it.cantidad * it.precio_cent; }
      } else importe += filtro.opcion === 'fiado' ? v.fiado_cent : v.total_cent;
    }
    const n = ventas.length;
    res.innerHTML = `<strong>${n} venta${n > 1 ? 's' : ''}</strong>${porProducto ? ` · ${unidades} unidad${unidades > 1 ? 'es' : ''}` : ''} · <strong>${soles(importe)}</strong>`
      + (filtro.opcion === 'fiado' && !porProducto ? ' fiados' : '');
  } else res.innerHTML = '';

  const lista = cont.querySelector('#nvLista');
  if (!ventas.length) {
    lista.innerHTML = filtrando
      ? `<div class="card vacio">${icono.buscar(40)}<h3>Nada coincide</h3><p>Prueba con otro nombre o quita el filtro.</p></div>`
      : `<div class="card vacio">${icono.recibo(40)}<h3>Sin ventas en ${esc(nombreMes(mes).toLowerCase())}</h3><p>Toca <strong>Nueva venta</strong> para registrar una.</p></div>`;
    return;
  }

  const pendiente = pendientePorVenta(d), pagoEl = pagoPorVenta(d);
  const porDia = new Map();
  for (const v of ventas) {
    if (!porDia.has(v.fecha)) porDia.set(v.fecha, []);
    porDia.get(v.fecha).push(v);
  }
  const filaVenta = v => {
    const cli = nombreDe(v.cliente_id) || 'Sin nombre';
    const prods = v.items.map(it => `${it.cantidad} ${it.nombre}`).join(', ');
    const pagos = [];
    // Si se pagó de varias formas, cada parte lleva su monto
    const mixta = [v.pagado_cent, v.saldo_cent, v.fiado_cent].filter(Boolean).length > 1;
    if (v.pagado_cent) pagos.push(mixta ? `<span class="parte ${v.medio}">${soles(v.pagado_cent)} ${v.medio === 'yape' ? 'Yape/Plin' : 'efectivo'}</span>` : MEDIO[v.medio] || 'Pagado');
    if (v.saldo_cent) pagos.push(mixta ? `<span class="parte saldo">${soles(v.saldo_cent)} con su saldo</span>` : 'con su saldo');
    if (v.fiado_cent) pagos.push(etiquetaFiado(v, pendiente.get(v.id), soles, pagoEl.get(v.id)));
    if (v.con_cent) pagos.push(esc(textoVuelto(v, soles).replace(/^P/, 'p')));
    const vuelto = estado.neg_ajustes.find(a => a.id === `${v.id}-vuelto`);
    if (vuelto) pagos.push(`<span class="c-ingreso">le debes ${soles(vuelto.monto_cent)}</span>`);
    const prod = d.productos.find(p => p.id === v.items[0]?.producto_id);
    return `
      <button type="button" class="mov" data-venta="${esc(v.id)}">
        <span class="ico" aria-hidden="true">${iconoProductoNeg(prod || { nombre: v.items[0]?.nombre })}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(cli)}</span>
          <span class="meta completa" style="display:block">${esc(prods)} · ${pagos.join(' · ')}${esc(conHora(v))}</span></span>
        <span class="der"><span class="monto">${soles(v.total_cent)}</span>
          ${estado.pendientes.has(`neg_ventas:${v.id}`) ? '<span class="pend" style="display:block">Por enviar</span>' : ''}</span>
      </button>`;
  };
  const hoy = hoyISO();
  const resumenPagos = vs => {
    let yape = 0, efectivo = 0, fiado = 0, saldo = 0, deben = 0;
    for (const v of vs) {
      if (v.medio === 'yape') yape += v.pagado_cent; else efectivo += v.pagado_cent;
      fiado += v.fiado_cent; saldo += v.saldo_cent;
      if (v.fiado_cent) deben += Math.min(v.fiado_cent, pendiente.get(v.id) ?? v.fiado_cent);
    }
    const chips = [['yape', 'Yape', yape], ['efectivo', 'Efectivo', efectivo], ['fiado', 'Fiado', fiado], ['saldo', 'Con saldo', saldo]]
      .filter(([, , m]) => m > 0).map(([c, n, m]) => `<span class="pago-dia ${c}">${n} ${soles(m)}</span>`).join('');
    const linea = (n, m) => m ? `<span><span>${n}</span><strong>${soles(m)}</strong></span>` : '';
    return `
        <span class="dia-cifras"><span>Vendiste<strong>${soles(vs.reduce((s, v) => s + v.total_cent, 0))}</strong></span>
          <span>Te pagaron<strong class="c-ingreso">${soles(yape + efectivo)}</strong></span></span>
        <span class="dia-pagos">${chips}</span>
        ${fiado || saldo ? `<span class="dia-resto">${linea('Fiado, te lo deben', deben)}${linea('Fiado, ya te lo pagaron', fiado - deben)}${linea('Con saldo, ya te lo habían pagado', saldo)}</span>` : ''}`;
  };
  lista.innerHTML = [...porDia].map(([fecha, vs]) => {
    const clave = claveDia(negocio.id, fecha, filtrando);
    const abierto = diasTocados.has(clave) ? diasTocados.get(clave) : (filtrando || fecha === hoy);
    const id = 'dia-' + fecha;
    return `
    <section class="dia-grupo${abierto ? ' abierto' : ''}">
      <button type="button" class="dia-cab" data-dia="${esc(clave)}" aria-expanded="${abierto}" aria-controls="${id}">
        <span class="chev" aria-hidden="true">${icono.der(16)}</span>
        <span class="dia-txt"><strong>${esc(tituloDia(fecha))}</strong><span>${vs.length} venta${vs.length > 1 ? 's' : ''}</span></span>
        ${resumenPagos(vs)}
      </button>
      <div class="lista" id="${id}">${vs.map(filaVenta).join('')}</div>
    </section>`;
  }).join('');
}
