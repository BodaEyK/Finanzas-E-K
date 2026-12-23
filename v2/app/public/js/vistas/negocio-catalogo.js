/* Catálogo (lo que vende el negocio, con stock) y compras de mercadería.
   El stock = lo comprado − lo vendido; el costo es el promedio de lo comprado. */

import { textoHora, conHora } from '../momento.js';
import { datosNegocio, stockPorProducto, valorStock, iconoSnack, resumenNegocio, prestamosNegocio, cubiertoPorCompras, gastosSinCompra, nombreCortoNegocio } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, fechaCorta, nombreMes, normalizar, aCentimos, centimosATexto } from '../formato.js';
import { estado, guardarNegocio, borrarNegocio, guardarJuntos } from '../estado.js';
import { nuevoId } from '../db.js';
import { icono, dibujo } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { rutaNegocio, cabecera, hayQueMontar, htmlBuscador, htmlFiltros, conectarFiltros, conectarSegmento, valorSegmento } from './negocio-comun.js';
import { iconoProductoNeg } from './venta.js';
import { abrirPaseBoleta, pasarAlNegocio, paseListo, textoPase, pendientesDeBoleta, ultimoPase, olvidarPase } from './negocio-boleta.js';

const ICONOS = [
  ['snack', 'Bolsa'], ['galleta', 'Galleta'], ['chocolate', 'Chocolate'], ['dona', 'Dona'],
  ['caramelo', 'Dulce'], ['botella', 'Bebida'], ['pan', 'Pan'], ['taza', 'Café'], ['fruta', 'Fruta'], ['bolsa', 'Otro'],
];
let _orden = 'stock';   // se recuerda mientras la app está abierta
const filtroCat = { texto: '', opcion: '' };
const FILTROS_CAT = [['', 'Todos'], ['bajo', 'Stock bajo'], ['sin', 'Sin compras']];

/* ---------- Catálogo ---------- */
export function vistaCatalogo(cont, negocio) {
  const clave = 'catalogo:' + negocio.id;
  if (hayQueMontar(cont, clave)) {
    cont.innerHTML = `
      <div class="col-a fija" data-vista="${esc(clave)}">
        ${cabecera(negocio.nombre, rutaNegocio(negocio.id), 'Catálogo y stock',
          `<button type="button" class="btn-icono" id="pNuevo" aria-label="Agregar producto">${icono.mas(22)}</button>`)}
        <div id="pKpis"></div>
        ${negocio.usa_stock ? `
          <div class="segmento" role="radiogroup" aria-label="Ordenar">
            ${[['stock', 'Stock'], ['vendido', 'Más vendido'], ['ganancia', 'Ganancia']].map(([v, n]) =>
              `<button type="button" role="radio" data-orden="${v}" aria-checked="${_orden === v}">${n}</button>`).join('')}
          </div>` : ''}
        <div class="dos-botones">
          <a class="btn btn-secundario" href="${rutaNegocio(negocio.id, 'compras')}">${icono.bolsa(18)}Compras</a>
          <button type="button" class="btn btn-primario" id="pComprar">${icono.mas(18)}Nueva compra</button>
        </div>
        ${negocio.usa_stock ? '<p class="ayuda" style="margin:0 4px">El número es lo que queda; en rojo cuando llega al mínimo. Las compras suman stock y definen el costo.</p>' : ''}
      </div>
      <div class="col-b">
        <div class="filtros-caja">
          ${htmlBuscador('pBuscar', 'Buscar producto', filtroCat.texto)}
          ${negocio.usa_stock ? htmlFiltros('Filtrar productos', FILTROS_CAT, filtroCat.opcion) : ''}
        </div>
        <div id="pLista" class="dias"></div>
      </div>`;
    const repintar = () => pintarCatalogo(cont, negocio);
    conectarFiltros(cont, 'pBuscar', filtroCat, repintar);
    cont.querySelectorAll('[data-orden]').forEach(b => b.addEventListener('click', () => {
      _orden = b.dataset.orden;
      cont.querySelectorAll('[data-orden]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      repintar();
    }));
    cont.querySelector('#pLista').addEventListener('click', e => {
      if (e.target.closest('#pNuevo2')) return abrirProducto(negocio, null);
      const b = e.target.closest('[data-prod]');
      if (b) abrirProducto(negocio, estado.neg_productos.find(p => p.id === b.dataset.prod));
    });
    cont.querySelector('#pNuevo').addEventListener('click', () => abrirProducto(negocio, null));
    cont.querySelector('#pKpis').addEventListener('click', async e => {
      const b = e.target.closest('[data-borrar-ajuste]');
      if (!b) return;
      const previa = await borrarNegocio('neg_inventario', b.dataset.borrarAjuste);
      if (previa) aviso('Ajuste borrado', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('neg_inventario', previa) });
    });
    cont.querySelector('#pComprar').addEventListener('click', () => abrirCompra(negocio, null));
  }
  pintarCatalogo(cont, negocio);
}

