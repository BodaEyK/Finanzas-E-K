/* ============================================================
   Revisar boleta: lo que leyó la IA, corregible antes de guardar.
   · Cabecera con tienda, comprobante, fecha y total (+ cruce con el QR).
   · Productos: los dudosos se marcan y hay que confirmarlos.
   · Al guardar: un gasto por categoría + productos al catálogo.
   ============================================================ */

import { estado, guardarBoleta, adjuntarBoleta, actualizarBoleta, deshacerEdicionBoleta, pagadoDe, avisar } from '../estado.js';
import { CATEGORIAS_GASTO } from '../categorias.js';
import { soles, aCentimos, centimosATexto, hoyISO, fechaBoton, esc, normalizar, cantidadTexto } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { ubicacionAdelantada } from '../ubicacion.js';
import { lugarEn } from '../lugares.js';
import { crearLugar, nombreBonito } from '../lugar-acciones.js';
import { icono } from '../iconos.js';
import { codigoValido, conPorPaquete, noCuadra, repartirPago } from '../boletas.js';
import { pasoDe } from '../cuentas.js';
import { hora12 } from '../momento.js';
import { montarCampoEvento } from './evento-campo.js';
import { montarCampoPago } from './pago-campo.js';
import { ofrecerCompraDeGasto } from './negocio-catalogo.js';

/** Dónde se escaneó: el lugar guardado de ahí, o uno nuevo con el nombre de la tienda. */
async function ubicacionDeBoleta(tienda) {
  const u = await ubicacionAdelantada();
  if (!u) return null;
  let lugar = lugarEn(estado.lugares, u);
  if (!lugar && tienda?.trim()) {
    try { lugar = await crearLugar({ nombre: nombreBonito(tienda), icono: '🛒', lat: u.lat, lng: u.lng }); } catch { lugar = null; }
  }
  return { lat: u.lat, lng: u.lng, lugar_id: lugar ? lugar.id : '' };
}

const UNIDADES = [['u', 'Unidades'], ['kg', 'Kilos'], ['l', 'Litros']];

/** Editar una boleta ya guardada: la misma pantalla, con sus datos. */
export function editarBoleta(id) {
  const g = estado.boletas.find(x => x.id === id);
  if (!g) { aviso('Esa boleta ya no existe'); return; }
  abrirRevision(null, null, {
    tienda: g.tienda, ruc: g.ruc, comprobante: g.comprobante, fecha: g.fecha, hora: g.hora || '', total_cent: g.total_cent,
    items: g.items.map(it => ({ ...it, dudoso: false })),
  }, { editar: g });
}

/**
 * opciones.pago: la boleta se une a un pago que ya se sabe, sin crear otro gasto:
 * { titulo, cent, como ('pago de Plin'), base (el gasto o sus datos), avisos }. Ver adjuntarBoleta.
 */
