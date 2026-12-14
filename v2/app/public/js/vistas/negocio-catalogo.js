/* Catálogo (lo que vende el negocio, con stock) y compras de mercadería.
   El stock = lo comprado − lo vendido; el costo es el promedio de lo comprado. */

import { datosNegocio, stockPorProducto, valorStock, iconoSnack } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, nombreMes, normalizar, aCentimos, centimosATexto } from '../formato.js';
import { estado, guardarNegocio, borrarNegocio } from '../estado.js';
import { icono, dibujo } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { rutaNegocio, cabecera, hayQueMontar, htmlBuscador, htmlFiltros, conectarFiltros } from './negocio-comun.js';
import { iconoProductoNeg } from './venta.js';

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

  cont.querySelector('#pKpis').innerHTML = negocio.usa_stock ? `
    <div class="kpis">
      <section class="kpi"><div class="etiqueta">Stock a precio de costo</div><div class="cifra">${soles(vs.costo)}</div></section>
      <section class="kpi"><div class="etiqueta">Si vendes todo, ganas</div><div class="cifra c-ingreso">+ ${soles(vs.ganancia)}</div></section>
    </div>` : '';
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
        ${producto && negocio.usa_stock ? `<p class="ayuda" style="margin:0 0 12px">Quedan <strong>${f?.stock ?? 0}</strong> · compradas ${f?.comprado ?? 0} · vendidas ${f?.vendido ?? 0}${f?.costo ? ` · costo promedio ${soles(Math.round(f.costo))}` : ''}</p>` : ''}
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
    cont.innerHTML = `
      <div class="col-a fija" data-vista="${esc(clave)}">
        ${cabecera('Catálogo', rutaNegocio(negocio.id, 'catalogo'), 'Compras')}
        <div id="cResumen"></div>
        <button type="button" class="btn btn-primario btn-bloque" id="cNueva">${icono.mas(18)}Registrar compra</button>
      </div>
      <div class="col-b">
        <div class="filtros-caja">${htmlBuscador('cBuscar', 'Buscar producto o proveedor', filtroCom.texto)}</div>
        <div id="cLista" class="dias"></div>
      </div>`;
    conectarFiltros(cont, 'cBuscar', filtroCom, () => pintarCompras(cont, negocio));
    cont.querySelector('#cNueva').addEventListener('click', () => abrirCompra(negocio, null));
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

  const fila = c => {
    const p = prod(c.producto_id);
    return `
      <button type="button" class="mov" data-compra="${esc(c.id)}">
        <span class="ico" aria-hidden="true">${iconoProductoNeg(p || {})}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(p?.nombre || 'Producto borrado')}</span>
          <span class="meta" style="display:block">${c.unidades} unidad${c.unidades > 1 ? 'es' : ''} · ${soles(Math.round(c.costo_cent / c.unidades))} c/u${c.notas ? ' · ' + esc(c.notas) : ''}</span></span>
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

/** Registrar o corregir una compra. "Paquetes × unidades por paquete", o unidades sueltas. */
export function abrirCompra(negocio, previa, productoId = '') {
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
          <div class="monto-grande"><span>S/</span><input id="mCosto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${previa ? centimosATexto(previa.costo_cent) : ''}" /></div></div>
        <div class="dos-col">
          <div class="campo"><label for="mFecha">Fecha</label>
            <input id="mFecha" type="date" class="entrada" value="${previa?.fecha || hoyISO()}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="mNotas">Proveedor o nota</label>
            <input id="mNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(previa?.notas || '')}" placeholder="Opcional" /></div>
        </div>
        <p class="efecto-ajuste" id="mCalculo" aria-live="polite"></p>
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
        const fila = await guardarNegocio('neg_compras', {
          ...(previa ? { id: previa.id } : {}),
          negocio_id: negocio.id, fecha, producto_id: x.producto.id,
          paquetes: x.porPaq ? x.cant : 0, unidades: x.unidades, costo_cent: x.costo,
          notas: $('#mNotas').value.trim().replace(/\s+/g, ' '),
        });
        cerrarHojaYVolver();
        aviso(`${previa ? 'Compra corregida' : 'Compra registrada'}: ${x.unidades} ${x.producto.nombre}`, {
          accion: 'Deshacer', ms: 8000,
          alAccion: () => previa ? guardarNegocio('neg_compras', previa) : borrarNegocio('neg_compras', fila.id),
        });
      });
      $('#mBorrar')?.addEventListener('click', async () => {
        await borrarNegocio('neg_compras', previa.id);
        cerrarHojaYVolver();
        aviso('Compra borrada', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('neg_compras', previa) });
      });
    },
  });
}
