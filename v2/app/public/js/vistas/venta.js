/* Venta rápida de un negocio: cliente → productos → cómo pagó.
   También sirve para corregir o anular una venta ya registrada.

   El vuelto que queda pendiente ("le debo el vuelto") se guarda como un
   ajuste "le_debo" con id `<venta>-vuelto`, así se edita y se borra
   junto con la venta. */

import { datosNegocio, stockPorProducto, saldosClientes, cobroDeVenta, clientesRecientes, productosPorVenta, iconoSnack, pagadoDeFiada } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, aCentimos, normalizar } from '../formato.js';
import { estado, guardarNegocio, guardarJuntos, borrarNegocio } from '../estado.js';
import { icono, dibujo } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { abrirCuadre } from './negocio-cuadre.js';
import { clientesParecidos, htmlParecidos, textoAgregarCliente, metaCliente, rapidos, htmlConCuanto, htmlVueltoDado, SIN_VUELTO } from './negocio-comun.js';
import { abrirCobrar } from './negocio-cobrar.js';

const PAGOS = { yape: 'Yape/Plin', efectivo: 'Efectivo', fiado: 'Fiado', saldo: 'Su saldo' };
const idVuelto = ventaId => `${ventaId}-vuelto`;

export const iconoProductoNeg = (p, t = 20) => dibujo(p?.icono || iconoSnack(p?.nombre), t);

