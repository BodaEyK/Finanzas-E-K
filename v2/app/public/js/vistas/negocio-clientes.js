/* Clientes de un negocio.
   - Clientes: todos, con lo que deben o tienen a favor (botones Cobrar / Ya le di) y filtros.
   - Cliente: su saldo, su historial (ventas y ajustes) y anotar ajustes.
   Los ajustes son los de la hoja: abono, le debo (vuelto o adelanto) y le devolví. */

import { textoHora, conHora } from '../momento.js';
import { datosNegocio, saldosClientes, saldosAl, cuentaCliente, efectoAjuste, pendientePorVenta, textoVuelto } from '../negocio.js';
import { soles, esc, hoyISO, tituloDia, fechaCorta, nombreMes, mesSolo, mesActual, normalizar, aCentimos, centimosATexto } from '../formato.js';
import { estado, guardarNegocio, borrarNegocio } from '../estado.js';
import { icono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { rutaNegocio, cabecera, MEDIOS, TIPOS_AJUSTE, inicial, describirSaldo, hayQueMontar, htmlBuscador, htmlFiltros, conectarFiltros, etiquetaFiado, cuantoTardo, textoCubrio, clientesParecidos, htmlParecidos, textoAgregarCliente, metaCliente, SIN_VUELTO } from './negocio-comun.js';
import { abrirVenta, iconoProductoNeg } from './venta.js';
import { abrirCobroWhatsApp, abrirHistorialWhatsApp, icoWhatsApp, htmlCelular, leerCelular } from './negocio-cobro.js';
import { celularTexto } from '../cobro.js';
import { abrirCobrar } from './negocio-cobrar.js';

/* ---------- Clientes (antes "Fiados") ---------- */
const filtroCli = { texto: '', opcion: 'az' };
const ordenesDe = negocio => negocio.permite_fiado
  ? [['az', 'Todos'], ['deben', 'Deben'], ['favor', 'A favor'], ['recientes', 'Recientes'], ['compras', 'Más compran']]
  : [['az', 'Todos'], ['recientes', 'Recientes'], ['compras', 'Más compran']];

export function vistaFiados(cont, negocio) {
  const clave = 'fiados:' + negocio.id;
  if (!ordenesDe(negocio).some(([v]) => v === filtroCli.opcion)) filtroCli.opcion = 'az';
  if (hayQueMontar(cont, clave)) {
    cont.innerHTML = `
      <div class="col-a fija" data-vista="${esc(clave)}" id="fA"></div>
      <div class="col-b">
        <div class="filtros-caja">
          ${htmlBuscador('fBuscar', 'Buscar cliente', filtroCli.texto)}
          ${htmlFiltros('Mostrar clientes', ordenesDe(negocio), filtroCli.opcion)}
        </div>
        <h3 class="seccion-titulo" id="fTodosTit"></h3>
        <div id="fLista"></div>
      </div>`;
    conectarFiltros(cont, 'fBuscar', filtroCli, () => pintarFiados(cont, negocio));
    cont.addEventListener('click', e => {
      if (e.target.closest('#fNuevoCli')) return abrirEditarCliente(negocio.id, null);
      const w = e.target.closest('[data-wa]');
      if (w) return abrirCobroWhatsApp(negocio.id, w.dataset.wa);
      const b = e.target.closest('[data-cobrar],[data-devolver]');
      if (b?.dataset.cobrar) abrirAjuste(negocio.id, b.dataset.cobrar, { tipo: 'abono' });
      else if (b?.dataset.devolver) abrirAjuste(negocio.id, b.dataset.devolver, { tipo: 'le_devolvi' });
    });
  }
  pintarFiados(cont, negocio);
}

function pintarFiados(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const saldos = saldosClientes(d);
  const op = filtroCli.opcion;
  // Mes actual: cómo está cada quien hoy. Un mes pasado: cómo terminó ese mes ("Todos" siempre es hoy)
  const mes = estado.mes, pasado = mes < mesActual() && op !== 'az';
  const cierre = pasado ? `${mes}-${String(new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0).getDate()).padStart(2, '0')}` : '';
  const alCierre = pasado ? saldosAl(d, cierre) : null;
  // Última compra y cuánto compró cada cliente (para ordenar y mostrar)
  const ultima = new Map(), compras = new Map(), veces = new Map();
  for (const v of d.ventas) {
    if (!v.cliente_id) continue;
    const delMes = v.fecha.startsWith(mes);
    if ((!pasado || delMes) && (ultima.get(v.cliente_id) || '') < v.fecha) ultima.set(v.cliente_id, v.fecha);
    if (!delMes) continue;
    compras.set(v.cliente_id, (compras.get(v.cliente_id) || 0) + v.total_cent);
    veces.set(v.cliente_id, (veces.get(v.cliente_id) || 0) + 1);
  }
  const q = normalizar(filtroCli.texto);
  const coincide = c => !q || normalizar(`${c.nombre} ${c.notas || ''}`).includes(q);
  const filas = d.clientes.filter(c => !c.archivado).map(c => ({ c, ...(saldos.get(c.id) || { saldo: 0, consumido: 0 }), ...alCierre?.get(c.id) }));
  const deben = filas.filter(f => f.saldo > 0);
  const debo = filas.filter(f => f.saldo < 0);
  const totalDeben = deben.reduce((s, f) => s + f.saldo, 0);
  const totalDebo = -debo.reduce((s, f) => s + f.saldo, 0);
  const conSaldos = negocio.permite_fiado || deben.length || debo.length;

  // Si su última compra se llevó lo que tenía a favor, se dice: "Chifles S/ 1.50 − S/ 0.30 que tenía a favor"
  const conFavor = id => {
    const cuenta = cuentaCliente(d, id), x = cuenta.at(-1);
    if (x?.tipo !== 'venta' || !x.conSaldo || x.saldo !== x.efecto - x.conSaldo) return '';
    const que = x.fila.items.length === 1 ? x.fila.items[0].nombre : 'Compra';
    return `${que} ${soles(x.efecto).replace(' ', '\u00a0')} − ${soles(x.conSaldo).replace(' ', '\u00a0')} que tenía a favor`;
  };
  // Desde cuándo debe: de lo fiado más reciente hacia atrás, hasta cubrir lo que debe hoy
  const desde = id => {
    const debe = saldos.get(id)?.saldo || 0;
    const fiadas = d.ventas.filter(v => v.cliente_id === id && v.fiado_cent > 0).sort((a, b) => b.fecha.localeCompare(a.fecha));
    let suma = 0, fecha = '';
    for (const v of fiadas) { fecha = v.fecha; suma += v.fiado_cent; if (suma >= debe) break; }
    return fecha ? `Debe desde ${cuando(fecha)}` : '';
  };

  cont.querySelector('#fA').innerHTML = `
      ${cabecera(negocio.nombre, rutaNegocio(negocio.id), 'Clientes',
        `<button type="button" class="btn btn-primario btn-chico" id="fNuevoCli">${icono.mas(16)}Cliente</button>`)}
      ${conSaldos ? `
      <section class="card resumen-fiados">
        <div><span class="etq">${pasado ? 'Te debían' : 'Te deben hoy'}</span><strong class="c-ahorro">${soles(totalDeben)}</strong>
          <span class="meta">${deben.length ? `${deben.length} cliente${deben.length > 1 ? 's' : ''}` : pasado ? 'Nadie te debía' : 'Nadie te debe'}</span></div>
        <div><span class="etq">${pasado ? 'Tú debías' : 'Tú debes hoy'}</span><strong class="c-ingreso">${soles(totalDebo)}</strong>
          <span class="meta">${debo.length ? 'vueltos y adelantos' : 'Nada pendiente'}</span></div>
      </section>
      <a class="btn btn-secundario btn-bloque" href="${rutaNegocio(negocio.id, 'ajustes')}">${icono.billetera(18)}Ver todos los ajustes</a>
      <p class="ayuda" style="margin:0 4px">Toca un nombre para ver su historial y anotar un abono, un vuelto que le debes o algo que le devolviste.</p>`
      : '<p class="ayuda" style="margin:0 4px">Toca un nombre para ver su historial o editarlo.</p>'}`;

  const az = (a, b) => a.c.nombre.localeCompare(b.c.nombre, 'es');
  let todos = filas.filter(f => coincide(f.c));
  if (op === 'deben') todos = todos.filter(f => f.saldo > 0).sort((a, b) => b.saldo - a.saldo || az(a, b));
  else if (op === 'favor') todos = todos.filter(f => f.saldo < 0).sort((a, b) => a.saldo - b.saldo || az(a, b));
  else if (op === 'compras') todos = todos.filter(f => veces.has(f.c.id)).sort((a, b) => compras.get(b.c.id) - compras.get(a.c.id) || az(a, b));
  else if (pasado) todos = todos.filter(f => ultima.has(f.c.id)).sort((a, b) => ultima.get(b.c.id).localeCompare(ultima.get(a.c.id)) || az(a, b));
  else todos.sort({
    recientes: (a, b) => (ultima.get(b.c.id) || '').localeCompare(ultima.get(a.c.id) || '') || az(a, b),
  }[op] || az);

  const alDia = `al ${Number(cierre.slice(8))} de ${mesSolo(mes)}`;
  const titulos = { compras: `Los que más compraron en ${mesSolo(mes)}`,
    ...(pasado ? { deben: `Debían ${alDia}`, favor: `Tenían a favor ${alDia}`, recientes: `Compraron en ${mesSolo(mes)}` }
      : { deben: 'Te deben hoy', favor: 'Tienen a favor', recientes: 'Compraron hace poco' }) };
  cont.querySelector('#fTodosTit').textContent = q
    ? `Clientes (${todos.length} de ${filas.length})`
    : `${titulos[op] || 'Todos los clientes'} (${todos.length})`;
  cont.querySelector('.filtros-caja').hidden = filas.length < 2;

  const detalle = f => {
    if (pasado) return `Última compra del mes: ${fechaCorta(ultima.get(f.c.id)).toLowerCase()}`;
    // Con saldo, el monto ya está a la derecha: aquí va desde cuándo debe o que tiene a favor
    if (f.saldo > 0) return conFavor(f.c.id) || desde(f.c.id) || `Consumió ${soles(f.consumido)}`;
    if (f.saldo < 0) return 'Tiene saldo a favor';
    return metaCliente(f.c, f.saldo, ultima.get(f.c.id));
  };
  // Con saldo: monto y botón (Cobrar / Ya le di). Al día: flecha.
  const filaCompras = f => `
    <a class="mov" href="${rutaNegocio(negocio.id, 'cliente', { c: f.c.id })}">
      <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
      <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
        <span class="meta" style="display:block">${veces.get(f.c.id)} compra${veces.get(f.c.id) > 1 ? 's' : ''}</span></span>
      <span class="der"><span class="monto">${soles(compras.get(f.c.id))}</span></span>
    </a>`;
  // Un mes pasado: lo que debía (o tenía a favor) entonces, y qué pasó después
  const despues = f => {
    const falta = Math.abs(f.queda), igual = f.queda === f.saldo;
    if (f.saldo > 0) return igual ? 'Todavía lo debe' : falta ? `Pagó una parte · falta ${soles(falta).replace(' ', '\u00a0')}` : `Ya pagó ${cuando(f.cerradoEl)}`;
    return igual ? 'Todavía lo tiene a favor' : falta ? `Usó una parte · quedan ${soles(falta).replace(' ', '\u00a0')}` : `${f.como === 'venta' ? 'Ya lo usó' : 'Ya se lo diste'} ${cuando(f.cerradoEl)}`;
  };
  const filaPasada = f => `
    <div class="mov fiado-fila">
      <a class="fiado-cli" href="${rutaNegocio(negocio.id, 'cliente', { c: f.c.id })}">
        <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
          <span class="meta completa ${!f.queda ? 'c-ingreso' : f.queda !== f.saldo ? 'c-ahorro' : ''}" style="display:block">${esc(despues(f))}</span></span>
      </a>
      <span class="der fiado-der">
        <span class="monto ${f.queda === f.saldo ? (f.saldo > 0 ? 'c-ahorro' : 'c-ingreso') : ''}">${soles(Math.abs(f.saldo))}</span>
        ${!f.queda ? '' : f.saldo > 0
          ? `<button type="button" class="btn btn-primario btn-chico" data-cobrar="${esc(f.c.id)}">Cobrar</button>`
          : `<button type="button" class="btn btn-secundario btn-chico" data-devolver="${esc(f.c.id)}">Ya le di</button>`}
      </span>
    </div>`;
  const fila = f => op === 'compras' ? filaCompras(f) : pasado && op !== 'recientes' ? filaPasada(f) : f.saldo && !pasado ? `
    <div class="mov fiado-fila">
      <a class="fiado-cli" href="${rutaNegocio(negocio.id, 'cliente', { c: f.c.id })}">
        <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
          <span class="meta completa" style="display:block">${esc(detalle(f))}</span></span>
      </a>
      <span class="der fiado-der">
        <span class="monto ${f.saldo > 0 ? 'c-ahorro' : 'c-ingreso'}">${soles(Math.abs(f.saldo))}</span>
        ${f.saldo > 0 && op === 'deben' ? `<button type="button" class="btn-icono btn-wa" data-wa="${esc(f.c.id)}" aria-label="Cobrar a ${esc(f.c.nombre)} por WhatsApp">${icoWhatsApp(18)}</button>` : ''}
        ${f.saldo > 0
          ? `<button type="button" class="btn btn-primario btn-chico" data-cobrar="${esc(f.c.id)}">Cobrar</button>`
          : `<button type="button" class="btn btn-secundario btn-chico" data-devolver="${esc(f.c.id)}">Ya le di</button>`}
      </span>
    </div>` : `
    <a class="mov" href="${rutaNegocio(negocio.id, 'cliente', { c: f.c.id })}">
      <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
      <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
        <span class="meta" style="display:block">${esc(detalle(f))}</span></span>
      <span class="der c-muted">${icono.der(18)}</span>
    </a>`;

  // Con "Todos" y muchos clientes, separa por letra para ubicarse rápido
  const conLetras = op === 'az' && !q && todos.length > 12;
  const letra = f => normalizar(f.c.nombre).charAt(0).toUpperCase() || '#';
  const grupos = [];
  // En "Todos", primero los que deben y los que tienen a favor
  if (op === 'az' && !q && (deben.length || debo.length)) {
    const conSaldo = (g, total, color, fs) => fs.length && grupos.push({ g, total, color, filas: fs.sort((a, b) => Math.abs(b.saldo) - Math.abs(a.saldo) || az(a, b)) });
    conSaldo('TE DEBEN', totalDeben, 'c-ahorro', [...deben]);
    conSaldo('TIENEN A FAVOR', totalDebo, 'c-ingreso', [...debo]);
  }
  const resto = grupos.length ? todos.filter(f => !f.saldo) : todos;
  if (grupos.length && resto.length && !conLetras) grupos.push({ g: 'AL DÍA', filas: [] });
  for (const f of resto) {
    const g = conLetras ? letra(f) : grupos.at(-1)?.g || '';
    if (!grupos.length || grupos.at(-1).g !== g) grupos.push({ g, filas: [] });
    grupos.at(-1).filas.push(f);
  }
  const vacio = q ? ['Nadie con ese nombre', 'Revisa cómo está escrito o búscalo en “Todos”.']
    : op === 'compras' || (pasado && op === 'recientes') ? [`Sin compras en ${mesSolo(mes)}`, 'Cambia de mes para ver otras.']
    : pasado && op === 'deben' ? ['Nadie te debía', `Todos estaban al día ${alDia}.`] : pasado && op === 'favor' ? ['Nadie tenía saldo a favor', `No le debías vuelto a nadie ${alDia}.`]
    : op === 'deben' ? ['Nadie te debe', 'Todos están al día.'] : op === 'favor' ? ['Nadie tiene saldo a favor', 'No le debes vuelto a nadie.']
    : ['Nadie con ese nombre', 'Revisa cómo está escrito o agrégalo con “+ Cliente”.'];
  cont.querySelector('#fLista').innerHTML = !filas.length
    ? `<div class="card vacio">${icono.cuenta(40)}<h3>Sin clientes todavía</h3><p>Se agregan al registrar una venta o con “+ Cliente”.</p></div>`
    : !todos.length
      ? `<div class="card vacio">${icono.buscar(40)}<h3>${vacio[0]}</h3><p>${vacio[1]}</p></div>`
      : grupos.map(({ g, total, color, filas: fs }) => `
        ${total ? `<div class="sm-tit con-total"><span>${g}</span><span class="${color}">${soles(total)}</span></div>` : g ? `<div class="letra" aria-hidden="true">${esc(g)}</div>` : ''}
        <div class="lista">${fs.map(fila).join('')}</div>`).join('');
}

/** "hoy", "ayer" o "el 12 dic" */
const cuando = fecha => { const t = fechaCorta(fecha); return t === 'Hoy' || t === 'Ayer' ? t.toLowerCase() : `el ${t}`; };
/** "hoy", "ayer" o "del 12 dic" */
const delDia = fecha => cuando(fecha).replace(/^el /, 'del ').replace(/^(hoy|ayer)$/, 'de $1');

/* ---------- Ajustes: lo de hoy arriba y el historial debajo ---------- */
const DIAS_USADO = 2;   // un saldo que se acaba de usar se sigue viendo unos días

/** Cómo está hoy un ajuste: { texto, pendiente }. linea: la suya en cuentaCliente. */
function estadoAjuste(linea) {
  if (linea.resta) return { texto: `Aún le debes ${soles(linea.resta)}`, pendiente: true };
  if (linea.tipo === 'le_devolvi') return { texto: 'Ya se lo diste' };
  if (linea.tipo === 'le_debo') return { texto: 'Ya está al día' };
  return { texto: linea.sobro ? 'Ya está usado completo' : 'Ya se descontó de su deuda' };
}
const pildora = ({ texto, pendiente }) => `<span class="pildora ${pendiente ? 'pendiente' : 'bien'}">${esc(texto)}</span>`;

/** Quiénes tienen algo a favor hoy, y los que lo acaban de usar. */
function htmlAFavor(d, total) {
  const desde = new Date(); desde.setDate(desde.getDate() - DIAS_USADO);
  const limite = `${desde.getFullYear()}-${String(desde.getMonth() + 1).padStart(2, '0')}-${String(desde.getDate()).padStart(2, '0')}`;
  const filas = [];
  for (const c of d.clientes) {
    if (c.archivado) continue;
    const pagos = cuentaCliente(d, c.id).filter(x => x.sobro);
    const origen = x => `${x.tipo === 'abono' ? 'Abono' : /adelant/i.test(x.fila.notas || '') ? 'Adelanto' : 'Vuelto'} ${delDia(x.fila.fecha)}`;
    const quedan = pagos.filter(x => x.resta);
    if (quedan.length) {
      filas.push({ c, monto: quedan.reduce((s, x) => s + x.resta, 0), que: quedan.map(origen).join(' + '), estado: { texto: 'Aún le debes', pendiente: true } });
      continue;
    }
    const ultimo = pagos.at(-1), uso = ultimo?.usos.at(-1);
    if (!uso || uso.linea.fila.fecha < limite) continue;
    const dia = fechaCorta(uso.linea.fila.fecha).toLowerCase();
    filas.push({ c, monto: 0,
      que: ultimo.tipo === 'abono' ? `Sobró ${soles(uso.monto)} de su abono ${delDia(ultimo.fila.fecha)}` : `${origen(ultimo)} · ${soles(uso.monto)}`,
      estado: { texto: uso.linea.tipo === 'venta' ? `Ya se usó en ${uso.linea.fila.items[0]?.nombre || 'su compra'} · ${dia}` : `Ya se lo diste · ${dia}` } });
  }
  if (!filas.length) return '';
  filas.sort((a, b) => b.monto - a.monto || a.c.nombre.localeCompare(b.c.nombre, 'es'));
  return `
    <div class="sm-tit con-total"><span>SALDO A FAVOR</span><span class="c-ingreso">${soles(total)}</span></div>
    <div class="lista">${filas.map(f => `
      <a class="mov" href="${rutaNegocio(d.negocio.id, 'cliente', { c: f.c.id })}">
        <span class="avatar" aria-hidden="true">${inicial(f.c.nombre)}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(f.c.nombre)}</span>
          <span class="meta completa" style="display:block">${esc(f.que)}</span>${pildora(f.estado)}</span>
        <span class="der"><span class="monto ${f.monto ? 'c-ingreso' : 'c-muted'}">${soles(f.monto)}</span></span>
      </a>`).join('')}</div>`;
}

