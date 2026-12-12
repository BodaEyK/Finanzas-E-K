/* Fiados y clientes de un negocio.
   - Fiados: quién te debe (con botón Cobrar), a quién le debes y todos los clientes.
   - Cliente: su saldo, su historial (ventas y ajustes) y anotar ajustes.
   Los ajustes son los de la hoja: abono, le debo (vuelto o adelanto) y le devolví. */

import { datosNegocio, saldosClientes, historialCliente, efectoAjuste } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, fechaCorta, aCentimos, centimosATexto } from '../formato.js';
import { estado, guardarNegocio, borrarNegocio } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { rutaNegocio, cabecera, MEDIOS, TIPOS_AJUSTE, inicial, describirSaldo } from './negocio-comun.js';
import { abrirVenta, iconoProductoNeg } from './venta.js';

/* ---------- Fiados ---------- */
export function vistaFiados(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const saldos = saldosClientes(d);
  const filas = d.clientes.filter(c => !c.archivado).map(c => ({ c, ...(saldos.get(c.id) || { saldo: 0, consumido: 0 }) }));
  const deben = filas.filter(f => f.saldo > 0).sort((a, b) => b.saldo - a.saldo);
  const debo = filas.filter(f => f.saldo < 0).sort((a, b) => a.saldo - b.saldo);
  const todos = [...filas].sort((a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es'));
  const totalDeben = deben.reduce((s, f) => s + f.saldo, 0);
  const totalDebo = -debo.reduce((s, f) => s + f.saldo, 0);

  // Desde cuándo debe: de lo fiado más reciente hacia atrás, hasta cubrir lo que debe hoy
  const desde = id => {
    const debe = saldos.get(id)?.saldo || 0;
    const fiadas = d.ventas.filter(v => v.cliente_id === id && v.fiado_cent > 0).sort((a, b) => b.fecha.localeCompare(a.fecha));
    let suma = 0, fecha = '';
    for (const v of fiadas) { fecha = v.fecha; suma += v.fiado_cent; if (suma >= debe) break; }
    return fecha ? `fiado desde ${fechaCorta(fecha).toLowerCase()}` : '';
  };

  const fila = (f, boton) => `
    <div class="mov fiado-fila">
      <a class="fiado-cli" href="${rutaNegocio(negocio.id, 'cliente', { c: f.c.id })}">
        <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
          <span class="meta" style="display:block">${esc(boton === 'cobrar' ? desde(f.c.id) || 'consumió ' + soles(f.consumido) : 'tiene saldo a favor')}</span></span>
      </a>
      <span class="der fiado-der">
        <span class="monto ${f.saldo > 0 ? 'c-ahorro' : 'c-ingreso'}">${soles(Math.abs(f.saldo))}</span>
        ${boton === 'cobrar'
          ? `<button type="button" class="btn btn-primario btn-chico" data-cobrar="${esc(f.c.id)}">Cobrar</button>`
          : `<button type="button" class="btn btn-secundario btn-chico" data-devolver="${esc(f.c.id)}">Ya le di</button>`}
      </span>
    </div>`;

  cont.innerHTML = `
    <div class="col-a fija">
      ${cabecera(negocio.nombre, rutaNegocio(negocio.id), 'Fiados')}
      <section class="card resumen-fiados">
        <div><span class="etq">Te deben</span><strong class="c-ahorro">${soles(totalDeben)}</strong>
          <span class="meta">${deben.length ? `${deben.length} cliente${deben.length > 1 ? 's' : ''}` : 'Nadie te debe'}</span></div>
        <div><span class="etq">Tú debes</span><strong class="c-ingreso">${soles(totalDebo)}</strong>
          <span class="meta">${debo.length ? 'vueltos y adelantos' : 'Nada pendiente'}</span></div>
      </section>
      <p class="ayuda" style="margin:0 4px">Toca un nombre para ver su historial y anotar un abono, un vuelto que le debes o algo que le devolviste.</p>
    </div>
    <div class="col-b">
      ${deben.length ? `<h3 class="seccion-titulo">Por cobrar</h3><div class="lista">${deben.map(f => fila(f, 'cobrar')).join('')}</div>` : ''}
      ${debo.length ? `<h3 class="seccion-titulo">Les debes</h3><div class="lista">${debo.map(f => fila(f, 'devolver')).join('')}</div>` : ''}
      <div class="dia"><span>Todos los clientes (${todos.length})</span>
        <button type="button" class="btn-texto" id="fNuevoCli">${icono.mas(16)}Nuevo</button></div>
      ${todos.length ? `<div class="lista">${todos.map(f => `
        <a class="mov" href="${rutaNegocio(negocio.id, 'cliente', { c: f.c.id })}">
          <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
          <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
            <span class="meta" style="display:block">${esc(describirSaldo(f.saldo, soles).replace(/^./, x => x.toUpperCase()))}</span></span>
          <span class="der c-muted">${icono.der(18)}</span>
        </a>`).join('')}</div>`
      : `<div class="card vacio">${icono.cuenta(40)}<h3>Sin clientes todavía</h3><p>Se agregan al registrar una venta o con “Nuevo”.</p></div>`}
    </div>`;

  cont.querySelectorAll('[data-cobrar]').forEach(b => b.addEventListener('click', () => abrirAjuste(negocio.id, b.dataset.cobrar, { tipo: 'abono' })));
  cont.querySelectorAll('[data-devolver]').forEach(b => b.addEventListener('click', () => abrirAjuste(negocio.id, b.dataset.devolver, { tipo: 'le_devolvi' })));
  cont.querySelector('#fNuevoCli').addEventListener('click', () => abrirEditarCliente(negocio.id, null));
}

/* ---------- Un cliente ---------- */
export function vistaCliente(cont, negocio, clienteId) {
  const d = datosNegocio(estado, negocio.id);
  const cliente = d.clientes.find(c => c.id === clienteId);
  if (!cliente) {
    cont.innerHTML = `${cabecera('Fiados', rutaNegocio(negocio.id, 'fiados'), 'Cliente')}
      <div class="card vacio">${icono.cuenta(40)}<h3>No encontramos este cliente</h3><p>Puede que se haya borrado desde el otro celular.</p></div>`;
    return;
  }
  const s = saldosClientes(d).get(clienteId) || { saldo: 0, consumido: 0, pagado: 0 };
  const hist = historialCliente(d, clienteId);
  const debe = s.saldo > 0, aFavor = s.saldo < 0;

  const filaHist = h => {
    if (h.tipo === 'venta') {
      const v = h.fila;
      const prod = d.productos.find(p => p.id === v.items[0]?.producto_id);
      const como = [];
      if (v.pagado_cent) como.push(MEDIOS[v.medio] || 'Pagado');
      if (v.saldo_cent) como.push('con su saldo');
      if (v.fiado_cent) como.push('fiado');
      return `
        <button type="button" class="mov" data-venta="${esc(v.id)}">
          <span class="ico" aria-hidden="true">${iconoProductoNeg(prod || { nombre: v.items[0]?.nombre })}</span>
          <span class="izq"><span class="desc" style="display:block">${esc(v.items.map(it => `${it.nombre} × ${it.cantidad}`).join(', '))}</span>
            <span class="meta" style="display:block">${esc(tituloDia(v.fecha))} · ${esc(como.join(' + '))}</span></span>
          <span class="der"><span class="monto">${soles(v.total_cent)}</span></span>
        </button>`;
    }
    const a = h.fila;
    const ef = efectoAjuste(a.tipo, a.monto_cent);
    const ico = a.tipo === 'abono' ? icono.billetera(18) : a.tipo === 'le_debo' ? icono.izq(18) : icono.check(18);
    return `
      <button type="button" class="mov" data-ajuste="${esc(a.id)}">
        <span class="ico ${a.tipo === 'le_devolvi' ? 'neutro' : 'ingreso'}" aria-hidden="true">${ico}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(TIPOS_AJUSTE[a.tipo].nombre)}${a.notas ? ' · ' + esc(a.notas) : ''}</span>
          <span class="meta" style="display:block">${esc(tituloDia(a.fecha))}${a.medio ? ' · ' + esc(MEDIOS[a.medio]) : ''}</span></span>
        <span class="der"><span class="monto ${ef < 0 ? 'c-ingreso' : 'c-balance'}">${ef < 0 ? '−' : '+'} ${soles(a.monto_cent)}</span></span>
      </button>`;
  };

  cont.innerHTML = `
    <div class="col-a fija">
      ${cabecera('Fiados', rutaNegocio(negocio.id, 'fiados'), cliente.nombre,
        `<button type="button" class="btn-icono" id="cEditar" aria-label="Editar cliente">${icono.lapiz(20)}</button>`)}
      <section class="card saldo-cliente ${debe ? 'debe' : aFavor ? 'favor' : ''}">
        <div><span class="etq">${debe ? 'Te debe' : aFavor ? 'Tiene a favor' : 'Está al día'}</span>
          <strong>${soles(Math.abs(s.saldo))}</strong></div>
        <span class="meta">Consumido ${soles(s.consumido)}<br>Pagado ${soles(s.pagado)}</span>
      </section>
      <div class="dos-botones">
        ${debe ? `<button type="button" class="btn btn-primario" id="cCobrar">${icono.billetera(18)}Cobrar</button>`
          : aFavor ? `<button type="button" class="btn btn-primario" id="cDevolver">${icono.check(18)}Ya le di</button>`
          : `<button type="button" class="btn btn-primario" id="cVender">${icono.mas(18)}Nueva venta</button>`}
        <button type="button" class="btn btn-secundario" id="cAjuste">Anotar ajuste</button>
      </div>
      ${cliente.notas ? `<p class="ayuda" style="margin:0 4px">${esc(cliente.notas)}</p>` : ''}
    </div>
    <div class="col-b">
      <h3 class="seccion-titulo">Historial</h3>
      ${hist.length ? `<div class="lista">${hist.map(filaHist).join('')}</div>`
        : `<div class="card vacio">${icono.recibo(40)}<h3>Sin movimientos</h3><p>Sus compras y pagos aparecerán aquí.</p></div>`}
    </div>`;

  cont.querySelector('#cEditar').addEventListener('click', () => abrirEditarCliente(negocio.id, cliente));
  cont.querySelector('#cCobrar')?.addEventListener('click', () => abrirAjuste(negocio.id, clienteId, { tipo: 'abono' }));
  cont.querySelector('#cDevolver')?.addEventListener('click', () => abrirAjuste(negocio.id, clienteId, { tipo: 'le_devolvi' }));
  cont.querySelector('#cVender')?.addEventListener('click', () => abrirVenta(negocio.id, null, { cliente: clienteId }));
  cont.querySelector('#cAjuste').addEventListener('click', () => abrirAjuste(negocio.id, clienteId, { tipo: debe ? 'abono' : 'le_debo' }));
  cont.querySelectorAll('[data-venta]').forEach(b => b.addEventListener('click', () => {
    const v = estado.neg_ventas.find(x => x.id === b.dataset.venta);
    if (v) abrirVenta(negocio.id, v);
  }));
  cont.querySelectorAll('[data-ajuste]').forEach(b => b.addEventListener('click', () => {
    const a = estado.neg_ajustes.find(x => x.id === b.dataset.ajuste);
    if (!a) return;
    // El vuelto que se anotó con una venta se corrige desde la venta
    const venta = a.id.endsWith('-vuelto') ? estado.neg_ventas.find(v => v.id === a.id.slice(0, -7)) : null;
    if (venta) abrirVenta(negocio.id, venta); else abrirAjuste(negocio.id, clienteId, { previo: a });
  }));
}

/* ---------- Anotar o corregir un ajuste (abono / le debo / le devolví) ---------- */
export function abrirAjuste(negocioId, clienteId, { tipo = 'abono', previo = null } = {}) {
  const d = datosNegocio(estado, negocioId);
  const cliente = d.clientes.find(c => c.id === clienteId);
  if (!cliente) return;
  // Saldo sin contar el ajuste que se corrige
  const dSin = previo ? { ...d, ajustes: d.ajustes.filter(a => a.id !== previo.id) } : d;
  const saldo = saldosClientes(dSin).get(clienteId)?.saldo || 0;

  const f = {
    tipo: previo?.tipo || tipo,
    monto: previo?.monto_cent ?? null,
    medio: previo?.medio || 'yape',
    fecha: previo?.fecha || hoyISO(),
    notas: previo?.notas || '',
  };
  // Monto sugerido: todo lo que debe / todo lo que tiene a favor
  const sugerido = t => t === 'abono' ? Math.max(saldo, 0) : t === 'le_devolvi' ? Math.max(-saldo, 0) : 0;
  if (f.monto === null) f.monto = sugerido(f.tipo) || null;

  const titulo = previo ? 'Corregir ajuste' : f.tipo === 'abono' ? `Cobrar a ${cliente.nombre}` : f.tipo === 'le_devolvi' ? `Devolver a ${cliente.nombre}` : `Ajuste de ${cliente.nombre}`;

  abrirHoja({
    titulo,
    cuerpo: `
      <form id="fAju" novalidate>
        <p class="ayuda" style="margin:0 0 12px">Ahora ${esc(describirSaldo(saldo, soles))}.</p>
        <div class="segmento" role="radiogroup" aria-label="Tipo de ajuste">
          ${Object.entries(TIPOS_AJUSTE).map(([v, t]) => `<button type="button" role="radio" data-tipo="${v}" aria-checked="${f.tipo === v}">${t.nombre}</button>`).join('')}
        </div>
        <p class="ayuda" id="aAyuda" style="margin:8px 2px 4px"></p>
        <div class="campo"><label for="aMonto">Monto</label>
          <div class="monto-grande"><span>S/</span><input id="aMonto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${f.monto ? centimosATexto(f.monto) : ''}" /></div></div>
        <div class="campo"><span class="etiqueta" id="aMedioEt">Cómo</span>
          <div class="segmento" role="radiogroup" aria-labelledby="aMedioEt">
            ${Object.entries(MEDIOS).map(([v, n]) => `<button type="button" role="radio" data-medio="${v}" aria-checked="${f.medio === v}">${n}</button>`).join('')}
          </div></div>
        <div class="dos-col">
          <div class="campo"><label for="aFecha">Fecha</label>
            <input id="aFecha" type="date" class="entrada" value="${f.fecha}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="aNotas">Nota (opcional)</label>
            <input id="aNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(f.notas)}" placeholder="Ej: a cuenta del chifle" /></div>
        </div>
        <p class="efecto-ajuste" id="aEfecto" aria-live="polite"></p>
        <p id="aErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `
      <button type="submit" form="fAju" class="btn btn-primario btn-bloque">${previo ? 'Guardar cambios' : 'Guardar'}</button>
      ${previo ? '<button type="button" class="btn btn-texto btn-bloque c-gasto" id="aBorrar">Borrar este ajuste</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const montoActual = () => aCentimos($('#aMonto').value || '') || 0;
      const pintar = () => {
        $('#aAyuda').textContent = TIPOS_AJUSTE[f.tipo].ayuda;
        const despues = saldo + efectoAjuste(f.tipo, montoActual());
        $('#aEfecto').textContent = montoActual() ? `Después ${describirSaldo(despues, soles)}.` : '';
      };
      pintar();
      setTimeout(() => $('#aMonto').focus(), 50);
      hoja.querySelectorAll('[data-tipo]').forEach(b => b.addEventListener('click', () => {
        f.tipo = b.dataset.tipo;
        hoja.querySelectorAll('[data-tipo]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
        if (!previo && sugerido(f.tipo)) $('#aMonto').value = centimosATexto(sugerido(f.tipo));
        pintar();
      }));
      hoja.querySelectorAll('[data-medio]').forEach(b => b.addEventListener('click', () => {
        f.medio = b.dataset.medio;
        hoja.querySelectorAll('[data-medio]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      }));
      $('#aMonto').addEventListener('input', pintar);

      $('#fAju').addEventListener('submit', async e => {
        e.preventDefault();
        const monto = aCentimos($('#aMonto').value || '');
        const fecha = $('#aFecha').value;
        if (!monto || monto <= 0) { $('#aErr').textContent = 'Escribe el monto (ej. 1.50).'; return; }
        if (!fecha || fecha > hoyISO()) { $('#aErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarNegocio('neg_ajustes', {
          ...(previo ? { id: previo.id } : {}),
          negocio_id: negocioId, cliente_id: clienteId, fecha, tipo: f.tipo, monto_cent: monto,
          medio: f.medio, notas: $('#aNotas').value.trim().replace(/\s+/g, ' '),
        });
        cerrarHojaYVolver();
        const despues = saldo + efectoAjuste(f.tipo, monto);
        aviso(`${TIPOS_AJUSTE[f.tipo].nombre} anotado. ${cliente.nombre} ${describirSaldo(despues, soles)}.`, {
          accion: 'Deshacer', ms: 8000,
          alAccion: async () => {
            if (previo) await guardarNegocio('neg_ajustes', previo);
            else await borrarNegocio('neg_ajustes', fila.id);
            aviso('Se deshizo el ajuste');
          },
        });
      });
      $('#aBorrar')?.addEventListener('click', async () => {
        await borrarNegocio('neg_ajustes', previo.id);
        cerrarHojaYVolver();
        aviso('Ajuste borrado', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('neg_ajustes', previo) });
      });
    },
  });
}

/* ---------- Crear o editar un cliente ---------- */
export function abrirEditarCliente(negocioId, cliente) {
  abrirHoja({
    titulo: cliente ? 'Editar cliente' : 'Nuevo cliente',
    cuerpo: `
      <form id="fCli" novalidate>
        <div class="campo"><label for="kNombre">Nombre</label>
          <input id="kNombre" class="entrada" maxlength="60" autocomplete="off" value="${esc(cliente?.nombre || '')}" required /></div>
        <div class="campo"><label for="kNotas">Nota (opcional)</label>
          <input id="kNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(cliente?.notas || '')}" placeholder="Ej: trabaja en la tienda de al lado" /></div>
        ${cliente ? `<label class="opcion"><span><span class="nombre">Ocultar de la lista</span><span class="meta">Ya no aparece al vender. Su historial se conserva.</span></span>
          <input type="checkbox" class="interruptor" id="kArchivar" ${cliente.archivado ? 'checked' : ''} /></label>` : ''}
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fCli" class="btn btn-primario btn-bloque">${cliente ? 'Guardar' : 'Agregar cliente'}</button>`,
    alMontar: hoja => {
      setTimeout(() => hoja.querySelector('#kNombre').focus(), 50);
      hoja.querySelector('#fCli').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = hoja.querySelector('#kNombre').value.trim().replace(/\s+/g, ' ');
        if (!nombre) { hoja.querySelector('#kErr').textContent = 'Escribe el nombre.'; return; }
        const repetido = estado.neg_clientes.some(c => c.negocio_id === negocioId && c.id !== cliente?.id && c.nombre.toLowerCase() === nombre.toLowerCase());
        if (repetido) { hoja.querySelector('#kErr').textContent = 'Ya hay un cliente con ese nombre.'; return; }
        await guardarNegocio('neg_clientes', {
          ...(cliente ? { id: cliente.id } : {}),
          negocio_id: negocioId, nombre, notas: hoja.querySelector('#kNotas').value.trim().replace(/\s+/g, ' '),
          archivado: hoja.querySelector('#kArchivar')?.checked ? 1 : 0,
        });
        cerrarHojaYVolver();
        aviso(cliente ? 'Cliente actualizado' : `${nombre} agregado`);
      });
    },
  });
}