function pintarCatalogo(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const st = stockPorProducto(d);
  const vs = valorStock(d);
  const dato = p => st.get(p.id) || { stock: 0, vendido: 0, costo: 0, comprado: 0 };
  const bajo = p => negocio.usa_stock && dato(p).stock <= (p.stock_minimo ?? 3);
  const q = normalizar(filtroCat.texto);
  const cumple = p => (!q || normalizar(p.nombre).includes(q))
    && (!filtroCat.opcion || (filtroCat.opcion === 'bajo' ? bajo(p) : !dato(p).comprado));
  const activos = d.productos.filter(p => !p.archivado);
  const archivados = d.productos.filter(p => p.archivado && cumple(p));
  const orden = {
    stock: (a, b) => dato(a).stock - dato(b).stock,
    vendido: (a, b) => dato(b).vendido - dato(a).vendido,
    ganancia: (a, b) => (b.precio_cent - dato(b).costo) - (a.precio_cent - dato(a).costo),
  };
  const lista = activos.filter(cumple).sort((a, b) => (negocio.usa_stock || _orden !== 'stock' ? orden[_orden](a, b) : 0) || a.nombre.localeCompare(b.nombre, 'es'));

  // Ajustes de inventario del mes (pérdidas, consumo y conteos)
  const mes = estado.mes;
  const r = resumenNegocio(d, { mes });
  const ajustesMes = d.inventario.filter(i => i.fecha.slice(0, 7) === mes)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || ''));
  const nombreProd = id => d.productos.find(p => p.id === id)?.nombre || 'Producto borrado';
  const textoAjuste = i => i.tipo === 'conteo' ? (i.cantidad > 0 ? `sobraron ${i.cantidad} al contar` : `faltaron ${-i.cantidad} al contar`)
    : `${-i.cantidad} ${i.tipo === 'consumo' ? 'consumido' + (i.cantidad < -1 ? 's' : '') : (i.motivo || 'perdido').toLowerCase()}`;
  cont.querySelector('#pKpis').innerHTML = negocio.usa_stock ? `
    <div class="kpis">
      <section class="kpi"><div class="etiqueta">Stock a precio de costo</div><div class="cifra">${soles(vs.costo)}</div></section>
      <section class="kpi"><div class="etiqueta">Si vendes todo, ganas</div><div class="cifra c-ingreso">+ ${soles(vs.ganancia)}</div></section>
    </div>
    ${ajustesMes.length ? `
      <details class="card perdido">
        <summary>${r.perdido ? `Perdido en ${esc(nombreMes(mes).toLowerCase())}: <strong>${soles(r.perdido)}</strong> · ${r.unidadesPerdidas} unidad${r.unidadesPerdidas === 1 ? '' : 'es'}`
          : `Ajustes de stock en ${esc(nombreMes(mes).toLowerCase())}: ${ajustesMes.length}`}</summary>
        <p class="meta">Ya se descuenta de la ganancia (al costo).</p>
        ${ajustesMes.map(i => `
          <div class="prestamo-fila">
            <span>${esc(nombreProd(i.producto_id))} · ${esc(textoAjuste(i))} · ${esc(tituloDia(i.fecha) + conHora(i))}</span>
            <button type="button" class="btn btn-texto btn-chico c-gasto" data-borrar-ajuste="${esc(i.id)}">Borrar</button>
          </div>`).join('')}
      </details>` : ''}` : '';
  cont.querySelector('.filtros-caja').hidden = d.productos.length < 2;

  const fila = p => {
    const f = dato(p);
    const margen = f.costo ? ` · <span class="c-ingreso">gana ${soles(Math.round(p.precio_cent - f.costo))}</span>` : ' · sin compras';
    return `
      <button type="button" class="mov" data-prod="${esc(p.id)}">
        <span class="ico" aria-hidden="true">${iconoProductoNeg(p)}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(p.nombre)}</span>
          <span class="meta" style="display:block">Vende ${soles(p.precio_cent)}${margen}${_orden === 'vendido' && f.vendido ? ` · vendió ${f.vendido}` : ''}</span></span>
        ${negocio.usa_stock ? `<span class="stock-num${bajo(p) ? ' bajo' : ''}" aria-label="Quedan ${f.stock}">${f.stock}</span>` : ''}
      </button>`;
  };

  const caja = cont.querySelector('#pLista');
  if (!activos.length && !archivados.length) {
    caja.innerHTML = `<div class="card vacio">${icono.bolsa(40)}<h3>Sin productos</h3><p>Agrega lo que vendes con su precio. También puedes hacerlo al registrar una venta.</p>
      <button type="button" class="btn btn-primario" id="pNuevo2">${icono.mas(18)}Agregar producto</button></div>`;
    return;
  }
  caja.innerHTML = `
    ${lista.length ? `<div class="lista">${lista.map(fila).join('')}</div>`
      : `<div class="card vacio">${icono.buscar(40)}<h3>Nada coincide</h3><p>Prueba con otro nombre o quita el filtro.</p></div>`}
    ${archivados.length ? `<details class="archivados"><summary>Ocultos (${archivados.length})</summary>
      <div class="lista">${archivados.map(fila).join('')}</div></details>` : ''}`;
}