const FILTROS_AJUSTE = [['', 'Todos'], ['abono', 'Abonos'], ['le_debo', 'Le debo'], ['le_devolvi', 'Le devolví']];
const filtroAju = { texto: '', opcion: '' };

export function vistaAjustes(cont, negocio) {
  const clave = 'ajustes:' + negocio.id;
  if (hayQueMontar(cont, clave)) {
    cont.innerHTML = `
      <div class="col-a fija" data-vista="${esc(clave)}">
        ${cabecera('Clientes', rutaNegocio(negocio.id, 'fiados'), 'Ajustes')}
        <div id="jResumen"></div>
        <button type="button" class="btn btn-primario btn-bloque" id="jNuevo">${icono.mas(18)}Anotar ajuste</button>
        <details class="card ayuda-ajustes">
          <summary>¿Qué es cada tipo?</summary>
          <p><strong>Abono:</strong> el cliente paga parte (o todo) de lo que debe.</p>
          <p><strong>Le debo:</strong> vuelto pendiente o pago adelantado; queda a favor del cliente.</p>
          <p><strong>Le devolví:</strong> le entregaste un vuelto o saldo que le debías.</p>
          <p class="c-muted">El monto siempre va en positivo; el tipo decide si sube o baja lo que debe.</p>
        </details>
      </div>
      <div class="col-b">
        <h3 class="seccion-titulo" id="jTitulo"></h3>
        <div class="filtros-caja">
          ${htmlBuscador('jBuscar', 'Buscar cliente o nota', filtroAju.texto)}
          ${htmlFiltros('Filtrar por tipo', FILTROS_AJUSTE, filtroAju.opcion)}
        </div>
        <div id="jLista" class="dias"></div>
      </div>`;
    conectarFiltros(cont, 'jBuscar', filtroAju, () => pintarAjustes(cont, negocio));
    cont.querySelector('#jNuevo').addEventListener('click', () => abrirAjuste(negocio.id, null));
    cont.querySelector('#jLista').addEventListener('click', e => {
      const b = e.target.closest('[data-ajuste]');
      const a = b && estado.neg_ajustes.find(x => x.id === b.dataset.ajuste);
      if (!a) return;
      // El vuelto que se anotó con una venta se corrige desde la venta
      const venta = a.id.endsWith('-vuelto') ? estado.neg_ventas.find(v => v.id === a.id.slice(0, -7)) : null;
      if (venta) abrirVenta(negocio.id, venta); else abrirAjuste(negocio.id, a.cliente_id, { previo: a });
    });
  }
  pintarAjustes(cont, negocio);
}

