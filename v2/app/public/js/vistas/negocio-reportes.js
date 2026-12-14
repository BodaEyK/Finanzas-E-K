/* Reportes de un negocio: cómo va, qué productos convienen,
   qué día se vende más y quiénes compran más. Cálculos en reportes.js. */

import { estado, avisar } from '../estado.js';
import { datosNegocio } from '../negocio.js';
import { reporteNegocio, conclusionProductos, sumarDias, lunesDe } from '../reportes.js';
import { soles, esc, hoyISO, nombreMes, sumarMeses, mesActual, mesCorto } from '../formato.js';
import { icono } from '../iconos.js';
import { rutaNegocio, cabecera, inicial } from './negocio-comun.js';

// Se recuerdan mientras la app está abierta
const ver = { tipo: 'mes', semana: '', orden: 'ganancia', todos: false };
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const fechaCorta = f => `${+f.slice(8, 10)} ${mesCorto(f.slice(0, 7))}`;
const pct = x => `${Math.round(x * 100)}%`;

export function vistaReportes(cont, negocio) {
  const hoy = hoyISO();
  if (!ver.semana) ver.semana = lunesDe(hoy);
  const d = datosNegocio(estado, negocio.id);
  const rep = reporteNegocio(d, ver.tipo, { mes: estado.mes, semana: ver.semana, hoy });
  const { actual: a, previo: p } = rep;

  // Título del período y si se puede avanzar
  const titulo = ver.tipo === 'mes' ? nombreMes(estado.mes).replace(/^./, c => c.toUpperCase())
    : ver.tipo === 'semana' ? `${fechaCorta(rep.rango.desde)} – ${fechaCorta(rep.rango.hasta)}`
      : rep.primera ? `Desde el ${fechaCorta(rep.primera)}` : 'Todo';
  const hayDespues = ver.tipo === 'mes' ? estado.mes < mesActual() : ver.tipo === 'semana' ? ver.semana < lunesDe(hoy) : false;
  const contra = ver.tipo === 'mes' ? `vs ${mesCorto(sumarMeses(estado.mes, -1))}` : 'vs semana anterior';
  const primero = ver.tipo === 'mes' ? 'primer mes registrado' : ver.tipo === 'semana' ? 'primera semana registrada' : 'en total';

  // Comparación con el período anterior (solo si tuvo ventas)
  const cambio = (ahora, antes, formato) => {
    if (!p) return `<span class="sub">${primero}</span>`;
    const dif = ahora - antes;
    if (!dif) return `<span class="sub">igual ${contra}</span>`;
    const sube = dif > 0;
    return `<span class="sub ${sube ? 'sube' : 'baja'}">${sube ? '▲' : '▼'} ${formato(Math.abs(dif))} ${contra}</span>`;
  };
  const porc = (ahora, antes) => antes ? `${Math.round(Math.abs(ahora - antes) / antes * 100)}%` : '';

  const kpis = `
    <div class="rep-kpis">
      <section class="rep-kpi"><span class="etq">Ventas</span><strong>${soles(a.ventas)}</strong>
        ${p ? cambio(a.ventas, p.ventas, () => porc(a.ventas, p.ventas)) : cambio()}</section>
      <section class="rep-kpi"><span class="etq">Ganancia</span><strong class="c-ingreso">${soles(a.ganancia)}</strong>
        <span class="sub neutro">${a.ventas ? 'margen ' + pct(a.margen) : '—'}</span></section>
      <section class="rep-kpi"><span class="etq">Ventas hechas</span><strong>${a.n}</strong>
        ${p ? cambio(a.n, p.n, n => `${n} ${a.n > p.n ? 'más' : 'menos'}`).replace(/ vs [^<]+/, '') : `<span class="sub neutro">en ${a.dias} día${a.dias === 1 ? '' : 's'} con ventas</span>`}</section>
      <section class="rep-kpi"><span class="etq">Ticket promedio</span><strong>${soles(a.ticket)}</strong>
        ${p ? cambio(a.ticket, p.ticket, soles).replace(/ vs [^<]+/, '') : '<span class="sub neutro">por venta</span>'}</section>
    </div>`;

  // Barras (una sola serie): tocar una muestra su valor
  const barras = (datos, resaltar, clase = '') => {
    const max = Math.max(...datos.map(x => x.v), 1);
    return `<div class="rep-barras ${clase}" role="list">${datos.map((x, i) => `
      <button type="button" class="rep-barra${i === resaltar ? ' resaltada' : ''}" role="listitem" aria-label="${esc(x.titulo)}: ${soles(x.v)}">
        <span class="col"><span class="valor">${soles(x.v).replace('.00', '')}</span><span class="relleno" style="height:${x.v ? `max(3px, calc((100% - 18px) * ${(x.v / max).toFixed(4)}))` : 0}"></span></span>
        <span class="etq">${esc(x.etq)}</span>
      </button>`).join('')}</div>`;
  };

  // Ventas por semana
  const sem = rep.semanas;
  const ultima = sem.at(-1), penultima = sem.at(-2);
  let frase = '';
  const enCurso = ultima && ultima.hasta >= hoy;
  if (enCurso) {
    // La semana no ha terminado: no se compara (un lunes siempre saldría "100% menos")
    const quedan = 6 - (new Date(hoy + 'T12:00').getDay() + 6) % 7;
    frase = `Esta semana llevas <b>${soles(ultima.ventas)}</b>${quedan ? `; faltan ${quedan} día${quedan === 1 ? '' : 's'}` : ''}.`;
    if (penultima?.ventas) frase += ` La anterior cerró en <b>${soles(penultima.ventas)}</b>.`;
  } else if (ultima) {
    frase = `La semana del ${fechaCorta(ultima.desde)} vendiste <b>${soles(ultima.ventas)}</b>`;
    if (penultima?.ventas) {
      const r = ultima.ventas / penultima.ventas;
      frase += r >= 1.8 && r < 2.2 ? ', casi el doble que la anterior.' : r >= 2.2 ? ', más del doble que la anterior.'
        : r > 1.05 ? `, un ${Math.round((r - 1) * 100)}% más que la anterior.` : r < 0.95 ? `, un ${Math.round((1 - r) * 100)}% menos que la anterior.` : ', casi igual que la anterior.';
    } else frase += '.';
  }
  const tarjetaSemanas = sem.length ? `
    <section class="card rep-card">
      <div class="rep-tit"><h3>Ventas por semana</h3><span>${sem.length === 6 ? 'últimas 6' : `desde que anotas (${sem.length})`}</span></div>
      ${barras(sem.map(s => ({ v: s.ventas, etq: fechaCorta(s.desde), titulo: `Semana del ${fechaCorta(s.desde)}` })), sem.length - 1)}
      <p class="rep-frase">${frase}</p>
    </section>` : '';

  // Productos
  const orden = { ganancia: (x, y) => y.ganancia - x.ganancia, unidades: (x, y) => y.unidades - x.unidades || y.ganancia - x.ganancia, margen: (x, y) => y.margen - x.margen || y.unidades - x.unidades }[ver.orden];
  const prods = [...rep.productos].sort(orden);
  const maxP = Math.max(...prods.map(x => ver.orden === 'unidades' ? x.unidades : ver.orden === 'margen' ? x.margen : x.ganancia), 1);
  const visibles = ver.todos ? prods : prods.slice(0, 6);
  const filaProd = (x, i) => {
    const valor = ver.orden === 'unidades' ? x.unidades : ver.orden === 'margen' ? x.margen : x.ganancia;
    return `
      <div class="rep-prod">
        <span class="pos">${i + 1}</span>
        <div class="medio">
          <div class="nom"><strong>${esc(x.nombre)}</strong>${x.reponer ? '<span class="pill rojo">Reponer</span>' : ''}</div>
          <div class="pista"><span style="width:${Math.max(0, valor) / maxP * 100}%"></span></div>
          <div class="meta">${x.unidades} vendida${x.unidades === 1 ? '' : 's'}${x.conCosto ? ` · margen ${pct(x.margen)}` : ' · sin costo registrado'}</div>
        </div>
        <strong class="der ${ver.orden === 'ganancia' ? 'c-ingreso' : ''}">${ver.orden === 'unidades' ? x.unidades + ' u.' : ver.orden === 'margen' ? (x.conCosto ? pct(x.margen) : '—') : soles(x.ganancia)}</strong>
      </div>`;
  };
  const conclusion = conclusionProductos(rep.productos);
  const tarjetaProductos = `
    <section class="card rep-card">
      <div class="rep-tit"><h3>Productos</h3><span>${esc(titulo.toLowerCase())}</span></div>
      <div class="segmento" role="radiogroup" aria-label="Ordenar productos">
        ${[['ganancia', 'Ganancia'], ['unidades', 'Unidades'], ['margen', 'Margen']].map(([v, n]) =>
          `<button type="button" role="radio" data-orden="${v}" aria-checked="${ver.orden === v}">${n}</button>`).join('')}
      </div>
      ${prods.length ? visibles.map(filaProd).join('') : '<p class="rep-vacio">No hay ventas en este período.</p>'}
      ${prods.length > 6 ? `<button type="button" class="btn btn-texto rep-mas" id="rTodos">${ver.todos ? 'Ver menos' : `Ver los ${prods.length} productos`}</button>` : ''}
    </section>
    ${conclusion ? `<section class="card rep-nota"><span class="ico ingreso" aria-hidden="true">i</span><p>${conclusion}</p></section>` : ''}`;

  // Por día de la semana (desde 4 semanas con ventas)
  const tarjetaDias = ver.tipo === 'semana' ? '' : rep.diasListos ? (() => {
    const mejor = rep.dias.indexOf(Math.max(...rep.dias));
    return `
      <section class="card rep-card">
        <div class="rep-tit"><h3>Por día de la semana</h3><span>mejor: ${DIAS[mejor].toLowerCase()}</span></div>
        ${barras(rep.dias.map((v, i) => ({ v, etq: DIAS[i], titulo: DIAS[i] })), mejor, 'dias')}
      </section>`;
  })() : `
      <section class="card rep-card rep-espera">
        <div class="rep-tit"><h3>Por día de la semana</h3></div>
        <p>Se necesitan al menos <b>4 semanas</b> de ventas para saber qué día se vende más. Van ${rep.semanasConVentas}.</p>
      </section>`;

  // Mejores clientes y fiado
  const tarjetaClientes = rep.clientes.length ? `
    <section class="card rep-card">
      <div class="rep-tit"><h3>Mejores clientes</h3><span>${esc(titulo.toLowerCase())}</span></div>
      ${rep.clientes.map(c => `
        <a class="rep-cli" href="${rutaNegocio(negocio.id, 'cliente', { c: c.id })}">
          <span class="avatar" aria-hidden="true">${inicial(c.nombre)}</span>
          <span class="medio"><strong>${esc(c.nombre)}</strong><span class="meta">${c.compras} compra${c.compras === 1 ? '' : 's'}</span></span>
          <strong>${soles(c.total)}</strong>
        </a>`).join('')}
      ${negocio.permite_fiado && a.ventas ? `<div class="rep-fiado"><span>Vendido al fiado</span><strong class="c-ahorro">${soles(a.fiado)} · ${pct(a.fiado / a.ventas)}</strong></div>` : ''}
    </section>` : '';

  cont.innerHTML = `
    <div class="col-a">
      ${cabecera(negocio.nombre, rutaNegocio(negocio.id), 'Reportes')}
      <div class="segmento" role="radiogroup" aria-label="Período">
        ${[['semana', 'Semana'], ['mes', 'Mes'], ['todo', 'Todo']].map(([v, n]) =>
          `<button type="button" role="radio" data-tipo="${v}" aria-checked="${ver.tipo === v}">${n}</button>`).join('')}
      </div>
      <div class="rep-periodo">
        ${ver.tipo === 'todo' ? '<span></span>' : `<button type="button" class="btn-icono" data-mover="-1" aria-label="Período anterior">${icono.izq(20)}</button>`}
        <strong>${esc(titulo)}</strong>
        ${ver.tipo === 'todo' ? '<span></span>' : `<button type="button" class="btn-icono" data-mover="1" aria-label="Período siguiente" ${hayDespues ? '' : 'disabled'}>${icono.der(20)}</button>`}
      </div>
      ${kpis}
      ${tarjetaSemanas}
    </div>
    <div class="col-b">
      ${tarjetaProductos}
      ${tarjetaDias}
      ${tarjetaClientes}
    </div>`;

  cont.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tipo) { ver.tipo = b.dataset.tipo; ver.todos = false; return vistaReportes(cont, negocio); }
    if (b.dataset.orden) { ver.orden = b.dataset.orden; return vistaReportes(cont, negocio); }
    if (b.id === 'rTodos') { ver.todos = !ver.todos; return vistaReportes(cont, negocio); }
    if (b.dataset.mover) {
      const n = Number(b.dataset.mover);
      if (ver.tipo === 'mes') {
        estado.mes = sumarMeses(estado.mes, n);
        return avisar();   // igual que las flechas del mes de arriba: repinta todo
      }
      ver.semana = sumarDias(ver.semana, 7 * n);
      return vistaReportes(cont, negocio);
    }
    if (b.classList.contains('rep-barra')) {
      // Tocar una barra muestra su valor (y oculta el de las demás de ese gráfico)
      const activa = b.classList.toggle('activa');
      b.parentElement.querySelectorAll('.rep-barra').forEach(x => { if (x !== b) x.classList.remove('activa'); });
      b.setAttribute('aria-pressed', String(activa));
    }
  };
}