/* ---------- Crear o editar un producto ---------- */
export function abrirProducto(negocio, producto) {
  const d = datosNegocio(estado, negocio.id);
  const f = producto ? stockPorProducto(d).get(producto.id) : null;
  let ico = producto?.icono || '';
  abrirHoja({
    titulo: producto ? producto.nombre : 'Nuevo producto',
    cuerpo: `
      <form id="fProd" novalidate>
        ${producto && negocio.usa_stock ? `<p class="ayuda" style="margin:0 0 12px">Quedan <strong>${f?.stock ?? 0}</strong> · compradas ${f?.comprado ?? 0} · vendidas ${f?.vendido ?? 0}${f?.ajustado ? ` · ajustadas ${f.ajustado > 0 ? '+' : ''}${f.ajustado}` : ''}${f?.costo ? ` · costo promedio ${soles(Math.round(f.costo))}` : ''}</p>` : ''}
        <div class="campo"><label for="pNombre">Nombre</label>
          <input id="pNombre" class="entrada" maxlength="60" autocomplete="off" value="${esc(producto?.nombre || '')}" placeholder="Ej: Chifles" required /></div>
        <div class="dos-col">
          <div class="campo"><label for="pPrecio">Precio de venta</label>
            <input id="pPrecio" class="entrada" inputmode="decimal" autocomplete="off" value="${producto ? centimosATexto(producto.precio_cent) : ''}" placeholder="S/ 0.00" /></div>
          ${negocio.usa_stock ? `<div class="campo"><label for="pMinimo">Avisar cuando queden</label>
            <input id="pMinimo" class="entrada" inputmode="numeric" autocomplete="off" value="${producto?.stock_minimo ?? 3}" /></div>` : ''}
        </div>
        <div class="campo"><span class="etiqueta" id="pIcoEt">Ícono</span>
          <div class="chips iconos-prod" role="radiogroup" aria-labelledby="pIcoEt"></div></div>
        ${producto ? `<label class="opcion"><span><span class="nombre">Ocultar del catálogo</span><span class="meta">Ya no aparece al vender. Sus ventas y compras se conservan.</span></span>
          <input type="checkbox" class="interruptor" id="pArchivar" ${producto.archivado ? 'checked' : ''} /></label>` : ''}
        <p id="pErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `
      <button type="submit" form="fProd" class="btn btn-primario btn-bloque">${producto ? 'Guardar' : 'Agregar producto'}</button>
      ${producto && negocio.usa_stock ? '<button type="button" class="btn btn-secundario btn-bloque" id="pAjustar">Ajustar stock</button>' : ''}
      ${producto ? '<button type="button" class="btn btn-secundario btn-bloque" id="pCompra">Registrar una compra de este producto</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const pintarIconos = () => {
        const auto = iconoSnack($('#pNombre').value);
        const actual = ico || auto;
        $('.iconos-prod').innerHTML = ICONOS.map(([v, n]) =>
          `<button type="button" class="chip chip-ico" role="radio" data-ico="${v}" aria-checked="${actual === v}" aria-label="${n}" title="${n}">${dibujo(v, 20)}</button>`).join('');
      };
      pintarIconos();
      if (!producto) setTimeout(() => $('#pNombre').focus(), 50);
      $('#pNombre').addEventListener('input', () => { if (!ico) pintarIconos(); });
      $('.iconos-prod').addEventListener('click', e => {
        const b = e.target.closest('[data-ico]');
        if (b) { ico = b.dataset.ico; pintarIconos(); }
      });
      $('#pAjustar')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(() => abrirAjusteStock(negocio, producto), 300); });
      $('#pCompra')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(() => abrirCompra(negocio, null, producto.id), 300); });
      $('#fProd').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = $('#pNombre').value.trim().replace(/\s+/g, ' ');
        const precio = aCentimos($('#pPrecio').value || '');
        const minimo = negocio.usa_stock ? Number.parseInt($('#pMinimo').value, 10) : 3;
        if (!nombre) { $('#pErr').textContent = 'Escribe el nombre.'; return; }
        if (precio === null || precio <= 0) { $('#pErr').textContent = 'Escribe el precio de venta (ej. 1.50).'; return; }
        if (!Number.isInteger(minimo) || minimo < 0 || minimo > 10000) { $('#pErr').textContent = 'El aviso de stock debe ser un número entero.'; return; }
        if (d.productos.some(p => p.id !== producto?.id && p.nombre.toLowerCase() === nombre.toLowerCase())) { $('#pErr').textContent = 'Ya hay un producto con ese nombre.'; return; }
        const previo = producto ? { ...producto } : null;
        const guardado = await guardarNegocio('neg_productos', {
          ...(producto ? { id: producto.id } : {}),
          negocio_id: negocio.id, nombre, precio_cent: precio, stock_minimo: minimo,
          icono: ico || iconoSnack(nombre), archivado: $('#pArchivar')?.checked ? 1 : 0,
        });
        cerrarHojaYVolver();
        const cambioPrecio = previo && previo.precio_cent !== precio;
        aviso(previo ? (cambioPrecio ? `Precio actualizado a ${soles(precio)}. Las ventas anteriores no cambian.` : 'Producto actualizado') : `${nombre} agregado`, {
          accion: 'Deshacer', ms: 8000,
          alAccion: () => previo ? guardarNegocio('neg_productos', previo) : borrarNegocio('neg_productos', guardado.id),
        });
      });
    },
  });
}

/* ---------- Compras ---------- */
const filtroCom = { texto: '', opcion: '' };

export function vistaCompras(cont, negocio) {
  const clave = 'compras:' + negocio.id;
  if (hayQueMontar(cont, clave)) {
    olvidarPase();
    cont.innerHTML = `
      <div class="col-a fija" data-vista="${esc(clave)}">
        ${cabecera('Catálogo', rutaNegocio(negocio.id, 'catalogo'), 'Compras')}
        <div id="cResumen"></div>
        <button type="button" class="btn btn-primario btn-bloque" id="cNueva">${icono.mas(18)}Registrar compra</button>
        <div id="cPase"></div>
        <div id="cPend"></div>
      </div>
      <div class="col-b">
        <div class="filtros-caja">${htmlBuscador('cBuscar', 'Buscar producto o proveedor', filtroCom.texto)}</div>
        <div id="cLista" class="dias"></div>
      </div>`;
    conectarFiltros(cont, 'cBuscar', filtroCom, () => pintarCompras(cont, negocio));
    cont.querySelector('#cNueva').addEventListener('click', () => abrirCompra(negocio, null));
    cont.querySelector('#cPend').addEventListener('click', e => {
      const b = e.target.closest('[data-gasto]');
      const t = b && estado.transacciones.find(x => x.id === b.dataset.gasto);
      if (t && b.dataset.boleta) abrirPaseBoleta(negocio, t);
      else if (t) abrirCompra(negocio, null, '', { fecha: t.fecha, costo_cent: Number(b.dataset.falta), transaccion_id: t.id });
    });
    cont.querySelector('#cLista').addEventListener('click', e => {
      const b = e.target.closest('[data-compra]');
      if (b) abrirCompra(negocio, estado.neg_compras.find(c => c.id === b.dataset.compra));
    });
  }
  pintarCompras(cont, negocio);
}