function pintarAjustes(cont, negocio) {
  const d = datosNegocio(estado, negocio.id);
  const mes = estado.mes;
  const nombreDe = id => d.clientes.find(c => c.id === id)?.nombre || 'Cliente borrado';
  const q = normalizar(filtroAju.texto);
  const delMes = d.ajustes.filter(a => a.fecha.slice(0, 7) === mes);
  const lista = delMes
    .filter(a => !filtroAju.opcion || a.tipo === filtroAju.opcion)
    .filter(a => !q || normalizar(`${nombreDe(a.cliente_id)} ${a.notas || ''}`).includes(q))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || ''));

  // Lo de hoy, igual que en Clientes
  const saldos = saldosClientes(d);
  let teDeben = 0, debes = 0;
  for (const c of d.clientes) {
    const x = c.archivado ? 0 : saldos.get(c.id).saldo;
    if (x > 0) teDeben += x; else debes -= x;
  }
  // Cómo está hoy cada ajuste
  const lineas = new Map();
  for (const id of new Set(delMes.map(a => a.cliente_id)))
    for (const x of cuentaCliente(d, id)) if (x.tipo !== 'venta') lineas.set(x.fila.id, x);
  cont.querySelector('#jResumen').innerHTML = `
    <div class="negocio-cifras dos">
      <section class="kpi"><div class="etiqueta">Te deben hoy</div><div class="cifra c-ahorro">${soles(teDeben)}</div></section>
      <section class="kpi"><div class="etiqueta">Debes hoy</div><div class="cifra c-ingreso">${soles(debes)}</div></section>
    </div>
    ${htmlAFavor(d, debes)}`;
  cont.querySelector('#jTitulo').textContent = `Historial de ${nombreMes(mes).toLowerCase()}`;
  cont.querySelector('.filtros-caja').hidden = !delMes.length;

  const caja = cont.querySelector('#jLista');
  if (!lista.length) {
    caja.innerHTML = delMes.length
      ? `<div class="card vacio">${icono.buscar(40)}<h3>Nada coincide</h3><p>Prueba con otro nombre o quita el filtro.</p></div>`
      : `<div class="card vacio">${icono.billetera(40)}<h3>Sin ajustes en ${esc(nombreMes(mes).toLowerCase())}</h3><p>Abonos, vueltos pendientes y devoluciones aparecerán aquí.</p></div>`;
    return;
  }
  const porDia = new Map();
  for (const a of lista) { if (!porDia.has(a.fecha)) porDia.set(a.fecha, []); porDia.get(a.fecha).push(a); }
  caja.innerHTML = [...porDia].map(([fecha, as]) => `
    <div class="dia"><span>${esc(tituloDia(fecha))}</span></div>
    <div class="lista">${as.map(a => {
      return `
      <button type="button" class="mov" data-ajuste="${esc(a.id)}">
        <span class="avatar" aria-hidden="true">${inicial(nombreDe(a.cliente_id))}</span>
        <span class="izq"><span class="desc" style="display:block">${esc(nombreDe(a.cliente_id))}</span>
          <span class="meta completa" style="display:block">${esc(TIPOS_AJUSTE[a.tipo].nombre)}${a.medio && a.tipo !== 'le_debo' ? ' · ' + esc(MEDIOS[a.medio]) : ''}${a.con_cent ? ' · ' + esc(textoVuelto(a, soles)) : ''}${a.notas ? ' · ' + esc(a.notas) : ''}${esc(conHora(a))}</span>
          ${pildora(estadoAjuste(lineas.get(a.id)))}</span>
        <span class="der"><span class="monto">${soles(a.monto_cent)}</span></span>
      </button>`;
    }).join('')}</div>`).join('');
}