/** Abre la venta rápida. Con `previa` corrige esa venta. */
export function abrirVenta(negocioId, previa = null, opciones = {}) {
  const negocio = estado.negocios.find(n => n.id === negocioId);
  if (!negocio) return;
  const ajustePrevio = previa ? estado.neg_ajustes.find(a => a.id === idVuelto(previa.id)) : null;

  let yaDio = { dado: 0, falta: 0, abonos: [] }, quitar = [];   // quitar: abonos que se borran al guardar
  // Estado del formulario
  const f = {
    fecha: previa?.fecha || hoyISO(),
    cliente: previa?.cliente_id || opciones.cliente || '',
    cant: new Map((previa?.items || []).map(it => [it.producto_id, it.cantidad])),
    pago: 'yape', con: 0, otro: false, debo: false, resto: 'yape', vueltoMedio: previa?.vuelto_medio || 'efectivo',
    buscar: '', buscarCli: '', nuevoCliente: false, nuevoProducto: false, cambiarFecha: false,
  };
  if (previa) {
    if (previa.saldo_cent > 0) { f.pago = 'saldo'; f.resto = previa.fiado_cent ? 'fiado' : (previa.medio || 'yape'); }
    else if (previa.fiado_cent > 0) f.pago = 'fiado';
    else f.pago = previa.medio || 'yape';
    if (ajustePrevio) {
      f.con = previa.pagado_cent + ajustePrevio.monto_cent; f.debo = true;
    } else f.con = previa.con_cent || 0;
    f.otro = !!f.con && !rapidos(previa.total_cent).includes(f.con);
    // Fiada y con una parte ya pagada: marcarla pagada contaría esa parte dos veces
    if (previa.fiado_cent) yaDio = pagadoDeFiada(datosNegocio(estado, negocioId), previa);
  }

  if (opciones.borrador) Object.assign(f, opciones.borrador);

  // Datos del negocio (se recalculan al agregar clientes o productos)
  let d, stock, saldos;
  const recargar = () => {
    d = datosNegocio(estado, negocioId);
    // Al corregir, lo que tenía la venta original vuelve a contar como disponible
    const sinPrevia = previa ? { ...d, ventas: d.ventas.filter(v => v.id !== previa.id), ajustes: d.ajustes.filter(a => a.id !== ajustePrevio?.id) } : d;
    stock = stockPorProducto(sinPrevia);
    saldos = saldosClientes(sinPrevia);
  };
  recargar();
  // Venta nueva para un cliente con saldo a favor: se ofrece usarlo
  if (!previa && !opciones.borrador && f.cliente && -(saldos.get(f.cliente)?.saldo || 0) > 0) f.pago = 'saldo';

  const precioDe = pid => {
    const it = previa?.items.find(x => x.producto_id === pid);
    return it ? it.precio_cent : (d.productos.find(p => p.id === pid)?.precio_cent || 0);
  };
  const total = () => [...f.cant].reduce((s, [pid, c]) => s + c * precioDe(pid), 0);
  const favor = () => f.cliente ? Math.max(0, -(saldos.get(f.cliente)?.saldo || 0)) : 0;
  const cobro = () => cobroDeVenta(total(), { pago: f.pago, con: f.con, deboVuelto: f.debo && !!f.cliente, favor: favor(), resto: f.resto });

  let hoja;
  const $ = sel => hoja.querySelector(sel);

  /* ---------- Secciones ---------- */
  function htmlFecha() {
    return f.cambiarFecha
      ? `<input type="date" id="vFecha" class="entrada" value="${f.fecha}" max="${hoyISO()}" aria-label="Fecha de la venta" />`
      : `<button type="button" class="btn-texto" id="vFechaBtn">${icono.calendario(16)}${esc(tituloDia(f.fecha))}</button>`;
  }

  function htmlClientes() {
    const todos = clientesRecientes(d);
    // Con búsqueda: solo los que coinciden (y el elegido), en varias filas para verlos todos
    const q = normalizar(f.buscarCli);
    const lista = q ? todos.filter(c => c.id === f.cliente || normalizar(c.nombre).includes(q)) : todos;
    const chip = (id, nombre) => `<button type="button" class="chip" role="radio" data-cli="${esc(id)}" aria-checked="${f.cliente === id}">${esc(nombre)}</button>`;
    const fav = favor();
    const debe = f.cliente ? Math.max(0, saldos.get(f.cliente)?.saldo || 0) : 0;
    const nadie = q && !todos.some(c => normalizar(c.nombre).includes(q));
    return `
      <div class="chips${q ? '' : ' desliza'}" role="radiogroup" aria-label="Cliente">
        ${q ? '' : chip('', 'Sin nombre')}${lista.map(c => chip(c.id, c.nombre)).join('')}
        <button type="button" class="chip chip-nuevo" id="vCliNuevo" aria-expanded="${f.nuevoCliente}">${icono.mas(16)}${nadie ? `Agregar “${esc(f.buscarCli.trim())}”` : 'Nuevo'}</button>
      </div>
      ${f.nuevoCliente ? `
        <div class="cli-nuevo">
          <input id="vCliNombre" class="entrada" maxlength="60" autocomplete="off" placeholder="Nombre del cliente" aria-label="Nombre del cliente nuevo" />
          <div id="vCliSug" aria-live="polite"></div>
          <button type="button" class="btn btn-secundario btn-bloque" id="vCliAgregar">Agregar</button>
        </div>` : ''}
      ${fav ? `<p class="nota-venta c-ingreso">Tiene ${soles(fav)} a favor</p>` : ''}
      ${debe ? `<p class="nota-venta c-ahorro">Ya te debe ${soles(debe)}</p>` : ''}`;
  }

  function htmlProductos() {
    const todos = productosPorVenta(d);
    const q = f.buscar.trim().toLowerCase();
    const lista = q ? todos.filter(p => p.nombre.toLowerCase().includes(q)) : todos;
    const tarjetas = lista.map(p => {
      const c = f.cant.get(p.id) || 0;
      const queda = stock.get(p.id)?.stock ?? 0;
      return `
        <div class="vprod${c ? ' elegido' : ''}">
          <button type="button" class="vprod-info" data-sumar="${esc(p.id)}" aria-label="Agregar ${esc(p.nombre)}">
            <span class="ico" aria-hidden="true">${iconoProductoNeg(p)}</span>
            <span class="vprod-txt"><span class="vprod-nombre">${esc(p.nombre)}</span>
              <span class="vprod-meta">${soles(precioDe(p.id))}${negocio.usa_stock ? ` · <span class="${queda <= (p.stock_minimo ?? 3) ? 'c-gasto' : ''}${queda <= 0 ? ' cero' : ''}">quedan ${queda}</span>` : ''}</span></span>
          </button>
          <div class="contador">
            <button type="button" data-restar="${esc(p.id)}" aria-label="Quitar un ${esc(p.nombre)}" ${c ? '' : 'disabled'}>−</button>
            <span aria-live="polite">${c}</span>
            <button type="button" class="mas" data-sumar="${esc(p.id)}" aria-label="Agregar un ${esc(p.nombre)}">+</button>
          </div>
        </div>`;
    }).join('');
    return `
      ${todos.length > 8 ? `<input type="search" id="vBuscar" class="entrada" placeholder="Buscar producto" value="${esc(f.buscar)}" aria-label="Buscar producto" />` : ''}
      <div class="vprods">
        ${tarjetas}
        <button type="button" class="vprod vprod-nuevo" id="vProdNuevo" aria-expanded="${f.nuevoProducto}">${icono.mas(20)}<span>Producto nuevo</span></button>
      </div>
      ${!todos.length ? '<p class="ayuda">Todavía no hay productos. Agrega el primero con su precio de venta.</p>' : ''}
      ${htmlSinStock()}
      ${f.nuevoProducto ? `
        <div class="fila-agregar">
          <input id="vProdNombre" class="entrada" maxlength="60" autocomplete="off" placeholder="Nombre" aria-label="Nombre del producto" />
          <input id="vProdPrecio" class="entrada precio" inputmode="decimal" autocomplete="off" placeholder="S/ 0.00" aria-label="Precio de venta" />
          <button type="button" class="btn btn-secundario" id="vProdAgregar">Agregar</button>
        </div>` : ''}`;
  }

  /** Productos de esta venta que la app cree que no alcanzan. Es un aviso: nunca impide vender. */
  const sinStock = () => negocio.usa_stock ? d.productos.filter(p => (f.cant.get(p.id) || 0) > (stock.get(p.id)?.stock ?? 0)) : [];
  function htmlSinStock() {
    const xs = sinStock();
    if (!xs.length) return '';
    const queda = stock.get(xs[0].id)?.stock ?? 0, solo = f.cant.size === 1;
    const que = xs.length > 1 ? `no alcanzan ${xs.map(p => p.nombre).join(' y ')}`
      : `${queda > 0 ? `solo queda${queda > 1 ? 'n' : ''} ${queda}` : 'ya no quedan'}${solo ? '' : `${queda > 0 ? ' de' : ''} ${xs[0].nombre}`}`;
    return `<div class="aviso warn" role="status"><strong>Según la app ${esc(que)}, pero puedes venderlo.</strong> Si lo tienes en la mano, alguna venta se anotó de más o una compra de menos.</div>`;
  }

  /** El vuelto (y si se le debe), según con cuánto pagó en efectivo. */
  function htmlVuelto(r = cobro()) {
    const tot = total();
    if (f.otro && f.con && f.con < tot) return `<p class="nota-venta c-gasto">Es menos que el total: faltan ${soles(tot - f.con)}. Si quedó debiendo, usa Fiado.</p>`;
    if (!r.vuelto) return '';
    return htmlVueltoDado(r.vuelto, { debo: !!r.vueltoDebido, vueltoMedio: f.vueltoMedio }, { puedeDeber: !!f.cliente,
      nota: r.vueltoDebido ? `<p class="nota-venta c-ingreso">Quedan ${soles(r.vueltoDebido)} a favor de ${esc(nombreCliente(f.cliente))}.</p>`
        : !f.cliente ? '<p class="nota-venta">Para deberle el vuelto, elige el cliente.</p>' : '' });
  }

  /** La venta era fiada, ya dio una parte y ahora se marca pagada: se contaría dos veces. */
  const seRepite = () => yaDio.dado > 0 && !quitar.length && f.cliente === previa.cliente_id && (f.pago === 'yape' || f.pago === 'efectivo');
  const htmlSeRepite = () => `
    <div class="aviso warn" role="alert"><strong>${esc(nombreCliente(f.cliente))} ya te dio ${soles(yaDio.dado)} de esta venta.</strong> Si la marcas pagada completa, ${yaDio.dado === 100 ? 'ese sol' : 'esa plata'} se cuenta dos veces.</div>
    ${yaDio.falta ? `<button type="button" class="btn btn-primario btn-bloque" id="vCobrarResto">Cobrar lo que falta: ${soles(yaDio.falta)}</button>` : ''}
    ${yaDio.abonos.length ? `<button type="button" class="btn btn-borde btn-bloque" id="vQuitar">Pagó todo junto: quitar ${yaDio.abonos.length > 1 ? 'los abonos' : 'el abono'}</button>` : ''}
    <button type="button" class="btn btn-borde btn-bloque" id="vDejar">Dejar la venta como estaba</button>`;

  function htmlPago() {
    const tot = total();
    const fav = favor();
    const opciones = ['yape', 'efectivo'];
    if (negocio.permite_fiado) opciones.push('fiado');
    if (fav > 0) opciones.push('saldo');
    if (!opciones.includes(f.pago)) f.pago = 'yape';
    const r = cobro();
    let extra = '';
    if (seRepite()) extra = htmlSeRepite();
    else if (f.pago === 'fiado') {
      extra = f.cliente && fav && tot ? htmlDescuento(r, fav)
        : f.cliente
        ? `<p class="nota-venta c-ahorro">Se suma a lo que debe ${esc(nombreCliente(f.cliente))}.</p>`
        : '<p class="nota-venta c-gasto">Elige el cliente para anotar el fiado.</p>';
    } else if (f.pago === 'efectivo' && tot > 0) {
      extra = `
        ${htmlConCuanto(tot, f.otro || f.con > tot ? f : { ...f, con: 0 }, 'vConOtro')}
        <div id="vVuelto">${htmlVuelto(r)}</div>`;
    } else if (f.pago === 'saldo') {
      const falta = tot - r.saldo_cent;
      const restos = ['yape', 'efectivo'].concat(negocio.permite_fiado ? ['fiado'] : []);
      extra = `
        <div class="caja-saldo">
          <strong>${tot ? `Se usan ${soles(r.saldo_cent)} de su saldo a favor` : `Tiene ${soles(fav)} a favor`}</strong>
          ${falta > 0 ? `<div class="pago-con"><span>Faltan ${soles(falta)}, los paga con</span>
            ${restos.map(x => `<button type="button" class="chip" role="radio" data-resto="${x}" aria-checked="${f.resto === x}">${PAGOS[x]}</button>`).join('')}</div>` : ''}
          <span>${fav - r.saldo_cent > 0 ? `Le quedan ${soles(fav - r.saldo_cent)} a favor.`
            : falta > 0 && f.resto === 'fiado' ? `Su saldo queda en cero y te debe ${soles(falta)}.` : 'Su saldo queda en cero.'}</span>
        </div>`;
    }
    return `
      <div class="segmento pagos" role="radiogroup" aria-label="Cómo pagó">
        ${opciones.map(o => `<button type="button" role="radio" data-pago="${o}" aria-checked="${f.pago === o}"
          ${(o === 'fiado' && !f.cliente) ? 'aria-disabled="true"' : ''}>${PAGOS[o]}</button>`).join('')}
      </div>
      ${quitar.length && (f.pago === 'yape' || f.pago === 'efectivo') ? `<p class="nota-venta">Al guardar se quita${quitar.length > 1 ? 'n los abonos' : ' el abono'} de ${soles(yaDio.dado)}: queda como un solo pago.</p>` : ''}
      ${extra}`;
  }

  /** Al fiar a quien tiene algo a favor: cuánto se descuenta y cuánto queda debiendo. */
  function htmlDescuento(r, fav) {
    const linea = (t, m, c = '') => `<div class="${c}"><span>${t}</span><span>${m}</span></div>`;
    const productos = [...f.cant].filter(([, c]) => c > 0);
    const que = productos.length === 1 ? d.productos.find(p => p.id === productos[0][0])?.nombre || 'Compra' : 'Compra';
    return `
      <div class="descuento" role="status">
        ${linea(esc(que), soles(total()))}
        ${linea('Su saldo a favor', `− ${soles(r.saldo_cent)}`, 'c-ingreso')}
        ${r.fiado_cent ? linea('Te queda debiendo', soles(r.fiado_cent), 'fin') : linea('Le quedan a favor', soles(fav - r.saldo_cent), 'fin')}
      </div>`;
  }

  const nombreCliente = id => d.clientes.find(c => c.id === id)?.nombre || '';

  function pintar(...partes) {
    for (const p of partes) {
      if (p === 'fecha') $('#vFechaCaja').innerHTML = htmlFecha();
      if (p === 'clientes') {
        $('#vCli').innerHTML = htmlClientes();
        // Que el cliente elegido se vea en la fila deslizable
        const fila = $('#vCli .chips'), elegido = $('#vCli [data-cli][aria-checked="true"]');
        if (fila && elegido) fila.scrollLeft = Math.max(0, elegido.offsetLeft - fila.offsetLeft - 16);
      }
      if (p === 'productos') $('#vProd').innerHTML = htmlProductos();
      if (p === 'pago') $('#vPago').innerHTML = htmlPago();
    }
    const tot = total();
    const btn = $('#vGuardar');
    btn.disabled = tot === 0;
    btn.hidden = !!previa && seRepite();
    $('#vCuadre').hidden = !sinStock().length;
    btn.textContent = tot === 0 ? 'Agrega al menos un producto' : `${previa ? 'Guardar cambios' : 'Registrar venta'} · ${soles(tot)}`;
  }

  const unidades = () => [...f.cant.values()].reduce((s, c) => s + c, 0);

  abrirHoja({
    titulo: previa ? 'Corregir venta' : 'Nueva venta',
    cuerpo: `
      <div class="venta-cab"><span class="c-muted">${esc(negocio.nombre)}</span><span id="vFechaCaja"></span></div>
      <section class="venta-sec" aria-labelledby="vCliEt"><h3 id="vCliEt">Cliente</h3>
        ${clientesRecientes(d).length > 8 ? `<input type="search" id="vBuscarCli" class="entrada" placeholder="Buscar cliente" autocomplete="off" aria-label="Buscar cliente" />` : ''}
        <div id="vCli"></div></section>
      <section class="venta-sec" aria-labelledby="vProdEt"><h3 id="vProdEt">Productos</h3><div id="vProd"></div></section>
      <section class="venta-sec" aria-labelledby="vPagoEt"><h3 id="vPagoEt">¿Cómo pagó?</h3><div id="vPago"></div></section>
      <p id="vErr" class="msg-error" role="alert"></p>`,
    pie: `
      <button type="button" class="btn btn-primario btn-bloque" id="vGuardar" disabled>Agrega al menos un producto</button>
      <button type="button" class="btn btn-borde btn-bloque" id="vCuadre" hidden>Buscar qué no cuadra</button>
      ${previa ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="vAnular">Anular esta venta</button>' : ''}`,
    alMontar: h => {
      hoja = h;
      pintar('fecha', 'clientes', 'productos', 'pago');

      hoja.addEventListener('click', async e => {
        const b = e.target.closest('button');
        if (!b || !hoja.contains(b)) return;
        $('#vErr').textContent = '';
        if (b.id === 'vFechaBtn') { f.cambiarFecha = true; pintar('fecha'); $('#vFecha').focus(); return; }
        if (b.dataset.cli !== undefined) return elegirCliente(b.dataset.cli);
        if (b.dataset.elegir) return usarExistente(d.clientes.find(c => c.id === b.dataset.elegir));
        if (b.id === 'vCliNuevo') {
          f.nuevoCliente = !f.nuevoCliente; pintar('clientes');
          if (f.nuevoCliente) { $('#vCliNombre').value = f.buscarCli.trim(); revisarNombre(); $('#vCliNombre').focus(); }
          return;
        }
        if (b.id === 'vCliAgregar') return agregarCliente();
        if (b.id === 'vProdNuevo') { f.nuevoProducto = !f.nuevoProducto; pintar('productos'); if (f.nuevoProducto) $('#vProdNombre').focus(); return; }
        if (b.id === 'vProdAgregar') return agregarProducto();
        if (b.dataset.sumar) { f.cant.set(b.dataset.sumar, (f.cant.get(b.dataset.sumar) || 0) + 1); pintar('productos', 'pago'); return; }
        if (b.dataset.restar) {
          const c = (f.cant.get(b.dataset.restar) || 0) - 1;
          if (c > 0) f.cant.set(b.dataset.restar, c); else f.cant.delete(b.dataset.restar);
          pintar('productos', 'pago');
          return;
        }
        if (b.dataset.pago) {
          if (b.dataset.pago === 'fiado' && !f.cliente) { $('#vErr').textContent = 'Para fiar, primero elige el cliente.'; return; }
          f.pago = b.dataset.pago; pintar('pago'); return;
        }
        if (b.dataset.con !== undefined) { f.con = Number(b.dataset.con); f.otro = false; pintar('pago'); return; }
        if (b.dataset.otro) {
          f.otro = true; f.con = f.con > total() ? f.con : 0; pintar('pago');
          setTimeout(() => $('#vConOtro')?.focus(), 30);
          return;
        }
        if (b.dataset.debo !== undefined) {
          if (b.dataset.debo === '1' && !f.cliente) { $('#vErr').textContent = 'Para deberle el vuelto, elige el cliente.'; return; }
          f.debo = b.dataset.debo === '1'; pintar('pago'); return;
        }
        if (b.dataset.vm) { f.vueltoMedio = b.dataset.vm; pintar('pago'); return; }
        if (b.id === 'vDejar') { cerrarHojaYVolver(); return; }
        if (b.id === 'vQuitar') { quitar = yaDio.abonos; pintar('pago'); return; }
        if (b.id === 'vCobrarResto') {
          const { falta } = yaDio, medio = f.pago;
          cerrarHojaYVolver();
          setTimeout(() => abrirCobrar(negocioId, previa.cliente_id, { monto: falta, medio }), 300);
          return;
        }
        if (b.dataset.resto) { f.resto = b.dataset.resto; pintar('pago'); return; }
        if (b.id === 'vGuardar') return guardar();
        if (b.id === 'vAnular') return anular();
        if (b.id === 'vCuadre') {
          // Al corregir el stock se vuelve a esta misma venta
          const borrador = { fecha: f.fecha, cliente: f.cliente, cant: new Map(f.cant), pago: f.pago, con: f.con, otro: f.otro, debo: f.debo, resto: f.resto, vueltoMedio: f.vueltoMedio };
          const id = sinStock()[0].id;
          cerrarHojaYVolver();
          setTimeout(() => abrirCuadre(negocio, id, { alTerminar: () => abrirVenta(negocioId, previa, { borrador }) }), 300);
        }
      });

      hoja.addEventListener('input', e => {
        // El buscador de clientes está fuera de lo que se repinta: no pierde el foco
        if (e.target.id === 'vBuscarCli') { f.buscarCli = e.target.value; pintar('clientes'); return; }
        if (e.target.id === 'vCliNombre') { revisarNombre(); return; }
        // "Otro" monto: solo se repinta el vuelto, así el campo no pierde el foco
        if (e.target.id === 'vConOtro') { f.con = aCentimos(e.target.value || '') || 0; $('#vVuelto').innerHTML = htmlVuelto(); return; }
        if (e.target.id === 'vBuscar') {
          f.buscar = e.target.value;
          const pos = e.target.selectionStart;
          pintar('productos');
          const i = $('#vBuscar'); i.focus(); i.setSelectionRange(pos, pos);
        }
      });
      hoja.addEventListener('change', e => {
        if (e.target.id === 'vFecha' && e.target.value && e.target.value <= hoyISO()) f.fecha = e.target.value;
      });
      hoja.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        if (e.target.id === 'vCliNombre') { e.preventDefault(); agregarCliente(); }
        if (e.target.id === 'vProdNombre' || e.target.id === 'vProdPrecio') { e.preventDefault(); agregarProducto(); }
      });
    },
  });

  // Al elegir o agregar un cliente se limpia la búsqueda y vuelve la fila completa
  function limpiarBusquedaCli() {
    f.buscarCli = '';
    const i = $('#vBuscarCli');
    if (i) i.value = '';
  }

  function elegirCliente(id) {
    f.cliente = id;
    limpiarBusquedaCli();
    if (!f.cliente && (f.pago === 'fiado' || f.pago === 'saldo')) f.pago = 'yape';
    if (favor() > 0 && !previa) f.pago = 'saldo';
    else if (f.pago === 'saldo') f.pago = 'yape';
    pintar('clientes', 'pago');
  }

  // Texto predictivo: avisa si el cliente ya existe, se parece a otro o está oculto
  const ultimaCompra = id => d.ventas.filter(v => v.cliente_id === id).reduce((m, v) => (v.fecha > m ? v.fecha : m), '');
  const metaDe = c => metaCliente(c, saldos.get(c.id)?.saldo || 0, ultimaCompra(c.id));
  function revisarNombre() {
    const nombre = $('#vCliNombre')?.value || '';
    const r = clientesParecidos(nombre, d.clientes);
    $('#vCliSug').innerHTML = htmlParecidos(r, metaDe);
    const btn = $('#vCliAgregar');
    btn.textContent = textoAgregarCliente(r, nombre);
    btn.classList.toggle('btn-primario', !!r.exacto);
    btn.classList.toggle('btn-secundario', !r.exacto);
  }

  async function usarExistente(c) {
    if (!c) return;
    if (c.archivado) { await guardarNegocio('neg_clientes', { id: c.id, archivado: 0 }); recargar(); }
    f.nuevoCliente = false;
    elegirCliente(c.id);
  }

  async function agregarCliente() {
    const nombre = ($('#vCliNombre')?.value || '').trim().replace(/\s+/g, ' ');
    if (!nombre) { $('#vErr').textContent = 'Escribe el nombre del cliente.'; return; }
    const { exacto } = clientesParecidos(nombre, d.clientes);
    if (exacto) return usarExistente(exacto);
    const c = await guardarNegocio('neg_clientes', { negocio_id: negocioId, nombre, notas: '', archivado: 0 });
    recargar();
    f.nuevoCliente = false;
    elegirCliente(c.id);
  }

  async function agregarProducto() {
    const nombre = ($('#vProdNombre')?.value || '').trim().replace(/\s+/g, ' ');
    const precio = aCentimos($('#vProdPrecio')?.value || '');
    if (!nombre) { $('#vErr').textContent = 'Escribe el nombre del producto.'; return; }
    if (precio === null || precio <= 0) { $('#vErr').textContent = 'Escribe el precio de venta (ej. 1.50).'; return; }
    if (d.productos.some(p => p.nombre.toLowerCase() === nombre.toLowerCase())) { $('#vErr').textContent = 'Ese producto ya está en el catálogo.'; return; }
    const p = await guardarNegocio('neg_productos', {
      negocio_id: negocioId, nombre, icono: iconoSnack(nombre), precio_cent: precio, stock_minimo: 3, archivado: 0,
    });
    recargar();
    f.nuevoProducto = false;
    f.cant.set(p.id, (f.cant.get(p.id) || 0) + 1);
    pintar('productos', 'pago');
  }

  async function guardar() {
    const tot = total();
    if (!tot) return;
    if ((f.pago === 'fiado' || (f.pago === 'saldo' && f.resto === 'fiado')) && !f.cliente) { $('#vErr').textContent = 'Para fiar, primero elige el cliente.'; return; }
    if (f.pago === 'efectivo' && f.otro && f.con && f.con < tot) { $('#vErr').textContent = `Pagó menos del total: faltan ${soles(tot - f.con)}. Si quedó debiendo, usa Fiado.`; return; }
    if (seRepite()) return;
    const r = cobro(), vuelto = r.vuelto - r.vueltoDebido;
    const quitados = f.pago === 'yape' || f.pago === 'efectivo' ? quitar : [];
    const items = [...f.cant].filter(([, c]) => c > 0).map(([pid, cantidad]) => ({
      producto_id: pid,
      nombre: d.productos.find(p => p.id === pid)?.nombre || previa?.items.find(x => x.producto_id === pid)?.nombre || 'Producto',
      cantidad, precio_cent: precioDe(pid),
    }));
    const [venta] = await guardarJuntos([{ tabla: 'neg_ventas', datos: {
      ...(previa ? { id: previa.id } : {}),
      negocio_id: negocioId, fecha: f.fecha, cliente_id: f.cliente, items, total_cent: tot,
      pagado_cent: r.pagado_cent, medio: r.medio, fiado_cent: r.fiado_cent, saldo_cent: r.saldo_cent,
      notas: previa?.notas || '',
      // Con cuánto pagó y el vuelto que se le dio (exacto: 0)
      con_cent: r.vuelto ? f.con : 0, vuelto_cent: vuelto, vuelto_medio: vuelto ? f.vueltoMedio : '',
    } }, ...quitados.map(a => ({ tabla: 'neg_ajustes', datos: { id: a.id }, borrar: true }))]);
    // Vuelto pendiente ligado a la venta
    let ajuste = null;
    if (r.vueltoDebido) {
      ajuste = await guardarNegocio('neg_ajustes', {
        id: idVuelto(venta.id), negocio_id: negocioId, cliente_id: f.cliente, fecha: f.fecha,
        tipo: 'le_debo', monto_cent: r.vueltoDebido, medio: 'efectivo',
        notas: `Vuelto pendiente: pagó ${soles(r.pagado_cent + r.vueltoDebido)} por ${soles(tot)}`,
      });
    } else if (ajustePrevio && estado.neg_ajustes.some(a => a.id === ajustePrevio.id)) {
      await borrarNegocio('neg_ajustes', ajustePrevio.id);
    }
    cerrarHojaYVolver();

    const n = unidades();
    const texto = previa ? 'Venta corregida' : `Venta registrada · ${soles(tot)} · ${n} ${n === 1 ? 'unidad' : 'unidades'}`;
    aviso(texto, {
      accion: 'Deshacer', ms: 8000,
      alAccion: async () => {
        if (previa) {
          await guardarNegocio('neg_ventas', { ...SIN_VUELTO, ...previa });
          for (const a of quitados) await guardarNegocio('neg_ajustes', a);
          if (ajustePrevio) await guardarNegocio('neg_ajustes', ajustePrevio);
          else if (ajuste) await borrarNegocio('neg_ajustes', ajuste.id);
        } else {
          await borrarNegocio('neg_ventas', venta.id);
          if (ajuste) await borrarNegocio('neg_ajustes', ajuste.id);
        }
        aviso(previa ? 'Se dejó la venta como estaba' : 'Venta deshecha');
      },
    });
  }

  async function anular() {
    await borrarNegocio('neg_ventas', previa.id);
    const aj = ajustePrevio && estado.neg_ajustes.some(a => a.id === ajustePrevio.id);
    if (aj) await borrarNegocio('neg_ajustes', ajustePrevio.id);
    cerrarHojaYVolver();
    aviso('Venta anulada', {
      accion: 'Deshacer', ms: 8000,
      alAccion: async () => {
        await guardarNegocio('neg_ventas', previa);
        if (aj) await guardarNegocio('neg_ajustes', ajustePrevio);
        aviso('Venta recuperada');
      },
    });
  }
}