function pintarCompras(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const mes = estado.mes;
  const prod = id => d.productos.find(p => p.id === id);
  const q = normalizar(filtroCom.texto);
  const delMes = d.compras.filter(c => c.fecha.slice(0, 7) === mes);
  const compras = delMes
    .filter(c => !q || normalizar(`${prod(c.producto_id)?.nombre || ''} ${c.notas || ''}`).includes(q))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || ''));
  const total = compras.reduce((s, c) => s + c.costo_cent, 0);
  const unidades = compras.reduce((s, c) => s + c.unidades, 0);

  cont.querySelector('#cResumen').innerHTML = `
    <section class="kpi"><div class="etiqueta">${q ? 'Lo buscado' : 'Invertido'} en ${esc(nombreMes(mes).toLowerCase())}</div><div class="cifra">${soles(total)}</div>
      <div class="nota">${compras.length} compra${compras.length === 1 ? '' : 's'}${q && unidades ? ` · ${unidades} unidades` : ''}</div></section>`;
  cont.querySelector('.filtros-caja').hidden = !delMes.length;

  const pase = ultimoPase?.negocio === negocio.id ? ultimoPase : null;
  cont.querySelector('#cPase').innerHTML = pase ? `
    <section class="card pase-hecho"><span class="casilla si" aria-hidden="true">${icono.check(14)}</span>
      <span><strong>${pase.n} producto${pase.n > 1 ? 's' : ''} agregado${pase.n > 1 ? 's' : ''}</strong>
        <span class="meta">${pase.unidades} unidades · ${soles(pase.total)}${pase.nuevos ? ` · ${pase.nuevos} nuevo${pase.nuevos > 1 ? 's' : ''} en el catálogo` : ''}</span></span></section>` : '';

  // Gastos de la casa en categoría Negocio que todavía no se anotaron como compra
  const pend = gastosSinCompra(d, estado.transacciones, negocio.id);
  cont.querySelector('#cPend').innerHTML = pend.length ? `
    <section class="card gastos-pend">
      <h3>${pend.length === 1 ? '1 gasto de la casa' : `${pend.length} gastos de la casa`} sin compra anotada</h3>
      <p class="meta">Están en tus finanzas con categoría Negocio. Anota qué compraste para que sume al stock.</p>
      ${pend.map(x => ({ ...x, productos: pendientesDeBoleta(negocio, x.gasto).length })).map(x => `
        <button type="button" class="prestamo-fila" data-gasto="${esc(x.gasto.id)}" data-falta="${x.falta}" ${x.productos ? 'data-boleta="1"' : ''}>
          <span>${esc(x.gasto.descripcion)} · ${esc(tituloDia(x.gasto.fecha))}</span>
          <span class="c-primario">${x.falta < x.gasto.monto_cent ? 'falta ' : ''}${soles(x.falta)} · ${x.productos ? `Pasar ${x.productos}` : 'Anotar'}</span>
        </button>`).join('')}
    </section>` : '';

  const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
  const pres = new Map(d.prestamos.map(x => [x.id, x]));
  const comoPago = c => c.pago === 'casa' ? 'plata de la casa' : c.pago === 'prestamo' ? `prestado${pres.get(c.prestamo_id) ? ' por ' + pres.get(c.prestamo_id).prestamista : ''}`
    : c.pago === 'yape' ? 'Yape del negocio' : c.pago === 'efectivo' ? 'efectivo del negocio' : '';
  const fila = c => {
    const p = prod(c.producto_id);
    return `
      <button type="button" class="mov" data-compra="${esc(c.id)}">
        <span class="ico" aria-hidden="true">${iconoProductoNeg(p || {})}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(p?.nombre || 'Producto borrado')}, ${c.unidades} unidad${c.unidades > 1 ? 'es' : ''}</span>
          <span class="meta completa" style="display:block">${esc([mayuscula(comoPago(c)), `${soles(Math.round(c.costo_cent / c.unidades))} c/u`, c.notas, textoHora(c)].filter(Boolean).join(' · '))}</span></span>
        <span class="der"><span class="monto">${soles(c.costo_cent)}</span></span>
      </button>`;
  };
  const porDia = new Map();
  for (const c of compras) { if (!porDia.has(c.fecha)) porDia.set(c.fecha, []); porDia.get(c.fecha).push(c); }
  cont.querySelector('#cLista').innerHTML = compras.length ? [...porDia].map(([fecha, cs]) => `
      <div class="dia"><span>${esc(tituloDia(fecha))}</span><span class="dia-total">${soles(cs.reduce((s, c) => s + c.costo_cent, 0))}</span></div>
      <div class="lista">${cs.map(fila).join('')}</div>`).join('')
    : delMes.length
      ? `<div class="card vacio">${icono.buscar(40)}<h3>Nada coincide</h3><p>Prueba con otro nombre.</p></div>`
      : `<div class="card vacio">${icono.bolsa(40)}<h3>Sin compras en ${esc(nombreMes(mes).toLowerCase())}</h3><p>Anota la mercadería que compras: suma stock y sirve para calcular la ganancia.</p></div>`;
}

const PAGOS = [['efectivo', 'Efectivo del negocio'], ['yape', 'Yape del negocio'], ['casa', 'Plata de la casa'], ['prestamo', 'Prestado']];
const DIAS_GASTO = 3;   // un gasto de la casa se sugiere si es de hasta 3 días antes o después
const dias = (a, b) => Math.abs((new Date(a + 'T00:00:00Z') - new Date(b + 'T00:00:00Z')) / 864e5);

/** Registrar o corregir una compra. "Paquetes × unidades por paquete", o unidades sueltas.
    inicial: { fecha, costo_cent, transaccion_id } para anotar la compra de un gasto de la casa. */