/* ---------- Un cliente ---------- */
const filtroHist = { cliente: '', solo: false };

export function vistaCliente(cont, negocio, clienteId) {
  const d = datosNegocio(estado, negocio.id);
  const cliente = d.clientes.find(c => c.id === clienteId);
  if (!cliente) {
    cont.innerHTML = `${cabecera('Clientes', rutaNegocio(negocio.id, 'fiados'), 'Cliente')}
      <div class="card vacio">${icono.cuenta(40)}<h3>No encontramos este cliente</h3><p>Puede que se haya borrado desde el otro celular.</p></div>`;
    return;
  }
  const s = saldosClientes(d).get(clienteId) || { saldo: 0, consumido: 0, pagado: 0 };
  if (filtroHist.cliente !== clienteId) Object.assign(filtroHist, { cliente: clienteId, solo: false });
  const cuenta = cuentaCliente(d, clienteId).reverse();   // lo más nuevo arriba
  const movio = cuenta.filter(h => h.efecto);             // lo pagado en el momento no mueve su cuenta
  const hist = filtroHist.solo ? movio : cuenta;
  const pendiente = pendientePorVenta(d);
  const debe = s.saldo > 0, aFavor = s.saldo < 0;

  // Cada línea: fecha, qué pasó, cuánto movió y cómo quedó su saldo
  const filaHist = h => {
    const v = h.fila;
    const vuelto = textoVuelto(v, soles);
    let que, como, monto, dato, extra = '';
    if (h.tipo === 'venta') {
      const fiado = h.efecto - h.conSaldo, partes = [];
      if (v.pagado_cent) partes.push(h.efecto ? `${soles(v.pagado_cent)} ${esc(MEDIOS[v.medio] || 'pagado')}` : `Pagó con ${esc(MEDIOS[v.medio] || 'otro medio')}`);
      if (h.conSaldo) partes.push(fiado || v.pagado_cent ? `${soles(h.conSaldo)} con su saldo` : 'Con su saldo');
      if (fiado) {
        const falta = v.fiado_cent ? pendiente.get(v.id) : null;
        const algo = falta != null && falta < v.fiado_cent;   // ya dio todo o una parte
        partes.push(algo ? etiquetaFiado(v, falta, soles, h.pagadaEl) : partes.length ? 'fiado' : 'Fiado');
        if (falta === 0) extra = cuantoTardo(v, h.pagadaEl);
      }
      que = v.items.map(it => `${it.nombre} × ${it.cantidad}`).join(', ');
      como = partes.join(' + ');
      monto = h.efecto ? `+ ${soles(h.efecto)}` : soles(v.total_cent);
      dato = `data-venta="${esc(v.id)}"`;
    } else {
      que = h.tipo !== 'abono' ? TIPOS_AJUSTE[h.tipo].nombre : h.saldo > 0 ? 'Pagó una parte' : 'Pagó su deuda';
      como = [h.tipo !== 'le_debo' && v.medio ? MEDIOS[v.medio] : '', v.notas].filter(Boolean).map(esc).join(' · ');
      monto = `${h.efecto < 0 ? '−' : '+'} ${soles(v.monto_cent)}`;
      if (h.tipo === 'abono') extra = textoCubrio(h.cubrio, soles);
      dato = `data-ajuste="${esc(v.id)}"`;
    }
    const num = soles(Math.abs(h.saldo)).replace('S/ ', '');
    return `
      <button type="button" class="hist" ${dato}>
        <span class="f">${esc(fechaCorta(v.fecha))}</span>
        <span class="q"><strong>${esc(que)}</strong>${vuelto ? `<span>${esc(vuelto)}</span>` : ''}${como || textoHora(v) ? `<span>${[como, esc(textoHora(v))].filter(Boolean).join(' · ')}</span>` : ''}${extra ? `<span>${esc(extra)}</span>` : ''}</span>
        <span class="m"><strong>${monto}</strong>
          <span class="${h.saldo > 0 ? 'c-ahorro' : h.saldo < 0 ? 'c-ingreso' : ''}">${h.saldo > 0 ? `Debe ${num}` : h.saldo < 0 ? `A favor ${num}` : 'Al día'}</span></span>
      </button>`;
  };

  cont.innerHTML = `
    <div class="col-a fija">
      ${cabecera('Clientes', rutaNegocio(negocio.id, 'fiados'), cliente.nombre,
        `<button type="button" class="btn-icono" id="cEditar" aria-label="Editar cliente">${icono.lapiz(20)}</button>`)}
      <section class="card saldo-cliente ${debe ? 'debe' : aFavor ? 'favor' : ''}">
        <div><span class="etq">${debe ? 'Te debe' : aFavor ? 'Tiene a favor' : 'Está al día'}</span>
          <strong>${soles(Math.abs(s.saldo))}</strong></div>
        <span class="meta">Consumido ${soles(s.consumido)}<br>Pagado ${soles(s.pagado)}${cliente.telefono ? `<br>📱 ${esc(celularTexto(cliente.telefono))}` : ''}</span>
      </section>
      <div class="dos-botones">
        ${debe ? `<button type="button" class="btn btn-primario" id="cCobrar">${icono.billetera(18)}Cobrar</button>
          <button type="button" class="btn btn-wa-claro" id="cWhatsApp">${icoWhatsApp(18)}WhatsApp</button>`
          : `${aFavor ? `<button type="button" class="btn btn-primario" id="cDevolver">${icono.check(18)}Ya le di</button>`
          : `<button type="button" class="btn btn-primario" id="cVender">${icono.mas(18)}Nueva venta</button>`}
        <button type="button" class="btn btn-secundario" id="cAjuste">Anotar ajuste</button>`}
      </div>
      ${debe ? '<button type="button" class="btn btn-texto" id="cAjuste" style="align-self:center">Anotar ajuste</button>' : ''}
      ${cliente.notas ? `<p class="ayuda" style="margin:0 4px">${esc(cliente.notas)}</p>` : ''}
    </div>
    <div class="col-b">
      <h3 class="seccion-titulo">Historial</h3>
      ${movio.length && movio.length < cuenta.length ? `
        <div class="chips" role="radiogroup" aria-label="Qué mostrar">
          <button type="button" class="chip" role="radio" data-solo="" aria-checked="${!filtroHist.solo}">Todo</button>
          <button type="button" class="chip" role="radio" data-solo="1" aria-checked="${filtroHist.solo}">Fiados y abonos</button>
        </div>` : ''}
      ${hist.length ? `<div class="lista">${hist.map(filaHist).join('')}</div>
        ${movio.length ? `<button type="button" class="btn btn-secundario btn-bloque" id="cEnviar">${icoWhatsApp(18)}Enviar historial</button>` : ''}`
        : `<div class="card vacio">${icono.recibo(40)}<h3>Sin movimientos</h3><p>Sus compras y pagos aparecerán aquí.</p></div>`}
    </div>`;

  cont.querySelectorAll('[data-solo]').forEach(b => b.addEventListener('click', () => {
    filtroHist.solo = !!b.dataset.solo;
    vistaCliente(cont, negocio, clienteId);
  }));
  cont.querySelector('#cEnviar')?.addEventListener('click', () => abrirHistorialWhatsApp(negocio.id, clienteId));
  cont.querySelector('#cEditar').addEventListener('click', () => abrirEditarCliente(negocio.id, cliente));
  cont.querySelector('#cCobrar')?.addEventListener('click', () => abrirAjuste(negocio.id, clienteId, { tipo: 'abono' }));
  cont.querySelector('#cWhatsApp')?.addEventListener('click', () => abrirCobroWhatsApp(negocio.id, clienteId));
  cont.querySelector('#cDevolver')?.addEventListener('click', () => abrirAjuste(negocio.id, clienteId, { tipo: 'le_devolvi' }));
  cont.querySelector('#cVender')?.addEventListener('click', () => abrirVenta(negocio.id, null, { cliente: clienteId }));
  cont.querySelector('#cAjuste').addEventListener('click', () => abrirAjuste(negocio.id, clienteId, { tipo: debe ? 'abono' : 'le_debo', elegirTipo: true }));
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
export function abrirAjuste(negocioId, clienteId, { tipo = 'abono', previo = null, monto = null, medio = 'yape', fecha = hoyISO(), alGuardar = null, elegirTipo = false } = {}) {
  const d = datosNegocio(estado, negocioId);
  // Sin cliente (desde la lista de ajustes) se elige en el formulario
  if (clienteId && !d.clientes.some(c => c.id === clienteId)) return;
  // Cobrar (o corregir un cobro) lo que debe: con cuánto pagó y su vuelto. elegirTipo: "Anotar ajuste"
  if (clienteId && !elegirTipo && (previo?.tipo || tipo) === 'abono') {
    const sin = previo ? { ...d, ajustes: d.ajustes.filter(a => a.id !== previo.id) } : d;
    if ((saldosClientes(sin).get(clienteId)?.saldo || 0) > 0) { abrirCobrar(negocioId, clienteId, { previo, monto, medio, fecha, alGuardar }); return; }
  }
  const elegir = !clienteId;
  let cli = clienteId || '';
  const clientes = d.clientes.filter(c => !c.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  // Saldo sin contar el ajuste que se corrige
  const dSin = previo ? { ...d, ajustes: d.ajustes.filter(a => a.id !== previo.id) } : d;
  const saldosSin = saldosClientes(dSin);
  const saldoDe = () => (cli && saldosSin.get(cli)?.saldo) || 0;
  const nombreCli = () => d.clientes.find(c => c.id === cli)?.nombre || '';

  const f = {
    tipo: previo?.tipo || tipo,
    monto: previo?.monto_cent ?? monto,
    medio: previo?.medio || medio,
    fecha: previo?.fecha || fecha,
    notas: previo?.notas || '',
  };
  // Monto sugerido: todo lo que debe / todo lo que tiene a favor
  const sugerido = t => t === 'abono' ? Math.max(saldoDe(), 0) : t === 'le_devolvi' ? Math.max(-saldoDe(), 0) : 0;
  if (f.monto === null) f.monto = sugerido(f.tipo) || null;

  const titulo = previo ? 'Corregir ajuste' : elegir ? 'Anotar ajuste'
    : f.tipo === 'abono' ? `Cobrar a ${nombreCli()}` : f.tipo === 'le_devolvi' ? `Devolver a ${nombreCli()}` : `Ajuste de ${nombreCli()}`;

  abrirHoja({
    titulo,
    cuerpo: `
      <form id="fAju" novalidate>
        ${elegir ? `<div class="campo"><label for="aCli">Cliente</label>
          <select id="aCli" class="entrada"><option value="">Elige el cliente</option>
            ${clientes.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select></div>` : ''}
        <p class="ayuda" id="aAhora" style="margin:0 0 12px"></p>
        <div class="segmento" role="radiogroup" aria-label="Tipo de ajuste">
          ${Object.entries(TIPOS_AJUSTE).map(([v, t]) => `<button type="button" role="radio" data-tipo="${v}" aria-checked="${f.tipo === v}">${t.nombre}</button>`).join('')}
        </div>
        <p class="ayuda" id="aAyuda" style="margin:8px 2px 4px"></p>
        <div class="campo"><label for="aMonto">Monto</label>
          <div class="monto-grande"><span>S/</span><input id="aMonto" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${f.monto ? centimosATexto(f.monto) : ''}" /></div></div>
        <div class="campo"><span class="etiqueta" id="aMedioEt">¿Cómo pagó?</span>
          <div class="segmento" role="radiogroup" aria-labelledby="aMedioEt">
            ${Object.entries(MEDIOS).map(([v, n]) => `<button type="button" role="radio" data-medio="${v}" aria-checked="${f.medio === v}">${n}</button>`).join('')}
          </div></div>
        <div class="dos-col">
          <div class="campo"><label for="aFecha">Fecha</label>
            <input id="aFecha" type="date" class="entrada" value="${f.fecha}" max="${hoyISO()}" /></div>
          <div class="campo"><label for="aNotas">Nota (opcional)</label>
            <input id="aNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(f.notas)}" placeholder="Ej: a cuenta del chifle" /></div>
        </div>
        <p class="nota-medio" id="aNotaMedio" hidden>El vuelto no se decide aquí: cuando se lo des, anota <strong>“Le devolví”</strong> (o toca “Ya le di”) y eliges si fue en efectivo o Yape.</p>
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
        // Qué significa el medio en cada tipo: por dónde entró o salió esa plata
        $('#aMedioEt').textContent = { abono: '¿Cómo pagó?', le_debo: '¿Cómo te dio la plata de más?', le_devolvi: '¿Cómo se lo diste?' }[f.tipo];
        $('#aNotaMedio').hidden = f.tipo !== 'le_debo';
        $('#aAhora').textContent = cli ? `${nombreCli()} ${describirSaldo(saldoDe(), soles)}.` : '';
        const despues = saldoDe() + efectoAjuste(f.tipo, montoActual());
        $('#aEfecto').textContent = cli && montoActual() ? `Después ${describirSaldo(despues, soles)}.` : '';
      };
      pintar();
      if (!elegir) setTimeout(() => $('#aMonto').focus(), 50);
      $('#aCli')?.addEventListener('change', e => {
        cli = e.target.value;
        if (!previo && sugerido(f.tipo)) $('#aMonto').value = centimosATexto(sugerido(f.tipo));
        pintar();
      });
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
        if (!cli) { $('#aErr').textContent = 'Elige el cliente.'; return; }
        if (!monto || monto <= 0) { $('#aErr').textContent = 'Escribe el monto (ej. 1.50).'; return; }
        if (!fecha || fecha > hoyISO()) { $('#aErr').textContent = 'Revisa la fecha.'; return; }
        const fila = await guardarNegocio('neg_ajustes', {
          ...(previo ? { id: previo.id } : {}),
          negocio_id: negocioId, cliente_id: cli, fecha, tipo: f.tipo, monto_cent: monto,
          // Aquí solo va el monto: el vuelto se anota en Cobrar
          con_cent: 0, vuelto_cent: 0, vuelto_medio: '',
          medio: f.medio, notas: $('#aNotas').value.trim().replace(/\s+/g, ' '),
        });
        // alGuardar(fila) puede devolver cómo deshacer todo junto
        const atras = await alGuardar?.(fila);
        cerrarHojaYVolver();
        const despues = saldoDe() + efectoAjuste(f.tipo, monto);
        aviso(`${TIPOS_AJUSTE[f.tipo].nombre} anotado. ${nombreCli()} ${describirSaldo(despues, soles)}.`, {
          accion: 'Deshacer', ms: 8000,
          alAccion: async () => {
            if (atras) await atras();
            else if (previo) await guardarNegocio('neg_ajustes', { ...SIN_VUELTO, ...previo });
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
  // Para el texto predictivo: estado de cada cliente (saldo y última compra)
  const d = datosNegocio(estado, negocioId);
  const saldos = saldosClientes(d);
  const ultima = new Map();
  for (const v of d.ventas) if (v.cliente_id && (ultima.get(v.cliente_id) || '') < v.fecha) ultima.set(v.cliente_id, v.fecha);
  const meta = c => metaCliente(c, saldos.get(c.id)?.saldo || 0, ultima.get(c.id));
  let hallado = { exacto: null, parecidos: [] };

  abrirHoja({
    titulo: cliente ? 'Editar cliente' : 'Nuevo cliente',
    cuerpo: `
      <form id="fCli" novalidate>
        <div class="campo"><label for="kNombre">Nombre</label>
          <input id="kNombre" class="entrada" maxlength="60" autocomplete="off" value="${esc(cliente?.nombre || '')}" required /></div>
        <div id="kParecidos" aria-live="polite"></div>
        ${htmlCelular('kTel', 'Celular (opcional)', cliente?.telefono)}
        <p class="ayuda" style="margin:-8px 2px 14px">9 dígitos. Solo se usa para abrir WhatsApp.</p>
        <div class="campo"><label for="kNotas">Nota (opcional)</label>
          <input id="kNotas" class="entrada" maxlength="200" autocomplete="off" value="${esc(cliente?.notas || '')}" placeholder="Ej: trabaja en la tienda de al lado" /></div>
        ${cliente ? `<label class="opcion"><span><span class="nombre">Ocultar de la lista</span><span class="meta">Ya no aparece al vender. Su historial se conserva.</span></span>
          <input type="checkbox" class="interruptor" id="kArchivar" ${cliente.archivado ? 'checked' : ''} /></label>` : ''}
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fCli" class="btn btn-primario btn-bloque" id="kGuardar">${cliente ? 'Guardar' : 'Agregar cliente'}</button>`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      setTimeout(() => $('#kNombre').focus(), 50);

      // Ir a un cliente que ya existe (si estaba oculto, vuelve a la lista)
      const irA = async c => {
        if (c.archivado) await guardarNegocio('neg_clientes', { id: c.id, archivado: 0 });
        cerrarHojaYVolver();
        setTimeout(() => { location.hash = rutaNegocio(negocioId, 'cliente', { c: c.id }); }, 250);
        if (c.archivado) aviso(`${c.nombre} vuelve a la lista`);
      };
      const revisar = () => {
        const nombre = $('#kNombre').value;
        hallado = clientesParecidos(nombre, d.clientes, cliente?.id);
        // Al editar solo importa no repetir un nombre exacto
        $('#kParecidos').innerHTML = cliente ? '' : htmlParecidos(hallado, meta);
        $('#kGuardar').textContent = cliente ? 'Guardar' : textoAgregarCliente(hallado, nombre, 'Agregar cliente');
        $('#kErr').textContent = '';
      };
      if (!cliente) {
        $('#kNombre').addEventListener('input', revisar);
        $('#kParecidos').addEventListener('click', e => {
          const b = e.target.closest('[data-elegir]');
          const c = b && d.clientes.find(x => x.id === b.dataset.elegir);
          if (c) irA(c);
        });
      }

      $('#fCli').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = $('#kNombre').value.trim().replace(/\s+/g, ' ');
        if (!nombre) { $('#kErr').textContent = 'Escribe el nombre.'; return; }
        const telefono = leerCelular($('#kTel'));
        if (telefono === null) { $('#kErr').textContent = 'El celular debe tener 9 dígitos y empezar con 9.'; return; }
        hallado = clientesParecidos(nombre, d.clientes, cliente?.id);
        if (hallado.exacto) {
          if (!cliente) return irA(hallado.exacto);
          $('#kErr').textContent = hallado.exacto.archivado ? 'Ya hay un cliente oculto con ese nombre.' : 'Ya hay un cliente con ese nombre.';
          return;
        }
        await guardarNegocio('neg_clientes', {
          ...(cliente ? { id: cliente.id } : {}),
          negocio_id: negocioId, nombre, telefono, notas: $('#kNotas').value.trim().replace(/\s+/g, ' '),
          archivado: $('#kArchivar')?.checked ? 1 : 0,
        });
        cerrarHojaYVolver();
        aviso(cliente ? 'Cliente actualizado' : `${nombre} agregado`);
      });
    },
  });
}
