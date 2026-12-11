/* Detalle de un producto: precio, frecuencia, dónde está más barato y sus nombres en boletas */

import { detalleProducto, pareceProducto } from '../calculos.js';
import { CATEGORIAS_GASTO } from '../categorias.js';
import { soles, esc, nombreMes, mesCorto, sumarMeses, cantidadTexto, fechaCorta, normalizar } from '../formato.js';
import { estado, guardarProducto, unirProductos, vincularProducto } from '../estado.js';
import { abrirHoja, aviso } from '../ui.js';
import { icono } from '../iconos.js';

const MESES_GRAFICO = 6;

export function abrirProducto(id) {
  let hoja;

  const cuerpo = html => { const c = hoja.querySelector('.hoja-cuerpo'); c.innerHTML = html; c.scrollTop = 0; };
  const pie = html => { const p = hoja.querySelector('.hoja-pie'); p.innerHTML = html; p.hidden = !html; };

  function vistaDetalle() {
    const p = estado.productos.find(x => x.id === id);
    if (!p) { cuerpo('<p class="ayuda">Este producto ya no existe.</p>'); pie(''); return; }
    hoja.querySelector('#hoja-titulo').textContent = p.nombre;

    const meses = Array.from({ length: MESES_GRAFICO }, (_, i) => sumarMeses(estado.mes, i - MESES_GRAFICO + 1));
    const d = detalleProducto(estado.boletas, id, estado.mes, meses, estado.transacciones, estado.productos);
    if (!d) {
      cuerpo(`<p class="ayuda">Todavía no hay compras de este producto.</p>${sinBoletaHtml(p)}${aliasHtml(p)}`);
      pie('');
      montarAlias(p);
      montarSinBoleta(p);
      return;
    }

    const unidadTxt = d.unidad === 'u' ? '' : ` / ${d.unidad}`;
    const cambio = d.cambioPct === null || Math.abs(d.cambioPct) < 0.5
      ? '<span class="c-muted">Sin cambios</span>'
      : `<span class="${d.cambioPct > 0 ? 'c-gasto' : 'c-ingreso'}">${d.cambioPct > 0 ? '+' : ''}${d.cambioPct.toFixed(0)}% desde ${esc(nombreMes(d.desdeMes).split(' ')[0])}</span>`;
    const porVez = d.unidad === 'u'
      ? `unas ${Math.round(d.porCompra) || 1} por vez`
      : `unos ${cantidadTexto(d.porCompra, d.unidad)} por vez`;

    cuerpo(`
      <div class="chips" style="margin-top:-4px">
        <span class="chip" style="height:30px;cursor:default">${esc(p.categoria)}</span>
      </div>

      <div class="kpis">
        <section class="kpi"><div class="etiqueta">En ${esc(nombreMes(estado.mes).split(' ')[0])}</div><div class="cifra">${soles(d.mesTotal)}</div>
          <div class="nota">${d.mesCantidad ? esc(cantidadTexto(d.mesCantidad, d.unidad)) + (d.unidad === 'u' ? (d.mesCantidad === 1 ? ' unidad' : ' unidades') : '') : 'Sin compras este mes'}</div></section>
        <section class="kpi"><div class="etiqueta">Precio actual</div><div class="cifra">${d.precioActual === null ? '—' : soles(d.precioActual)}<span class="c-muted" style="font-size:13px">${d.precioActual === null ? '' : unidadTxt}</span></div>
          <div class="nota">${d.precioActual === null ? '<span class="c-muted">Pon la cantidad para saberlo</span>' : cambio}</div></section>
        <section class="kpi"><div class="etiqueta">Lo compran</div><div class="cifra" style="font-size:17px">${d.cadaDias ? `Cada ${d.cadaDias} día${d.cadaDias > 1 ? 's' : ''}` : 'Una vez'}</div>
          <div class="nota">${esc(porVez)}</div></section>
        <section class="kpi"><div class="etiqueta">Última compra</div><div class="cifra" style="font-size:17px">${esc(fechaCorta(d.ultima.fecha))}</div>
          <div class="nota">${esc(d.ultima.tienda || 'Sin boleta')}</div></section>
      </div>

      <section class="card">
        <div class="card-titulo"><h2>Precio por ${d.unidad === 'u' ? 'unidad' : d.unidad} · últimos ${MESES_GRAFICO} meses</h2></div>
        ${grafico(d.serie)}
      </section>

      ${d.dondeComprar.length ? `<section class="card" style="padding:0">
        <div class="card-titulo" style="padding:16px 16px 0;margin-bottom:4px"><h2>Dónde está más barato</h2></div>
        ${d.dondeComprar.map((t, i) => `
          <div class="mov" style="cursor:default;min-height:52px">
            <span class="izq"><span class="desc" style="display:block">${esc(t.tienda)}</span><span class="meta" style="display:block">${esc(fechaCorta(t.fecha))}</span></span>
            <span class="der" style="display:flex;align-items:center;gap:8px">
              ${i === 0 && d.dondeComprar.length > 1 ? '<span class="etiqueta-estado ok">Más barato</span>' : ''}
              <span class="monto">${soles(t.precio)}</span></span>
          </div>`).join('')}
        <p class="ayuda" style="padding:8px 16px 14px">Precio de la última compra en cada tienda.</p>
      </section>` : ''}

      ${sinBoletaHtml(p)}
      ${aliasHtml(p)}`);

    pie(`<button type="button" class="btn btn-secundario btn-bloque" id="pEditar">${icono.lapiz(18)}Cambiar nombre o categoría</button>`);
    hoja.querySelector('#pEditar').addEventListener('click', () => vistaEditar(p));
    montarAlias(p);
    montarSinBoleta(p);
  }

  /* Gastos registrados a mano (sin boleta): los vinculados y los que parecen este producto */
  function sinBoleta(p) {
    const gastos = estado.transacciones.filter(t => t.tipo === 'Gasto' && !t.boleta_id)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    return {
      vinculados: gastos.filter(t => t.producto_id === p.id),
      parecidos: gastos.filter(t => !t.producto_id && pareceProducto(t.descripcion, p)),
    };
  }
  function sinBoletaHtml(p) {
    const { vinculados, parecidos } = sinBoleta(p);
    if (!vinculados.length && !parecidos.length) return '';
    const fila = (t, accion) => `
      <div class="mov" style="cursor:default;min-height:52px">
        <span class="izq"><span class="desc" style="display:block">${esc(t.descripcion)}</span><span class="meta" style="display:block">${esc(fechaCorta(t.fecha))}${t.cantidad > 0 ? ` · ${esc(cantidadTexto(t.cantidad, 'u'))} unid.` : ''}</span></span>
        <span class="der" style="display:flex;align-items:center;gap:8px"><span class="monto">${soles(t.monto_cent)}</span>${accion}</span>
      </div>`;
    return `
      <section class="card" style="padding:0">
        <div class="card-titulo" style="padding:16px 16px 0;margin-bottom:4px"><h2>Compras sin boleta</h2></div>
        ${parecidos.length ? `
          <p class="ayuda" style="padding:0 16px 8px">${parecidos.length === 1 ? 'Este gasto parece' : `Estos ${parecidos.length} gastos parecen`} ser este producto. Vincúlalos para que cuenten aquí.</p>
          ${parecidos.map(t => fila(t, `<button type="button" class="btn btn-secundario btn-chico" data-vincular="${esc(t.id)}">Vincular</button>`)).join('')}
          ${parecidos.length > 1 ? `<div style="padding:10px 16px 14px"><button type="button" class="btn btn-primario btn-bloque" id="pVincularTodos">${icono.check(18)}Vincular los ${parecidos.length}</button></div>` : ''}` : ''}
        ${vinculados.length ? `
          <p class="ayuda" style="padding:${parecidos.length ? '8px' : '0'} 16px 8px">Ya cuentan en este producto:</p>
          ${vinculados.map(t => fila(t, `<button type="button" class="btn-icono" data-desvincular="${esc(t.id)}" aria-label="Quitar ${esc(t.descripcion)} de este producto">${icono.cerrar(18)}</button>`)).join('')}
          <div style="height:6px"></div>` : ''}
      </section>`;
  }
  function montarSinBoleta(p) {
    const ids = sinBoleta(p).parecidos.map(t => t.id);
    hoja.querySelectorAll('[data-vincular]').forEach(b => b.addEventListener('click', async () => {
      await vincularProducto([b.dataset.vincular], p.id);
      aviso('Gasto vinculado'); vistaDetalle();
    }));
    hoja.querySelector('#pVincularTodos')?.addEventListener('click', async () => {
      const n = await vincularProducto(ids, p.id);
      aviso(`${n} gastos vinculados`, { accion: 'Deshacer', ms: 8000, alAccion: async () => { await vincularProducto(ids, ''); vistaDetalle(); } });
      vistaDetalle();
    });
    hoja.querySelectorAll('[data-desvincular]').forEach(b => b.addEventListener('click', async () => {
      const tid = b.dataset.desvincular;
      await vincularProducto([tid], '');
      aviso('Gasto quitado de este producto', { accion: 'Deshacer', ms: 8000, alAccion: async () => { await vincularProducto([tid], p.id); vistaDetalle(); } });
      vistaDetalle();
    }));
  }

  function aliasHtml(p) {
    return `
      <section class="card">
        <div class="card-titulo"><h2>En las boletas aparece como</h2></div>
        <div class="alias">${(p.alias || []).length ? p.alias.map(a => `<code class="codigo">${esc(a)}</code>`).join('') : '<span class="ayuda">Aún sin otros nombres</span>'}</div>
        <button type="button" class="btn-texto" id="pUnir" style="padding:0;margin-top:6px">${icono.mas(18)} Unir otro producto</button>
        <p class="ayuda">Si el mismo producto quedó con dos nombres, únelos para ver un solo historial.</p>
      </section>`;
  }
  function montarAlias(p) {
    hoja.querySelector('#pUnir')?.addEventListener('click', () => vistaUnir(p));
  }

  function vistaEditar(p) {
    hoja.querySelector('#hoja-titulo').textContent = 'Editar producto';
    cuerpo(`
      <form id="fProd" novalidate autocomplete="off">
        <div class="campo"><label for="pNombre">Nombre</label>
          <input id="pNombre" class="entrada" maxlength="80" value="${esc(p.nombre)}" /></div>
        <div class="campo"><label for="pCat">Categoría</label>
          <select id="pCat" class="entrada">${CATEGORIAS_GASTO.map(c => `<option ${c === p.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          <p class="ayuda">Se usará en las próximas boletas. Las ya guardadas no cambian.</p></div>
        <div id="pErr" class="error-campo" aria-live="polite"></div>
      </form>`);
    pie(`<button type="submit" form="fProd" class="btn btn-primario btn-bloque">Guardar</button>
         <button type="button" class="btn-texto" id="pVolver">Volver</button>`);
    hoja.querySelector('#pVolver').addEventListener('click', vistaDetalle);
    hoja.querySelector('#fProd').addEventListener('submit', async e => {
      e.preventDefault();
      const nombre = hoja.querySelector('#pNombre').value.trim();
      if (!nombre) { hoja.querySelector('#pErr').textContent = 'Escribe un nombre'; return; }
      const otro = estado.productos.find(x => x.id !== p.id && normalizar(x.nombre) === normalizar(nombre));
      if (otro) { hoja.querySelector('#pErr').textContent = `Ya existe "${otro.nombre}". Si es el mismo, usa "Unir otro producto".`; return; }
      await guardarProducto(p.id, { nombre, categoria: hoja.querySelector('#pCat').value });
      aviso('Producto actualizado');
      vistaDetalle();
    });
  }

  function vistaUnir(p) {
    hoja.querySelector('#hoja-titulo').textContent = 'Unir con…';
    const otros = estado.productos.filter(x => x.id !== p.id).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    cuerpo(`
      <p class="ayuda">Elige el producto que en realidad es <strong>${esc(p.nombre)}</strong>. Sus compras y nombres pasarán a este.</p>
      <div class="buscador">${icono.buscar(18)}<input id="uBuscar" class="entrada" type="search" placeholder="Buscar producto" aria-label="Buscar producto" /></div>
      <section class="lista" id="uLista"></section>`);
    pie(`<button type="button" class="btn-texto" id="uVolver">Volver</button>`);
    hoja.querySelector('#uVolver').addEventListener('click', vistaDetalle);
    const pintar = () => {
      const q = normalizar(hoja.querySelector('#uBuscar').value);
      const xs = otros.filter(x => !q || normalizar(`${x.nombre} ${(x.alias || []).join(' ')}`).includes(q)).slice(0, 50);
      hoja.querySelector('#uLista').innerHTML = xs.map(x => `
        <button type="button" class="mov" data-unir="${esc(x.id)}">
          <span class="izq"><span class="desc" style="display:block">${esc(x.nombre)}</span><span class="meta" style="display:block">${esc((x.alias || []).join(' · ') || x.categoria)}</span></span>
        </button>`).join('') || '<p class="ayuda" style="padding:16px">No hay otros productos.</p>';
      hoja.querySelectorAll('[data-unir]').forEach(b => b.addEventListener('click', async () => {
        const otro = estado.productos.find(x => x.id === b.dataset.unir);
        if (!otro) return;
        await unirProductos(p.id, otro.id);
        aviso(`"${otro.nombre}" se unió a "${p.nombre}"`);
        vistaDetalle();
      }));
    };
    hoja.querySelector('#uBuscar').addEventListener('input', pintar);
    pintar();
  }

  hoja = abrirHoja({ titulo: '', cuerpo: '', pie: ' ', alMontar: h => { hoja = h; vistaDetalle(); } });
}

/* Gráfico de línea simple (SVG): precio por mes */
function grafico(serie) {
  const con = serie.filter(s => s.precio !== null);
  if (con.length < 2) {
    return `<p class="ayuda">Hace falta comprarlo en al menos dos meses distintos para ver la evolución del precio.</p>`;
  }
  const W = 320, H = 140, IZQ = 44, DER = 10, ARR = 12, ABA = 24;
  const min = Math.min(...con.map(s => s.precio)), max = Math.max(...con.map(s => s.precio));
  const rango = max - min || Math.max(1, max * 0.1);
  const x = i => IZQ + (i * (W - IZQ - DER)) / (serie.length - 1);
  const y = v => ARR + (1 - (v - min) / rango) * (H - ARR - ABA);
  const puntos = serie.map((s, i) => (s.precio === null ? null : [x(i), y(s.precio), s])).filter(Boolean);
  const linea = puntos.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const etiqueta = v => (v / 100).toFixed(2);
  return `
    <svg viewBox="0 0 ${W} ${H}" class="grafico" role="img"
      aria-label="Precio por mes: ${serie.map(s => `${mesCorto(s.mes)} ${s.precio === null ? 'sin compras' : soles(s.precio)}`).join(', ')}">
      <line x1="${IZQ}" x2="${W - DER}" y1="${y(max)}" y2="${y(max)}" class="guia" />
      <line x1="${IZQ}" x2="${W - DER}" y1="${y(min)}" y2="${y(min)}" class="guia" />
      <text x="${IZQ - 8}" y="${y(max) + 4}" text-anchor="end">${etiqueta(max)}</text>
      ${max !== min ? `<text x="${IZQ - 8}" y="${y(min) + 4}" text-anchor="end">${etiqueta(min)}</text>` : ''}
      <path d="${linea}" class="trazo" />
      ${puntos.map(([px, py], i) => `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${i === puntos.length - 1 ? 4.5 : 3.5}" class="${i === puntos.length - 1 ? 'punto ultimo' : 'punto'}" />`).join('')}
      ${serie.map((s, i) => `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="${s.precio === null ? 'tenue' : ''}">${mesCorto(s.mes)}</text>`).join('')}
    </svg>`;
}