export function abrirCompra(negocio, previa, productoId = '', inicial = {}) {
  const d = datosNegocio(estado, negocio.id);
  const productos = d.productos.filter(p => !p.archivado || p.id === previa?.producto_id)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!productos.length) {
    aviso('Primero agrega un producto al catálogo.');
    return;
  }
  const porPaquete = previa && previa.paquetes && previa.unidades % previa.paquetes === 0 && previa.unidades !== previa.paquetes
    ? previa.unidades / previa.paquetes : '';
  const cantidad = previa ? (porPaquete ? previa.paquetes : previa.unidades) : 1;
  const elegido = previa?.producto_id || productoId || productos[0].id;
  const costoInicial = previa?.costo_cent ?? inicial.costo_cent ?? 0;
  const ultimoPago = [...d.compras].filter(c => c.pago).sort((a, b) => (b.actualizado_en || '').localeCompare(a.actualizado_en || ''))[0]?.pago;
  const pagoInicial = previa ? (previa.pago || '') : inicial.transaccion_id ? 'casa' : (ultimoPago || 'efectivo');
  let txElegido = previa?.transaccion_id || inicial.transaccion_id || '';   // '' = elegir solo · 'nuevo' = crear gasto
  const prestamos = prestamosNegocio(d);
  const personas = [...new Set(d.prestamos.map(p => p.prestamista))];

  abrirHoja({
    titulo: previa ? 'Corregir compra' : 'Registrar compra',
    cuerpo: `
      <form id="fCom" novalidate>
        <div class="campo"><label for="mProd">Producto</label>
          <select id="mProd" class="entrada">${productos.map(p => `<option value="${esc(p.id)}" ${p.id === elegido ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></div>
        <div class="dos-col">
          <div class="campo"><label for="mCant">Paquetes</label>
            <input id="mCant" class="entrada" inputmode="numeric" autocomplete="off" value="${cantidad}" /></div>
          <div class="campo"><label for="mPorPaq">Unidades por paquete</label>
            <input id="mPorPaq" class="entrada" inputmode="numeric" autocomplete="off" value="${porPaquete}" placeholder="Sueltos: vacío" /></div>
        </div>
        <div class="campo"><label for="mCosto">Costo total</label>
          <div class="monto-grande"><span>S/</span><input id="mCosto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${costoInicial ? centimosATexto(costoInicial) : ''}" /></div></div>
        <p class="efecto-ajuste" id="mCalculo" aria-live="polite"></p>
        <div class="dos-col">
          <div class="campo"><label for="mFecha">Fecha</label>
            <input id="mFecha" type="date" class="entrada" value="${previa?.fecha || inicial.fecha || hoyISO()}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="mNotas">Proveedor o nota</label>
            <input id="mNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(previa?.notas || '')}" placeholder="Opcional" /></div>
        </div>
        <div class="campo"><span class="etiqueta" id="mPagoEt">¿Con qué pagaste?</span>
          <div class="chips pago-compra" id="mPago" role="radiogroup" aria-labelledby="mPagoEt">
            ${PAGOS.map(([v, n]) => `<button type="button" class="chip" role="radio" data-v="${v}" aria-checked="${v === pagoInicial}">${n}</button>`).join('')}
          </div></div>
        <div id="mDetallePago"></div>
        <p id="mErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `
      <button type="submit" form="fCom" class="btn btn-primario btn-bloque">${previa ? 'Guardar cambios' : 'Registrar compra'}</button>
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="mBorrar">Borrar esta compra</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const leer = () => {
        const cant = Number.parseInt($('#mCant').value, 10);
        const txtPaq = $('#mPorPaq').value.trim();
        const porPaq = txtPaq ? Number.parseInt(txtPaq, 10) : 0;
        const costo = aCentimos($('#mCosto').value || '');
        const unidades = porPaq ? cant * porPaq : cant;
        return { cant, porPaq, txtPaq, costo, unidades, producto: d.productos.find(p => p.id === $('#mProd').value) };
      };
      const cubierto = cubiertoPorCompras(d.compras, previa?.id);
      /** Gastos de la casa que pueden ser esta compra: de fechas cercanas y con monto sin anotar. */
      const candidatos = () => {
        const x = leer();
        const fecha = $('#mFecha').value || hoyISO();
        return estado.transacciones
          .filter(t => t.tipo === 'Gasto' && !t.medio && (!t.negocio_id || t.negocio_id === negocio.id))
          .map(t => ({ t, falta: t.monto_cent - (cubierto.get(t.id) || 0), dias: dias(t.fecha, fecha) }))
          .filter(c => c.t.id === txElegido || (c.falta > 0 && c.dias <= DIAS_GASTO))
          .sort((a, b) => (b.t.id === txElegido) - (a.t.id === txElegido) || a.dias - b.dias
            || Math.abs(a.falta - (x.costo || 0)) - Math.abs(b.falta - (x.costo || 0)))
          .filter((c, i, xs) => i < 4 || c === xs.find(y => mismoOtroDia(y, x.costo)))
          .slice(0, 5);
      };
      const mismoOtroDia = (c, costo) => costo > 0 && c.dias > 0 && c.t.categoria === 'Negocio' && c.falta === costo;
      const cuantoAntes = c => `${c.dias} día${c.dias > 1 ? 's' : ''} ${c.t.fecha < ($('#mFecha').value || hoyISO()) ? 'antes' : 'después'}`;
      const pintarPago = () => {
        const pago = valorSegmento(hoja, 'mPago');
        const caja = $('#mDetallePago');
        if (pago === 'casa') {
          const x = leer();
          const lista = candidatos();
          // Si nadie eligió, se sugiere el gasto de monto exacto: del mismo día o, si es de Negocio, de hasta 3 días antes o después
          let elegido = txElegido;
          if (!elegido) elegido = (lista.find(c => c.dias === 0 && c.falta === x.costo) || lista.find(c => mismoOtroDia(c, x.costo))
            // …o uno de Negocio del mismo día al que le falta anotar (varias compras de una boleta)
            || lista.find(c => c.dias === 0 && c.t.categoria === 'Negocio' && x.costo > 0 && c.falta > x.costo))?.t.id || 'nuevo';
          caja.innerHTML = `
            <span class="etiqueta" id="mCasaEt">¿Ya está en tus finanzas?</span>
            <div class="lista gasto-opciones" role="radiogroup" aria-labelledby="mCasaEt">
              ${lista.map(c => `
                <button type="button" class="mov" role="radio" data-tx="${esc(c.t.id)}" aria-checked="${c.t.id === elegido}">
                  <span class="marca" aria-hidden="true">${icono.check(12)}</span>
                  <span class="izq"><span class="desc" style="display:block">${esc(c.t.descripcion)} · ${esc(fechaCorta(c.t.fecha).replace(/^(Hoy|Ayer)$/, m => m.toLowerCase()))}</span>
                    <span class="meta completa" style="display:block">${esc(c.t.categoria)}${c.t.boleta_id ? ' · con boleta' : ''}${mismoOtroDia(c, x.costo) ? ` · mismo monto, ${cuantoAntes(c)}` : ''}${c.falta < c.t.monto_cent ? ` · falta anotar ${soles(c.falta)}` : ''}</span></span>
                  <span class="der"><span class="monto">${soles(c.t.monto_cent)}</span></span>
                </button>`).join('')}
              <button type="button" class="mov" role="radio" data-tx="nuevo" aria-checked="${elegido === 'nuevo'}">
                <span class="marca" aria-hidden="true">${icono.check(12)}</span>
                <span class="izq"><span class="desc" style="display:block">No está: anotarlo como gasto de la casa</span>
                  <span class="meta" style="display:block">Categoría Negocio${x.costo ? ' · ' + soles(x.costo) : ''}</span></span>
              </button>
            </div>
            <p class="ayuda" style="margin:6px 4px 0">Se cuenta como aporte de la casa al negocio; no baja la caja.</p>`;
          caja.dataset.tx = elegido;
        } else if (pago === 'prestamo') {
          const actual = caja.querySelector('#mPres')?.value || previa?.prestamo_id || prestamos.find(p => p.debe > 0)?.prestamo.id || 'nuevo';
          const opciones = prestamos.filter(p => p.debe > 0 || p.prestamo.id === previa?.prestamo_id);
          caja.innerHTML = `
            <div class="campo"><label for="mPres">Préstamo</label>
              <select id="mPres" class="entrada">
                ${opciones.map(p => `<option value="${esc(p.prestamo.id)}" ${p.prestamo.id === actual ? 'selected' : ''}>${esc(p.prestamo.prestamista)} · ${esc(p.prestamo.notas || tituloDia(p.prestamo.fecha))}</option>`).join('')}
                <option value="nuevo" ${actual === 'nuevo' ? 'selected' : ''}>Nuevo préstamo…</option>
              </select></div>
            <div class="dos-col" id="mPresNuevo" ${actual === 'nuevo' ? '' : 'hidden'}>
              <div class="campo"><label for="mQuien">¿Quién prestó?</label>
                <input id="mQuien" class="entrada" maxlength="60" autocomplete="off" list="mPersonas" placeholder="Ej: mi hermana" />
                <datalist id="mPersonas">${personas.map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist></div>
              <div class="campo"><label for="mPresMonto">Total prestado</label>
                <input id="mPresMonto" class="entrada" inputmode="decimal" autocomplete="off" placeholder="${leer().costo ? centimosATexto(leer().costo) : '0.00'}" /></div>
            </div>
            <p class="ayuda" style="margin:6px 4px 0">No baja la caja: se debe hasta que lo pagues desde Caja.</p>`;
          caja.querySelector('#mPres').addEventListener('change', e => { caja.querySelector('#mPresNuevo').hidden = e.target.value !== 'nuevo'; });
        } else {
          caja.innerHTML = pago ? '<p class="ayuda" style="margin:0 4px">Sale de la caja del negocio.</p>'
            : '<p class="ayuda" style="margin:0 4px">Compra anotada antes de la caja: no se sabe con qué se pagó.</p>';
        }
      };
      conectarSegmento(hoja, 'mPago', pintarPago);
      $('#mDetallePago').addEventListener('click', e => {
        const b = e.target.closest('[data-tx]');
        if (!b) return;
        txElegido = b.dataset.tx;
        $('#mDetallePago').querySelectorAll('[data-tx]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
        $('#mDetallePago').dataset.tx = txElegido;
      });
      pintarPago();
      $('#mFecha').addEventListener('change', () => { if (valorSegmento(hoja, 'mPago') === 'casa') pintarPago(); });
      $('#mCosto').addEventListener('change', () => { if (valorSegmento(hoja, 'mPago') === 'casa') pintarPago(); });

      const pintar = () => {
        const x = leer();
        if (!(x.unidades > 0) || !x.costo) { $('#mCalculo').textContent = ''; return; }
        const cu = x.costo / x.unidades;
        const gana = x.producto ? x.producto.precio_cent - cu : 0;
        $('#mCalculo').textContent = `${x.unidades} unidades · ${soles(Math.round(cu))} c/u`
          + (x.producto ? ` · vendiendo a ${soles(x.producto.precio_cent)} ganas ${soles(Math.round(gana))} c/u` : '');
      };
      pintar();
      hoja.addEventListener('input', pintar);
      hoja.addEventListener('change', pintar);
      if (!previa) setTimeout(() => $('#mCosto').focus(), 50);

      $('#fCom').addEventListener('submit', async e => {
        e.preventDefault();
        const x = leer();
        const err = $('#mErr');
        if (!Number.isInteger(x.cant) || x.cant < 1) { err.textContent = 'Escribe cuántos paquetes (o unidades) compraste.'; return; }
        if (x.txtPaq && (!Number.isInteger(x.porPaq) || x.porPaq < 1)) { err.textContent = 'Las unidades por paquete deben ser un número entero.'; return; }
        if (x.unidades > 100000) { err.textContent = 'Revisa la cantidad.'; return; }
        if (x.costo === null || x.costo <= 0) { err.textContent = 'Escribe cuánto pagaste en total.'; return; }
        const fecha = $('#mFecha').value;
        if (!fecha || fecha > hoyISO()) { err.textContent = 'Revisa la fecha.'; return; }
        const pago = valorSegmento(hoja, 'mPago');
        if (!pago && !(previa && !previa.pago)) { err.textContent = 'Elige con qué pagaste.'; return; }
        const notas = $('#mNotas').value.trim().replace(/\s+/g, ' ');

        // Lo que se guarda junto con la compra, y cómo deshacerlo
        const cambios = [], deshacer = [];
        const compra = {
          id: previa?.id || nuevoId(), negocio_id: negocio.id, fecha, producto_id: x.producto.id,
          paquetes: x.porPaq ? x.cant : 0, unidades: x.unidades, costo_cent: x.costo, notas,
          pago, transaccion_id: '', prestamo_id: '',
        };
        if (pago === 'casa') {
          const tx = $('#mDetallePago').dataset.tx || 'nuevo';
          if (tx === 'nuevo') {
            compra.transaccion_id = nuevoId();
            cambios.push({ tabla: 'transacciones', datos: {
              id: compra.transaccion_id, fecha, tipo: 'Gasto', categoria: 'Negocio', monto_cent: x.costo,
              descripcion: (notas || `Compra para ${negocio.nombre}`).slice(0, 120), notas: `${x.unidades} ${x.producto.nombre}`.slice(0, 500),
              evento: '', boleta_id: '', producto_id: '', cantidad: 0, negocio_id: negocio.id, medio: '',
            } });
            deshacer.push({ tabla: 'transacciones', datos: { id: compra.transaccion_id }, borrar: true });
          } else {
            const t = estado.transacciones.find(y => y.id === tx);
            if (!t) { err.textContent = 'Ese gasto ya no existe. Elige otro.'; return; }
            compra.transaccion_id = t.id;
            // El gasto queda marcado del negocio (y en categoría Negocio, salvo que venga de una boleta)
            const cambia = { negocio_id: negocio.id, categoria: t.boleta_id ? t.categoria : 'Negocio' };
            // Si el gasto se creó solo para esta compra, sigue sus cambios de monto y fecha
            const soloEsta = previa?.transaccion_id === t.id && !cubierto.get(t.id) && t.monto_cent === previa.costo_cent && !t.boleta_id;
            if (soloEsta) Object.assign(cambia, { monto_cent: x.costo, fecha });
            if (Object.entries(cambia).some(([k, v]) => t[k] !== v)) {
              cambios.push({ tabla: 'transacciones', datos: { ...t, ...cambia } });
              deshacer.push({ tabla: 'transacciones', datos: { ...t } });
            }
          }
        } else if (pago === 'prestamo') {
          let pres = $('#mPres').value;
          if (pres === 'nuevo') {
            const quien = ($('#mQuien').value || '').trim().replace(/\s+/g, ' ');
            const total = $('#mPresMonto').value.trim() ? aCentimos($('#mPresMonto').value) : x.costo;
            if (!quien) { err.textContent = 'Escribe quién prestó.'; return; }
            if (!total || total <= 0) { err.textContent = 'Revisa el total prestado.'; return; }
            pres = nuevoId();
            cambios.push({ tabla: 'neg_prestamos', datos: { id: pres, negocio_id: negocio.id, fecha, prestamista: quien, monto_cent: total, medio: '', notas: '' } });
            deshacer.push({ tabla: 'neg_prestamos', datos: { id: pres }, borrar: true });
          }
          compra.prestamo_id = pres;
        }
        cambios.push({ tabla: 'neg_compras', datos: compra });
        deshacer.unshift(previa ? { tabla: 'neg_compras', datos: { pago: '', transaccion_id: '', prestamo_id: '', ...previa } } : { tabla: 'neg_compras', datos: { id: compra.id }, borrar: true });
        await guardarJuntos(cambios);
        cerrarHojaYVolver();
        aviso(`${previa ? 'Compra corregida' : 'Compra registrada'}: ${x.unidades} ${x.producto.nombre}`, {
          accion: 'Deshacer', ms: 8000, alAccion: () => guardarJuntos(deshacer),
        });
      });
      $('#mBorrar')?.addEventListener('click', async () => {
        await borrarNegocio('neg_compras', previa.id);
        cerrarHojaYVolver();
        aviso(previa.pago === 'casa' ? 'Compra borrada. El gasto sigue en tus finanzas.' : 'Compra borrada', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('neg_compras', previa) });
      });
    },
  });
}

