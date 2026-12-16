/* ============================================================
   Qué no cuadra: compara el stock de la app con lo que hay en la mano.
   También pide contar los productos del mismo precio: si uno sobra y otro
   falta, quizá una venta se anotó con el producto equivocado.
   ============================================================ */

import { estado, guardarJuntos } from '../estado.js';
import { datosNegocio, stockPorProducto } from '../negocio.js';
import { esc, hoyISO } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { iconoProductoNeg } from './venta.js';
import { buscarVentas } from './negocio-ver.js';

const debe = n => n === 1 || n === -1 ? `Debería quedar ${n}` : `Deberían quedar ${n}`;

/** alTerminar: después de corregir el stock (ej. volver a la venta que se estaba haciendo). */
export function abrirCuadre(negocio, productoId, { alTerminar } = {}) {
  const d = datosNegocio(estado, negocio.id), stock = stockPorProducto(d);
  const producto = d.productos.find(p => p.id === productoId);
  if (!producto) return;
  const de = p => stock.get(p.id) || { comprado: 0, vendido: 0, ajustado: 0, stock: 0, costo: 0 };
  const f = de(producto);
  const iguales = d.productos.filter(p => p.id !== producto.id && !p.archivado && p.precio_cent === producto.precio_cent && de(p).comprado > 0)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  abrirHoja({
    titulo: 'Qué no cuadra',
    cuerpo: `
      <form id="fCuadre" class="cu-form" novalidate autocomplete="off">
        <p class="sm-tit">${esc(producto.nombre)}</p>
        <div class="cuenta-bloque">
          <div><span>Compraste</span><span>${f.comprado}</span></div>
          <div><span>Vendiste</span><span>${f.vendido}</span></div>
          ${f.ajustado ? `<div><span>Ajustes de stock</span><span>${f.ajustado > 0 ? '+ ' : '− '}${Math.abs(f.ajustado)}</span></div>` : ''}
          <div class="fin"><span>Debería quedar</span><span>${f.stock}</span></div>
        </div>
        <div class="campo"><label for="cuHay">¿Cuántas tienes en la mano?</label>
          <input id="cuHay" class="entrada" inputmode="numeric" maxlength="5" data-cuenta="${esc(producto.id)}" /></div>
        ${iguales.length ? `
          <p class="sm-tit">Cuenta también los del mismo precio</p>
          <div class="lista">${iguales.map(p => `
            <label class="mov cu-fila"><span class="ico" aria-hidden="true">${iconoProductoNeg(p)}</span>
              <span class="izq"><span class="desc" style="display:block">${esc(p.nombre)}</span><span class="meta" style="display:block">${debe(de(p).stock)}</span></span>
              <span class="cu-hay">Hay <input class="entrada" inputmode="numeric" maxlength="5" data-cuenta="${esc(p.id)}" aria-label="Cuántos ${esc(p.nombre)} hay" /></span></label>`).join('')}</div>` : ''}
        <div id="cuRes" aria-live="polite"></div>
        <button type="button" class="btn btn-borde btn-bloque" id="cuVentas">Ver las ventas de ${esc(producto.nombre)}</button>
      </form>`,
    pie: `<button type="submit" form="fCuadre" class="btn btn-primario btn-bloque" id="cuGuardar" disabled>Corregir el stock</button>
      <p class="ayuda">Corregir el stock no cambia la plata de la caja.</p>`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      /** Lo contado que no coincide: [{ p, dif }]. null si algún número no sirve. */
      const diferencias = () => {
        const xs = [];
        for (const i of hoja.querySelectorAll('[data-cuenta]')) {
          const t = i.value.trim();
          if (!t) continue;
          if (!/^\d{1,5}$/.test(t)) return null;
          const p = [producto, ...iguales].find(x => x.id === i.dataset.cuenta);
          xs.push({ p, dif: Number(t) - de(p).stock });
        }
        return xs;
      };
      const pintar = () => {
        const xs = diferencias(), suyo = xs?.find(x => x.p === producto), malos = xs?.filter(x => x.dif) || [];
        hoja.querySelectorAll('.cu-fila input').forEach(i => {
          const x = xs?.find(y => y.p.id === i.dataset.cuenta);
          i.closest('.cu-hay').className = `cu-hay${x ? (x.dif ? ' c-ahorro' : ' c-ingreso') : ''}`;
        });
        $('#cuGuardar').disabled = !malos.length;
        let texto = '', bien = false;
        if (!xs) texto = 'Escribe solo números enteros.';
        else if (suyo) {
          const otro = suyo.dif && malos.find(x => x !== suyo && Math.sign(x.dif) === -Math.sign(suyo.dif));
          const sobra = x => `${x.dif > 0 ? 'sobra' : 'falta'}${Math.abs(x.dif) === 1 ? '' : 'n'} ${Math.abs(x.dif)} ${esc(x.p.nombre)}`;
          const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);
          if (!suyo.dif) { texto = malos.length ? `${esc(producto.nombre)} cuadra, pero ${malos.map(sobra).join(' y ')}.` : 'Cuadra con la app: no hay nada que corregir.'; bien = !malos.length; }
          else if (otro) texto = `${mayus(sobra(suyo))} y ${sobra(otro)}: quizá una venta se anotó con el producto equivocado.`;
          else texto = suyo.dif > 0
            ? `${mayus(sobra(suyo))}: quizá una compra trajo de más o una venta se anotó sin entregarse.`
            : `${mayus(sobra(suyo))}: quizá una venta no se anotó o el producto se perdió.`;
        }
        $('#cuRes').innerHTML = texto ? `<div class="aviso ${bien ? 'bien' : 'warn'}">${texto}</div>` : '';
      };
      hoja.addEventListener('input', pintar);
      setTimeout(() => $('#cuHay').focus(), 280);
      $('#cuVentas').addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(() => buscarVentas(negocio.id, producto.nombre), 300); });
      $('#fCuadre').addEventListener('submit', async e => {
        e.preventDefault();
        const malos = (diferencias() || []).filter(x => x.dif);
        if (!malos.length) return;
        $('#cuGuardar').disabled = true;
        try {
          const filas = await guardarJuntos(malos.map(({ p, dif }) => ({ tabla: 'neg_inventario', datos: {
            negocio_id: negocio.id, producto_id: p.id, fecha: hoyISO(), tipo: 'conteo', cantidad: dif,
            costo_cent: dif < 0 ? Math.round(-dif * de(p).costo) : 0, motivo: '', notas: '',
          } })));
          cerrarHojaYVolver();
          aviso(malos.map(({ p, dif }) => `${p.nombre}: quedan ${de(p).stock + dif}`).join(' · '), { accion: 'Deshacer', ms: 8000,
            alAccion: () => guardarJuntos(filas.map(x => ({ tabla: 'neg_inventario', datos: { id: x.id }, borrar: true }))) });
          if (alTerminar) setTimeout(alTerminar, 300);
        } catch (err) {
          console.error(err);
          aviso('No se pudo guardar. Inténtalo de nuevo.');
          $('#cuGuardar').disabled = false;
        }
      });
    },
  });
}
