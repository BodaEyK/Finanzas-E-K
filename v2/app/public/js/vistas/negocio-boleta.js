/* ============================================================
   Pasar una boleta entera al negocio: todos sus productos salen ya llenos,
   se corrige lo necesario ahí mismo y entran juntos al stock. El gasto de la
   casa es uno solo; cada producto queda como una compra conectada a él.
   ============================================================ */

import { estado, guardarJuntos } from '../estado.js';
import { nuevoId } from '../db.js';
import { datosNegocio, iconoSnack } from '../negocio.js';
import { filasParaNegocio, precioSugerido, porPaquete } from '../boletas.js';
import { soles, esc, aCentimos, centimosATexto } from '../formato.js';
import { icono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { iconoProductoNeg } from './venta.js';

/** Lo último que se pasó, para mostrarlo arriba en Compras */
export let ultimoPase = null;
export const olvidarPase = () => { ultimoPase = null; };

/** Productos de la boleta de este gasto que aún no están en el negocio. */
export function pendientesDeBoleta(negocio, gasto) {
  if (!gasto.boleta_id) return [];
  const d = datosNegocio(estado, negocio.id);
  return filasParaNegocio(gasto, { boletas: estado.boletas, transacciones: estado.transacciones, compras: d.compras, productos: d.productos });
}

const falta = f => !f.porPaq || !f.precio || !f.nombre;
const unidades = f => f.cant * f.porPaq;
const plural = (n, uno, varios = uno + 's') => `${n} ${n === 1 ? uno : varios}`;

/** Guarda las filas elegidas como compras del negocio, unidas a su gasto. Cierra la hoja abierta. */
export async function pasarAlNegocio(negocio, gasto, van) {
  const prod = id => estado.neg_productos.find(p => p.id === id);
  const cambios = [], deshacer = [], nuevos = new Map(), precios = new Set();
  for (const f of van) {
    let producto_id = f.neg_id;
    if (!producto_id) {
      const clave = f.nombre.toLowerCase();
      if (!nuevos.has(clave)) {
        nuevos.set(clave, nuevoId());
        cambios.push({ tabla: 'neg_productos', datos: { id: nuevos.get(clave), negocio_id: negocio.id, nombre: f.nombre,
          icono: iconoSnack(f.nombre), precio_cent: f.precio, stock_minimo: 3, archivado: 0 } });
      }
      producto_id = nuevos.get(clave);
    } else if (prod(producto_id).precio_cent !== f.precio && !precios.has(producto_id)) {
      precios.add(producto_id);
      cambios.push({ tabla: 'neg_productos', datos: { ...prod(producto_id), precio_cent: f.precio } });
      deshacer.push({ tabla: 'neg_productos', datos: { ...prod(producto_id) } });
    }
    const id = nuevoId();
    cambios.push({ tabla: 'neg_compras', datos: {
      id, negocio_id: negocio.id, fecha: gasto.fecha, producto_id, paquetes: f.porPaq > 1 ? f.cant : 0, unidades: unidades(f),
      costo_cent: f.costo, notas: gasto.descripcion.slice(0, 200), pago: 'casa', transaccion_id: gasto.id, prestamo_id: '',
      origen_id: f.item.producto_id || '',
    } });
    deshacer.push({ tabla: 'neg_compras', datos: { id }, borrar: true });
  }
  for (const id of nuevos.values()) deshacer.push({ tabla: 'neg_productos', datos: { id }, borrar: true });
  const t = estado.transacciones.find(x => x.id === gasto.id);
  if (t && t.negocio_id !== negocio.id) {
    cambios.push({ tabla: 'transacciones', datos: { ...t, negocio_id: negocio.id } });
    deshacer.push({ tabla: 'transacciones', datos: { ...t } });
  }
  ultimoPase = { negocio: negocio.id, n: van.length, unidades: van.reduce((s, f) => s + unidades(f), 0),
    total: van.reduce((s, f) => s + f.costo, 0), nuevos: nuevos.size };
  await guardarJuntos(cambios);
  cerrarHojaYVolver();
  aviso(van.length === 1 ? 'Compra registrada' : `Compra de ${van.length} productos registrada`, {
    accion: 'Deshacer', ms: 10000, alAccion: () => { olvidarPase(); guardarJuntos(deshacer); },
  });
}

/** ¿Se puede pasar sin preguntar nada más? */
export const paseListo = filas => filas.length > 0 && !filas.some(falta);
/** "1 paquete × 12 · vender a S/ 2.00" y "Costo S/ 1.00 c/u · ganas S/ 1.00" */
export function textoPase(f) {
  const soles_ = cent => soles(cent).replace(' ', '\u00a0');   // no se parte en dos líneas
  const cu = f.porPaq ? f.costo / unidades(f) : 0, gana = f.precio - cu;
  return [f.porPaq ? `${f.porPaq === 1 ? plural(unidades(f), 'unidad', 'unidades') : `${plural(f.cant, 'paquete')} × ${f.porPaq}`} · ${f.precio ? `vender a ${soles_(f.precio)}` : 'falta el precio'}` : 'Falta decir cuántas unidades trae',
    cu ? `Costo ${soles_(Math.round(cu))} c/u${f.precio ? ` · ${gana >= 0 ? 'ganas' : 'pierdes'} ${soles_(Math.round(Math.abs(gana)))}` : ''}` : ''];
}

export function abrirPaseBoleta(negocio, gasto) {
  const filas = pendientesDeBoleta(negocio, gasto);
  if (!filas.length) { aviso('Los productos de esa boleta ya están en el negocio.'); return; }
  const catalogo = datosNegocio(estado, negocio.id).productos;
  const productos = catalogo.filter(p => !p.archivado || filas.some(f => f.neg_id === p.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const prod = id => productos.find(p => p.id === id);
  let abierta = -1;
  let precioTocado = false;   // en el formulario abierto

  const resumen = f => {
    if (!f.porPaq) return '<span class="c-ahorro">¿Cuántas unidades trae? Toca para decirlo</span>';
    const cuanto = f.porPaq === 1 ? plural(unidades(f), 'unidad', 'unidades')
      : `${plural(f.cant, 'paquete')} × ${f.porPaq} = ${unidades(f)} u`;
    return `${cuanto} · ${f.precio ? `vender a ${soles(f.precio).replace(' ', '\u00a0')}${f.sugerido ? ' (sugerido)' : ''}` : '<span class="c-ahorro">falta el precio</span>'}`;
  };
  const cuenta = f => {
    if (!(f.cant > 0) || !(f.porPaq > 0) || !f.costo) return '';
    const cu = f.costo / unidades(f);
    const gana = f.precio - cu;
    return `${plural(unidades(f), 'unidad', 'unidades')} · ${soles(Math.round(cu))} c/u${
      f.precio ? ` · ${gana >= 0 ? 'ganas' : 'pierdes'} ${soles(Math.round(Math.abs(gana)))} c/u` : ''}`;
  };
  const deDonde = f => {
    const n = porPaquete(f.item.texto);
    if (n && n === f.porPaq) return `<div class="pase-nota">Las ${n} unidades por paquete salen de <strong>${esc(f.item.texto)}</strong>.</div>`;
    return f.porPaq ? '' : '<div class="pase-nota warn">La boleta no dice cuántas trae. Se pregunta una sola vez.</div>';
  };

  const formHtml = (f, i) => `
    <form class="pase-form" data-form="${i}" novalidate autocomplete="off">
      <div class="pase-cab"><span class="pase-ico" aria-hidden="true">${iconoProductoNeg(prod(f.neg_id) || { nombre: f.nombre, icono: iconoSnack(f.nombre) })}</span>
        <span class="medio"><span class="nom">${esc(f.item.nombre)}</span><span class="sub">En la boleta: ${esc(f.item.texto || '—')}</span></span>
        <strong>${soles(f.item.total_cent)}</strong></div>
      <div class="campo"><label for="pbProd">En ${esc(negocio.nombre)} es</label>
        <select id="pbProd" class="entrada"><option value="">Producto nuevo</option>${productos.map(p => `<option value="${esc(p.id)}" ${p.id === f.neg_id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></div>
      <div class="campo" id="pbNomCampo" ${f.neg_id ? 'hidden' : ''}><label for="pbNom">Nombre para vender</label>
        <input id="pbNom" class="entrada" maxlength="60" value="${esc(f.nombre)}" /></div>
      <div class="dos-col">
        <div class="campo"><label for="pbCant">Paquetes</label><input id="pbCant" class="entrada" inputmode="numeric" value="${f.cant}" /></div>
        <div class="campo"><label for="pbPaq">Unidades por paquete</label><input id="pbPaq" class="entrada" inputmode="numeric" value="${f.porPaq || ''}" placeholder="Ej: 6" /></div>
        <div class="campo"><label for="pbCosto">Costo total</label><input id="pbCosto" class="entrada" inputmode="decimal" value="${centimosATexto(f.costo)}" /></div>
        <div class="campo"><label for="pbPrecio">Vender a</label><input id="pbPrecio" class="entrada" inputmode="decimal" value="${f.precio ? centimosATexto(f.precio) : ''}" placeholder="S/ 0.00" /></div>
      </div>
      ${deDonde(f)}
      <p class="efecto-ajuste" id="pbCuenta" aria-live="polite">${cuenta(f)}</p>
      <p class="msg-error" id="pbErr" role="alert"></p>
      <button type="submit" class="btn btn-primario btn-bloque">Listo</button>
    </form>`;
  const filaHtml = (f, i) => i === abierta ? formHtml(f, i) : `
    <div class="pase-fila${f.marcado ? '' : ' fuera'}">
      <button type="button" class="pase-marca" role="checkbox" aria-checked="${f.marcado}" data-marca="${i}" aria-label="Pasar ${esc(f.nombre)}"><span class="casilla" aria-hidden="true">${icono.check(14)}</span></button>
      <button type="button" class="pase-datos" data-abrir="${i}">
        <span class="medio"><span class="nom">${esc(f.nombre)}${f.neg_id ? '' : '<span class="insignia nuevo">Nuevo</span>'}</span><span class="sub">${resumen(f)}</span></span>
        <strong>${soles(f.costo)}</strong></button>
    </div>`;

  const hoja = abrirHoja({ titulo: 'Pasar la boleta', cuerpo: '', pie: ' ' });
  const $ = s => hoja.querySelector(s);

  function pintar() {
    const van = filas.filter(f => f.marcado);
    const faltan = van.filter(falta).length;
    const suma = van.reduce((s, f) => s + f.costo, 0);
    $('.hoja-cuerpo').innerHTML = `
      <p class="ayuda" style="text-align:left;margin:0">${esc(gasto.descripcion)}. Desmarca lo que es para la casa; toca uno si hay que corregirlo.</p>
      <div class="lista pase">${filas.map(filaHtml).join('')}</div>
      <div class="pase-total"><span>${plural(van.reduce((s, f) => s + unidades(f), 0), 'unidad', 'unidades')} · pagado con la casa</span><strong>${soles(suma)}</strong></div>`;
    $('.hoja-pie').innerHTML = `
      <button type="button" class="btn btn-primario btn-bloque" id="pbTodo" ${!van.length || faltan || abierta >= 0 ? 'disabled' : ''}>${
        !van.length ? 'Marca al menos uno' : faltan ? `Completa ${plural(faltan, 'producto')}`
          : `Agregar ${van.length === 1 ? '' : `los ${van.length} `}a ${esc(negocio.nombre)}`}</button>
      <p class="ayuda">Los que ya tienes suman stock; los “Nuevo” se crean solos. El costo sale de la boleta.</p>`;
    $('#pbTodo').addEventListener('click', guardar);
    if (abierta >= 0) conectarForm(filas[abierta]);
  }

  $('.hoja-cuerpo').addEventListener('click', e => {
    const marca = e.target.closest('[data-marca]'), abrir = e.target.closest('[data-abrir]');
    if (!marca && !abrir) return;
    if (abierta >= 0 && !leerForm()) return;   // no perder lo que se estaba escribiendo
    abierta = -1;
    if (marca) { const f = filas[Number(marca.dataset.marca)]; f.marcado = !f.marcado; }
    if (abrir) { abierta = Number(abrir.dataset.abrir); filas[abierta].marcado = true; }
    pintar();
    if (abrir) $('.pase-form').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  const valores = () => ({
    neg_id: $('#pbProd').value,
    nombre: $('#pbNom').value.trim().replace(/\s+/g, ' '),
    cant: Number($('#pbCant').value.trim()),
    porPaq: Number($('#pbPaq').value.trim()),
    costo: aCentimos($('#pbCosto').value || '') || 0,
    precio: aCentimos($('#pbPrecio').value || '') || 0,
  });

  /** Pasa el formulario abierto a su fila. false si algo está mal (y lo dice). */
  function leerForm() {
    const f = filas[abierta], v = valores(), err = $('#pbErr');
    const entero = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
    const mal = !v.neg_id && !v.nombre ? 'Escribe el nombre para vender.'
      : !v.neg_id && catalogo.some(p => p.nombre.toLowerCase() === v.nombre.toLowerCase()) ? 'Ya tienes un producto con ese nombre: elígelo en la lista.'
      : !entero(v.cant, 10000) ? 'Escribe cuántos paquetes compraste.'
      : !entero(v.porPaq, 1000) || v.cant * v.porPaq > 100000 ? 'Escribe cuántas unidades trae cada paquete (1 si es suelto).'
      : !v.costo ? 'Escribe cuánto costó.'
      : !v.precio ? 'Escribe a cuánto lo vendes (ej. 1.00).' : '';
    if (mal) { err.textContent = mal; err.scrollIntoView({ block: 'nearest' }); return false; }
    Object.assign(f, v, { nombre: v.neg_id ? prod(v.neg_id).nombre : v.nombre, sugerido: !precioTocado });
    return true;
  }

  function conectarForm(f) {
    precioTocado = !!f.precio && !f.sugerido;
    $('#pbPrecio').addEventListener('input', () => { precioTocado = true; });
    $('#pbProd').addEventListener('change', () => {
      const p = prod($('#pbProd').value);
      $('#pbNomCampo').hidden = !!p;
      if (p) { $('#pbPrecio').value = centimosATexto(p.precio_cent); precioTocado = true; }
    });
    $('.pase-form').addEventListener('input', () => {
      const v = valores();
      const bien = Number.isInteger(v.cant) && Number.isInteger(v.porPaq) && v.cant > 0 && v.porPaq > 0;
      if (!precioTocado && bien && v.costo) {
        v.precio = precioSugerido(v.costo / (v.cant * v.porPaq));
        $('#pbPrecio').value = centimosATexto(v.precio);
      }
      $('#pbCuenta').textContent = bien ? cuenta(v) : '';
      $('#pbErr').textContent = '';
    });
    $('.pase-form').addEventListener('submit', e => {
      e.preventDefault();
      if (!leerForm()) return;
      abierta = -1;
      pintar();
    });
  }

  async function guardar() {
    const van = filas.filter(f => f.marcado);
    if (!van.length || van.some(falta)) return;
    $('#pbTodo').disabled = true;
    await pasarAlNegocio(negocio, gasto, van);
  }

  pintar();
}