/* ---------- Ajustar stock (pérdida, consumo o conteo) ---------- */
const TIPOS_STOCK = [['perdida', 'Se perdió'], ['consumo', 'Lo consumimos'], ['conteo', 'Conté']];
const MOTIVOS = ['Vencido', 'Roto o dañado', 'No aparece', 'Otro'];

export function abrirAjusteStock(negocio, producto) {
  const d = datosNegocio(estado, negocio.id);
  const f = stockPorProducto(d).get(producto.id) || { stock: 0, costo: 0 };
  let tipo = 'perdida', motivo = 'Vencido';
  abrirHoja({
    titulo: producto.nombre,
    cuerpo: `
      <form id="fStock" novalidate>
        <p class="ayuda" style="margin:0 0 12px">La app dice que quedan <strong>${f.stock}</strong>.</p>
        <div class="segmento" id="sTipo" role="radiogroup" aria-label="Qué pasó">
          ${TIPOS_STOCK.map(([v, n]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === tipo}">${n}</button>`).join('')}</div>
        <div class="campo" style="margin-top:12px"><label for="sCant" id="sCantEt">¿Cuántas?</label>
          <div class="monto-grande"><input id="sCant" inputmode="numeric" autocomplete="off" placeholder="0" /></div></div>
        <div class="campo" id="sMotivoCaja"><span class="etiqueta" id="sMotEt">Motivo</span>
          <div class="chips" id="sMotivo" role="radiogroup" aria-labelledby="sMotEt">
            ${MOTIVOS.map(m => `<button type="button" class="chip" role="radio" data-v="${m}" aria-checked="${m === motivo}">${m}</button>`).join('')}</div></div>
        <p class="efecto-ajuste" id="sEfecto" aria-live="polite"></p>
        <div class="dos-col">
          <div class="campo"><label for="sFecha">Fecha</label>
            <input id="sFecha" type="date" class="entrada" value="${hoyISO()}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="sNotas">Nota</label>
            <input id="sNotas" class="entrada" maxlength="200" autocomplete="off" placeholder="Opcional" /></div>
        </div>
        <p id="sErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: '<button type="submit" form="fStock" class="btn btn-primario btn-bloque" id="sGuardar">Guardar ajuste</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const cant = () => { const t = $('#sCant').value.trim(); return t === '' ? null : Number(t); };
      /** Cuánto cambia el stock (negativo = baja). null si el número no sirve. */
      const delta = () => {
        const n = cant();
        if (n === null || !Number.isInteger(n) || n < 0 || n > 100000) return null;
        return tipo === 'conteo' ? n - f.stock : -n;
      };
      const pintar = () => {
        $('#sMotivoCaja').hidden = tipo !== 'perdida';
        $('#sCantEt').textContent = tipo === 'conteo' ? '¿Cuántos hay de verdad?' : '¿Cuántas?';
        $('#sGuardar').textContent = tipo === 'conteo' ? 'Guardar conteo' : 'Guardar ajuste';
        const dl = delta(), ef = $('#sEfecto');
        ef.className = 'efecto-ajuste';
        if (dl === null || (tipo !== 'conteo' && dl === 0)) { ef.textContent = ''; return; }
        const valor = soles(Math.round(-dl * f.costo));
        if (tipo !== 'conteo') { ef.textContent = `Quedarán ${f.stock + dl}. Pérdida al costo: ${valor}.`; return; }
        if (dl === 0) { ef.textContent = 'Cuadra con la app: no hay nada que ajustar.'; ef.classList.add('c-ingreso'); return; }
        ef.textContent = dl > 0
          ? `La app decía ${f.stock} y contaste ${f.stock + dl}: sobran ${dl}. Probablemente una compra que no se anotó. Se suman ${dl} al stock.`
          : `La app decía ${f.stock} y contaste ${f.stock + dl}: faltan ${-dl}. Se anotan como pérdida (${valor} al costo).`;
        ef.classList.add(dl > 0 ? 'c-ingreso' : 'c-ahorro');
      };
      conectarSegmento(hoja, 'sTipo', v => { tipo = v; pintar(); });
      conectarSegmento(hoja, 'sMotivo', v => { motivo = v; });
      hoja.addEventListener('input', pintar);
      pintar();
      setTimeout(() => $('#sCant').focus(), 50);
      $('#fStock').addEventListener('submit', async e => {
        e.preventDefault();
        const dl = delta(), fecha = $('#sFecha').value, err = $('#sErr');
        if (dl === null) { err.textContent = 'Escribe un número entero.'; return; }
        if (dl === 0) { err.textContent = tipo === 'conteo' ? 'Cuadra con la app: no hay nada que ajustar.' : 'Escribe cuántas.'; return; }
        if (!fecha || fecha > hoyISO()) { err.textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarNegocio('neg_inventario', {
          negocio_id: negocio.id, producto_id: producto.id, fecha, tipo, cantidad: dl,
          costo_cent: dl < 0 ? Math.round(-dl * f.costo) : 0,
          motivo: tipo === 'perdida' ? motivo : '', notas: $('#sNotas').value.trim().replace(/\s+/g, ' '),
        });
        cerrarHojaYVolver();
        aviso(`${producto.nombre}: quedan ${f.stock + dl}`, {
          accion: 'Deshacer', ms: 8000, alAccion: () => borrarNegocio('neg_inventario', fila.id),
        });
      });
    },
  });
}