export function abrirRevision(leida, qr, previo = null, opciones = {}) {
  const original = opciones.editar || null;   // boleta guardada que se está editando
  const pagoYa = opciones.pago || null;
  const b = previo || {
    tienda: leida.tienda,
    ruc: leida.ruc || qr?.ruc || '',
    comprobante: leida.comprobante || qr?.comprobante || '',
    fecha: leida.fecha || qr?.fecha || hoyISO(),
    hora: leida.hora || '',
    total_cent: leida.total_cent || qr?.total_cent || 0,
    // Lo que no se conoce va a la categoría que ya tenía el gasto
    items: leida.items.map(it => ({ ...it, ...(pagoYa?.base.categoria && !it.producto_id ? { categoria: pagoYa.base.categoria } : {}) })),
  };
  // Con qué se pagó: al editar, lo que ya tenían sus gastos
  if (!b.pago) {
    const g = original ? estado.transacciones.find(t => t.boleta_id === original.id) : {};
    b.pago = { tarjeta_id: g?.tarjeta_id, usado_por: g?.usado_por, cuenta_id: g?.cuenta_id, canal: g?.canal, alcancia: g?.id ? pasoDe(g, estado.cuenta_movs) : null };
  }
  let campoPago;
  let guardada = false;
  let hoja;
  // Las fotos solo existen mientras se revisa una boleta recién leída
  const fotos = (opciones.fotos || []).map(f => URL.createObjectURL(f));
  let viendoFoto = false;
  const htmlFoto = () => fotos.length ? `
    <div class="rev-foto">
      ${viendoFoto ? `<div class="rev-foto-marco" tabindex="0" aria-label="Foto de la boleta">${fotos.map((u, i) => `<img src="${u}" alt="Foto ${i + 1} de la boleta" />`).join('')}</div>` : ''}
      <button type="button" class="btn btn-secundario btn-bloque" data-foto>${icono.imagen(18)}${viendoFoto ? 'Ocultar foto' : 'Ver foto'}</button>
    </div>` : '';
  /** Conecta "Ver foto": repinta solo su caja, sin perder lo escrito. Tocar la foto acerca ese punto. */
  const conectarFoto = () => {
    const caja = hoja.querySelector('.rev-foto');
    if (!caja) return;
    caja.addEventListener('click', e => {
      if (e.target.closest('[data-foto]')) { viendoFoto = !viendoFoto; caja.outerHTML = htmlFoto(); conectarFoto(); return; }
      const marco = e.target.closest('.rev-foto-marco');
      if (!marco || e.target.tagName !== 'IMG') return;
      const r = e.target.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      marco.classList.toggle('grande');
      const g = e.target.getBoundingClientRect(), m = marco.getBoundingClientRect();
      marco.scrollLeft += g.left + px * g.width - (m.left + m.width / 2);
      marco.scrollTop += g.top + py * g.height - (m.top + m.height / 2);
    });
  };

  const productoPorNombre = nombre => estado.productos.find(p => normalizar(p.nombre) === normalizar(nombre));
  const esNuevo = it => !it.producto_id && !productoPorNombre(it.nombre);
  const suma = () => b.items.reduce((s, it) => s + it.total_cent, 0);
  // Al editar una boleta adjuntada a un pago de otro monto, ese monto se respeta
  const pagado = original ? pagadoDe(original, estado.transacciones.filter(t => t.boleta_id === original.id)) : 0;
  const qrCuadra = () => !!qr && qr.total_cent === b.total_cent && (!qr.fecha || qr.fecha === b.fecha);
  const porCategoria = () => {
    const m = new Map();
    for (const it of b.items) m.set(it.categoria, (m.get(it.categoria) || 0) + it.total_cent);
    return [...m.entries()].filter(([, c]) => c > 0).sort((x, y) => y[1] - x[1]);
  };

  /** "¿5 o 6 por paquete?" cuando la letra pequeña y el nombre no coinciden */
  const avisoPaquete = (it, i) => {
    const x = noCuadra(it);
    return x ? `
      <div class="rev-cuadra"><div class="aviso warn"><strong>¿${x.texto} o ${x.nombre} por paquete?</strong><br>La boleta se leyó “${x.texto}X” y el producto dice “${x.nombre}×”.${fotos.length ? ' Mira la foto.' : ''}</div>
        <div class="dos-botones"><button type="button" class="btn btn-primario" data-son="${i}" data-n="${x.nombre}">Son ${x.nombre}</button>
          <button type="button" class="btn btn-secundario" data-son="${i}" data-n="${x.texto}">Son ${x.texto}</button></div></div>` : '';
  };

  /* ---------- Lista ---------- */
  function vistaLista() {
    hoja.querySelector('#hoja-titulo').textContent = original ? 'Editar boleta' : 'Revisar boleta';
    const dudosos = b.items.filter(it => it.dudoso).length;
    const dif = suma() - b.total_cent;
    const reparto = repartirPago(porCategoria(), pagado);

    let lineaQr = '';
    if (qr) {
      lineaQr = qrCuadra()
        ? `<div class="linea-ok">${icono.check(14)}<span>Total y fecha coinciden con el QR de SUNAT</span></div>`
        : `<div class="linea-warn">${icono.alerta(14)}<span>El QR dice ${qr.total_cent !== null ? soles(qr.total_cent) : '—'}${qr.fecha ? ` del ${esc(fechaBoton(qr.fecha))}` : ''}. Revisa el total y la fecha.</span></div>`;
    }

    cuerpo(`
      <section class="card boleta-cab">
        <button type="button" class="boleta-cab-btn" data-cab aria-label="Corregir datos de la boleta">
          <span class="izq">
            <span class="tienda">${esc(b.tienda)}</span>
            <span class="meta">${b.comprobante ? `Boleta ${esc(b.comprobante)} · ` : ''}${esc(fechaBoton(b.fecha))}${b.hora ? `, ${esc(hora12(b.hora))}` : ''}</span>
          </span>
          <span class="total">${soles(b.total_cent)}</span>
        </button>
        ${lineaQr}
        ${pagoYa ? (suma() === pagoYa.cent ? `<div class="linea-ok">${icono.check(14)}<span>Cuadra con el ${esc(pagoYa.como)} de ${soles(pagoYa.cent)}</span></div>`
          : `<div class="linea-warn">${icono.alerta(14)}<span>El ${esc(pagoYa.como)} fue de ${soles(pagoYa.cent)} y la boleta suma ${soles(suma())}. Al guardar eliges cuál vale.</span></div>`) : ''}
        ${pagoYa && pagoYa.base.fecha !== b.fecha ? `<div class="linea-warn">${icono.alerta(14)}<span>El pago es del ${esc(fechaBoton(pagoYa.base.fecha))}: esa fecha se queda.</span></div>` : ''}
      </section>
      ${b.items.length && dif !== 0 ? `<div class="aviso warn">Los productos suman <strong>${soles(suma())}</strong> y el total de la boleta es <strong>${soles(b.total_cent)}</strong>. ${pagado ? `El pago fue de <strong>${soles(pagado)}</strong> y así se queda.` : 'Se registrará lo que suman los productos; corrige el que esté mal.'}</div>` : ''}
      ${htmlFoto()}
      <div class="fila-info"><span>${b.items.length} producto${b.items.length === 1 ? '' : 's'}</span><span>Toca uno para corregirlo</span></div>
      <section class="lista" aria-label="Productos de la boleta">
        ${b.items.map((it, i) => `
          <button type="button" class="item${it.dudoso ? ' dudoso' : ''}" data-item="${i}">
            <span class="izq">
              <span class="nombre">${it.dudoso ? '¿' : ''}${esc(it.nombre)}${it.dudoso ? '?' : ''}${esNuevo(it) ? '<span class="insignia">Nuevo</span>' : ''}</span>
              <span class="texto">${esc(it.texto || 'Agregado a mano')}${it.categoria !== 'Alimentación' ? ` · ${esc(it.categoria)}` : ''}</span>
            </span>
            <span class="der">
              <span class="monto">${soles(it.total_cent)}</span>
              <span class="detalle">${it.dudoso ? 'Confirmar' : `${esc(cantidadTexto(it.cantidad, it.unidad))} × ${soles(it.precio_cent)}`}</span>
            </span>
          </button>${avisoPaquete(it, i)}`).join('') || '<p class="ayuda" style="padding:16px">No hay productos. Agrega al menos uno.</p>'}
      </section>
      <button type="button" class="btn-texto" data-agregar style="align-self:flex-start">${icono.mas(18)} Agregar un producto que falta</button>
      <div id="vPago"></div>
      ${pagoYa ? `<p class="ayuda" style="text-align:left">Se une a tu pago, sin crear otro gasto. ${pagoYa.base.hora ? `Se queda la hora del pago (${esc(hora12(pagoYa.base.hora))}).` : 'Como el pago no tiene hora, se usa la de la boleta.'}</p>` : ''}
      <div id="vPagoErr" class="error-campo" aria-live="polite"></div>
      ${original || pagoYa ? '' : '<div class="campo"><span class="etiqueta">Evento</span><div id="vEvento"></div></div>'}`);
    campoPago = pagoYa ? { hay: false, error: () => '' } : montarCampoPago(hoja.querySelector('#vPago'), { inicial: b.pago, nuevo: !original, fecha: b.fecha, monto: () => original ? 0 : b.total_cent });
    if (!pagoYa) hoja.querySelector('#vPago').addEventListener('click', () => { b.pago = campoPago.valor(); hoja.querySelector('#vPagoErr').textContent = ''; });
    if (!original && !pagoYa) montarCampoEvento(hoja.querySelector('#vEvento'), b.evento || '', v => { b.evento = v; });
    conectarFoto();
    hoja.querySelectorAll('[data-son]').forEach(x => x.addEventListener('click', () => {
      const it = b.items[Number(x.dataset.son)], n = Number(x.dataset.n);
      it.texto = conPorPaquete(it.texto, n);
      const nombre = conPorPaquete(it.nombre, n);
      // Otra presentación es otro producto
      if (nombre !== it.nombre) Object.assign(it, { nombre, producto_id: productoPorNombre(nombre)?.id || '' });
      vistaLista();
    }));

    pie(`
      ${reparto.length ? `<div class="ayuda" style="text-align:left">Se registrará como ${reparto.length} gasto${reparto.length > 1 ? 's' : ''}:</div>
      <div class="reparto">${reparto.map(([c, cent]) => `<span><span>${esc(c)}</span><strong>${soles(cent)}</strong></span>`).join('')}</div>` : ''}
      <button type="button" class="btn btn-primario btn-bloque" id="vGuardar" ${dudosos || !b.items.length ? 'disabled' : ''}>
        ${dudosos ? `Confirma ${dudosos} producto${dudosos > 1 ? 's' : ''} marcado${dudosos > 1 ? 's' : ''}` : original ? 'Guardar cambios' : 'Guardar boleta'}</button>
      ${original ? '<button type="button" class="btn-texto" id="vCancelar">Cancelar sin cambiar</button>' : ''}`);
    hoja.querySelector('#vCancelar')?.addEventListener('click', () => { guardada = true; cerrarHojaYVolver(); });

    hoja.querySelector('[data-cab]').addEventListener('click', vistaCabecera);
    hoja.querySelector('[data-agregar]').addEventListener('click', () => vistaItem(-1));
    hoja.querySelectorAll('[data-item]').forEach(x => x.addEventListener('click', () => vistaItem(Number(x.dataset.item))));
    hoja.querySelector('#vGuardar').addEventListener('click', guardar);
  }

  /* ---------- Editar un producto ---------- */
  function vistaItem(i) {
    const nuevo = i < 0;
    const it = nuevo
      ? { texto: '', codigo: '', nombre: '', producto_id: '', cantidad: 1, unidad: 'u', precio_cent: 0, total_cent: 0, categoria: 'Alimentación', dudoso: false }
      : b.items[i];
    let unidad = it.unidad;
    hoja.querySelector('#hoja-titulo').textContent = nuevo ? 'Agregar producto' : 'Producto';
    cuerpo(`
      <form id="fItem" novalidate autocomplete="off">
        <div class="campo">
          <label for="iNombre">Nombre</label>
          <input id="iNombre" class="entrada" maxlength="80" list="iProductos" value="${esc(it.nombre)}" placeholder="Ej: Leche evaporada 400 g" />
          <datalist id="iProductos">${estado.productos.map(p => `<option value="${esc(p.nombre)}"></option>`).join('')}</datalist>
        </div>
        <div class="campo"><label for="iTexto">Como sale en la boleta</label>
          <input id="iTexto" class="entrada mono" maxlength="80" autocapitalize="characters" spellcheck="false" value="${esc(it.texto)}" placeholder="Ej: CHOCM 6X33.5" /></div>
        ${htmlFoto()}
        <div class="campo"><label for="iCodigo">Código de barras</label>
          <input id="iCodigo" class="entrada mono" inputmode="numeric" maxlength="20" value="${esc(it.codigo || '')}" placeholder="Solo si la boleta lo trae" /></div>
        <div class="campo">
          <label for="iCat">Categoría</label>
          <select id="iCat" class="entrada">${CATEGORIAS_GASTO.map(c => `<option ${c === it.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </div>
        <div class="dos-col">
          <div class="campo">
            <label for="iCant">Cantidad</label>
            <input id="iCant" class="entrada" inputmode="decimal" value="${esc(String(it.cantidad))}" />
          </div>
          <div class="campo">
            <span class="etiqueta">Se mide en</span>
            <div class="segmento" role="radiogroup" aria-label="Unidad" id="iUni">
              ${UNIDADES.map(([u, n]) => `<button type="button" role="radio" data-u="${u}" aria-label="${n}">${u === 'u' ? 'Unid.' : u}</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="campo">
          <label for="iTotal">Total pagado por este producto</label>
          <div class="monto-grande"><span aria-hidden="true">S/</span><input id="iTotal" inputmode="decimal" value="${it.total_cent ? centimosATexto(it.total_cent) : ''}" placeholder="0.00" /></div>
        </div>
        <div id="iErr" class="error-campo" aria-live="polite"></div>
      </form>`);
    pie(`
      <button type="submit" form="fItem" class="btn btn-primario btn-bloque">${it.dudoso ? 'Confirmar' : 'Listo'}</button>
      ${nuevo ? '' : `<button type="button" class="btn btn-peligro btn-bloque" id="iQuitar">${icono.basura(18)}Quitar de la boleta</button>`}
      <button type="button" class="btn-texto" id="iVolver">Volver sin cambiar</button>`);

    conectarFoto();
    const pintarUni = () => hoja.querySelectorAll('#iUni button').forEach(x => x.setAttribute('aria-checked', String(x.dataset.u === unidad)));
    hoja.querySelectorAll('#iUni button').forEach(x => x.addEventListener('click', () => { unidad = x.dataset.u; pintarUni(); }));
    pintarUni();

    hoja.querySelector('#iVolver').addEventListener('click', vistaLista);
    hoja.querySelector('#iQuitar')?.addEventListener('click', () => { b.items.splice(i, 1); vistaLista(); });
    hoja.querySelector('#fItem').addEventListener('submit', e => {
      e.preventDefault();
      const nombre = hoja.querySelector('#iNombre').value.trim().replace(/\s+/g, ' ');
      const cantidad = Number.parseFloat(hoja.querySelector('#iCant').value.replace(',', '.'));
      const total = aCentimos(hoja.querySelector('#iTotal').value);
      const texto = hoja.querySelector('#iTexto').value.trim().replace(/\s+/g, ' ');
      const codigo = hoja.querySelector('#iCodigo').value.replace(/\D/g, '');
      const mal = t => { const err = hoja.querySelector('#iErr'); err.textContent = t; err.scrollIntoView({ block: 'center' }); };
      if (!nombre) { mal('Escribe el nombre del producto'); return; }
      if (!(cantidad > 0) || cantidad > 10000) { mal('Escribe una cantidad válida (ej: 1, 3 o 1.25)'); return; }
      if (codigo && !codigoValido(codigo)) { mal('Revisa el código: el último número no coincide.'); return; }
      if (!total) { mal('Escribe el total pagado (ej: 12.60)'); return; }

      // Si cambió el nombre, se vuelve a buscar en el catálogo
      const previo = it.producto_id && estado.productos.find(p => p.id === it.producto_id);
      let producto_id = it.producto_id;
      if (!previo || normalizar(previo.nombre) !== normalizar(nombre)) producto_id = productoPorNombre(nombre)?.id || '';

      const listo = {
        ...it, texto, codigo, nombre, producto_id, unidad,
        cantidad: Math.round(cantidad * 1000) / 1000,
        total_cent: total, precio_cent: Math.round(total / cantidad),
        categoria: hoja.querySelector('#iCat').value, dudoso: false,
      };
      if (nuevo) b.items.push(listo); else b.items[i] = listo;
      vistaLista();
    });
    if (nuevo) setTimeout(() => hoja.querySelector('#iNombre').focus(), 50);
  }

  /* ---------- Editar cabecera ---------- */
  function vistaCabecera() {
    hoja.querySelector('#hoja-titulo').textContent = 'Datos de la boleta';
    cuerpo(`
      <form id="fCab" novalidate autocomplete="off">
        <div class="campo"><label for="cTienda">Tienda</label>
          <input id="cTienda" class="entrada" maxlength="80" value="${esc(b.tienda)}" /></div>
        <div class="dos-col">
          <div class="campo"><label for="cFecha">Fecha</label>
            <input id="cFecha" class="entrada" type="date" value="${esc(b.fecha)}" max="2100-12-31" /></div>
          <div class="campo"><label for="cHora">Hora impresa</label>
            <input id="cHora" class="entrada" type="time" value="${esc(b.hora || '')}" /></div>
        </div>
          <div class="campo"><label for="cComp">Comprobante</label>
            <input id="cComp" class="entrada" maxlength="30" value="${esc(b.comprobante)}" placeholder="B001-000123" /></div>
        <div class="campo"><label for="cTotal">Total de la boleta</label>
          <div class="monto-grande"><span aria-hidden="true">S/</span><input id="cTotal" inputmode="decimal" value="${centimosATexto(b.total_cent)}" /></div></div>
        <div id="cErr" class="error-campo" aria-live="polite"></div>
      </form>`);
    pie(`<button type="submit" form="fCab" class="btn btn-primario btn-bloque">Listo</button>
         <button type="button" class="btn-texto" id="cVolver">Volver sin cambiar</button>`);
    hoja.querySelector('#cVolver').addEventListener('click', vistaLista);
    hoja.querySelector('#fCab').addEventListener('submit', e => {
      e.preventDefault();
      const tienda = hoja.querySelector('#cTienda').value.trim();
      const fecha = hoja.querySelector('#cFecha').value;
      const total = aCentimos(hoja.querySelector('#cTotal').value);
      const mal = t => { const err = hoja.querySelector('#cErr'); err.textContent = t; err.scrollIntoView({ block: 'center' }); };
      if (!tienda) { mal('Escribe el nombre de la tienda'); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { mal('Elige la fecha'); return; }
      if (total === null) { mal('Escribe el total (ej: 86.40)'); return; }
      Object.assign(b, { tienda, fecha, hora: hoja.querySelector('#cHora').value.slice(0, 5), total_cent: total, comprobante: hoja.querySelector('#cComp').value.trim() });
      vistaLista();
    });
  }

  /* ---------- Unirla a un pago que ya se sabe ---------- */
  /** La boleta y el pago no suman igual: ¿cuál vale? */
  function vistaCualVale() {
    const s = suma();
    hoja.querySelector('#hoja-titulo').textContent = '¿Cuál vale?';
    cuerpo(`
      <div class="cuenta-bloque">
        <div><span>El ${esc(pagoYa.como)}</span><strong>${soles(pagoYa.cent)}</strong></div>
        <div><span>La boleta</span><strong>${soles(s)}</strong></div>
        <div class="fin c-ahorro"><span>Diferencia</span><span>${soles(Math.abs(s - pagoYa.cent))}</span></div>
      </div>
      <p class="ayuda" style="text-align:left">Si te hicieron un descuento o redondearon, vale el pago. Si falta un producto o se leyó mal, vuelve y corrígelo.</p>`);
    pie(`<button type="button" class="btn btn-primario btn-bloque" data-vale="${pagoYa.cent}">Vale el pago: ${soles(pagoYa.cent)}</button>
      <button type="button" class="btn btn-secundario btn-bloque" data-vale="${s}">Vale la boleta: ${soles(s)}</button>
      <button type="button" class="btn-texto" id="vVolver">Volver a los productos</button>`);
    hoja.querySelector('#vVolver').addEventListener('click', vistaLista);
    hoja.querySelectorAll('[data-vale]').forEach(x => x.addEventListener('click', () => {
      hoja.querySelectorAll('[data-vale]').forEach(y => { y.disabled = true; });
      adjuntar(Number(x.dataset.vale));
    }));
  }
  async function adjuntar(cent) {
    let r;
    try { r = await adjuntarBoleta({ ...b, qr_ok: qrCuadra() }, { base: pagoYa.base, pagado: cent, avisos: pagoYa.avisos }); }
    catch (e) { console.error(e); aviso(e.message || 'No se pudo guardar'); vistaLista(); return; }
    guardada = true;
    estado.mes = pagoYa.base.fecha.slice(0, 7);
    cerrarHojaYVolver();
    avisar();
    const listo = () => aviso(`Boleta unida: un solo pago de ${soles(cent)}`, { accion: 'Deshacer', ms: 8000, alAccion: r.deshacer });
    const negocio = r.gastos.find(g => g.categoria === 'Negocio');
    if (negocio) setTimeout(() => { if (ofrecerCompraDeGasto(negocio) === false) listo(); }, 500);
    else listo();
  }

  /* ---------- Guardar ---------- */
  async function guardar() {
    const btn = hoja.querySelector('#vGuardar');
    if (pagoYa) {
      if (suma() !== pagoYa.cent) { vistaCualVale(); return; }
      btn.disabled = true;
      await adjuntar(pagoYa.cent);
      return;
    }
    if (campoPago.error()) {
      const err = hoja.querySelector('#vPagoErr');
      err.textContent = campoPago.error();
      err.scrollIntoView({ block: 'center' });
      return;
    }
    if (campoPago.hay) { b.pago = campoPago.valor(); campoPago.recordar(); }
    btn.disabled = true;
    if (original) {
      // El sello del QR se mantiene solo si total y fecha siguen siendo los verificados
      const qr_ok = !!original.qr_ok && original.total_cent === b.total_cent && original.fecha === b.fecha;
      let deshacer;
      try { deshacer = await actualizarBoleta(original.id, { ...b, qr_ok }); }
      catch (e) { btn.disabled = false; aviso(e.message || 'No se pudo guardar'); return; }
      guardada = true;
      estado.mes = b.fecha.slice(0, 7);
      cerrarHojaYVolver();
      avisar();
      aviso('Boleta actualizada', { accion: 'Deshacer', ms: 8000, alAccion: () => deshacerEdicionBoleta(deshacer) });
      return;
    }
    // Solo si la boleta es de hoy: una boleta vieja se escanea en otro sitio (ej. en casa)
    const ubicacion = b.fecha === hoyISO() ? await ubicacionDeBoleta(b.tienda) : null;
    const { gastos } = await guardarBoleta({ ...b, qr_ok: qrCuadra(), ubicacion });
    guardada = true;
    const total = gastos.reduce((s, g) => s + g.monto_cent, 0);
    estado.mes = b.fecha.slice(0, 7);
    cerrarHojaYVolver();
    if (location.hash !== '#/productos') location.hash = '#/productos'; else avisar();
    const avisarGuardada = () => aviso(`Boleta guardada: ${gastos.length} gasto${gastos.length > 1 ? 's' : ''} por ${soles(total)}`);
    // Si algo es mercadería, se ofrece pasar esos productos al negocio de una vez
    const negocio = gastos.find(g => g.categoria === 'Negocio');
    if (negocio) setTimeout(() => { if (ofrecerCompraDeGasto(negocio) === false) avisarGuardada(); }, 500);
    else avisarGuardada();
  }

  const cuerpo = html => { const c = hoja.querySelector('.hoja-cuerpo'); c.innerHTML = html; c.scrollTop = 0; };
  const pie = html => { hoja.querySelector('.hoja-pie').innerHTML = html; };

  hoja = abrirHoja({
    titulo: original ? 'Editar boleta' : 'Revisar boleta',
    cuerpo: '',
    pie: ' ',
    alCerrar: () => {
      fotos.forEach(u => URL.revokeObjectURL(u));
      if (guardada) return;
      aviso(original ? 'No se guardaron los cambios' : 'La boleta no se guardó', {
        accion: 'Volver a abrir', ms: 10000,
        alAccion: () => setTimeout(() => abrirRevision(leida, qr, b, opciones), 50),
      });
    },
    alMontar: h => { hoja = h; vistaLista(); },
  });
}