/* ---------- Gasto de la casa en categoría Negocio → compra del negocio ---------- */
/** Los productos de la boleta que son del negocio: pasan de una vez, o se corrigen antes. */
function ofrecerPase(negocio, tx) {
  const filas = pendientesDeBoleta(negocio, tx), listo = paseListo(filas), n = filas.length;
  const corregir = () => {
    cerrarHojaYVolver();
    setTimeout(() => { location.hash = rutaNegocio(negocio.id, 'compras'); setTimeout(() => abrirPaseBoleta(negocio, tx), 350); }, 300);
  };
  abrirHoja({
    titulo: `¿Pasar a ${nombreCortoNegocio(negocio)}?`,
    cuerpo: `
      <div class="lista">${filas.map(f => { const [a, b] = textoPase(f); return `
        <button type="button" class="mov" data-corregir><span class="logo-l arena" aria-hidden="true">${icono.bolsa(19)}</span>
          <span class="izq"><span class="desc" style="display:block">${esc(f.nombre)}</span><span class="meta completa" style="display:block">${esc(a)}</span>${b ? `<span class="meta completa" style="display:block">${esc(b)}</span>` : ''}</span>
          <span class="der"><span class="monto">${soles(f.costo)}</span></span></button>`; }).join('')}</div>
      <p class="ayuda" style="text-align:left">La compra queda unida a ese gasto: suma al stock y no se cuenta dos veces. Toca un producto para corregirlo.</p>`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="gPasar">${listo ? `Pasar ${n} producto${n > 1 ? 's' : ''}` : 'Completar lo que falta'}</button>
      <button type="button" class="btn btn-secundario btn-bloque" id="gAhoraNo">Ahora no</button>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-corregir]').forEach(b => b.addEventListener('click', corregir));
      hoja.querySelector('#gPasar').addEventListener('click', e => {
        if (!listo) { corregir(); return; }
        e.currentTarget.disabled = true;
        pasarAlNegocio(negocio, tx, filas);
      });
      hoja.querySelector('#gAhoraNo').addEventListener('click', () => cerrarHojaYVolver());
    },
  });
}
/** Después de guardar un gasto "Negocio" en tus finanzas: ¿es mercadería? */
export function ofrecerCompraDeGasto(tx) {
  // Si ya se anotó su compra a mano, la boleta no la repite
  if ((cubiertoPorCompras(estado.neg_compras).get(tx.id) || 0) >= tx.monto_cent) return false;
  const deBoleta = n => pendientesDeBoleta(n, tx).length;
  const negocios = estado.negocios.filter(n => !n.archivado && n.usa_stock
    && (deBoleta(n) || estado.neg_productos.some(p => p.negocio_id === n.id)));
  if (!negocios.length) return false;
  const nBoleta = deBoleta(negocios[0]);
  if (nBoleta && negocios.length === 1) { ofrecerPase(negocios[0], tx); return true; }
  const anotar = negocio => {
    cerrarHojaYVolver();
    setTimeout(() => {
      location.hash = rutaNegocio(negocio.id, 'compras');
      setTimeout(() => nBoleta ? abrirPaseBoleta(negocio, tx)
        : abrirCompra(negocio, null, '', { fecha: tx.fecha, costo_cent: tx.monto_cent, transaccion_id: tx.id }), 350);
    }, 300);
  };
  abrirHoja({
    titulo: 'Gasto guardado',
    cuerpo: `${nBoleta ? `<section class="card pase-gasto"><span><strong>${esc(tx.descripcion)}</strong><strong>${soles(tx.monto_cent)}</strong></span>
        <span class="meta">${esc(tituloDia(tx.fecha))} · ${nBoleta} producto${nBoleta > 1 ? 's' : ''} · con boleta</span></section>` : ''}
      <p style="margin:0;line-height:1.5">¿Es mercadería para ${negocios.length === 1 ? `<strong>${esc(negocios[0].nombre)}</strong>` : 'un negocio'}?
      ${nBoleta ? (nBoleta > 1 ? `Los ${nBoleta} productos ya están leídos: revísalos y entran juntos al stock.` : 'El producto ya está leído: revísalo y entra al stock.')
        : 'Anota qué compraste y se suma al stock. Queda conectado a este gasto: no lo anotas dos veces.'}</p>
      <p class="ayuda" style="margin:10px 0 0">Si ahora no, aparece en Compras del negocio hasta que lo anotes.</p>`,
    pie: `${negocios.map(n => `<button type="button" class="btn btn-primario btn-bloque" data-neg="${esc(n.id)}">${negocios.length === 1 ? (nBoleta > 1 ? `Pasar los ${nBoleta} productos` : nBoleta ? 'Pasar el producto' : 'Anotar la compra') : 'Compra para ' + esc(n.nombre)}</button>`).join('')}
      <button type="button" class="btn btn-secundario btn-bloque" id="gAhoraNo">Ahora no</button>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-neg]').forEach(b => b.addEventListener('click', () => anotar(negocios.find(n => n.id === b.dataset.neg))));
      hoja.querySelector('#gAhoraNo').addEventListener('click', () => cerrarHojaYVolver());
    },
  });
}
