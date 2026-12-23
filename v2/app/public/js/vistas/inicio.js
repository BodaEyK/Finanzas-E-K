/* Inicio: cómo va el mes de un vistazo */

import { resumenMes, gastoPorCategoria, presupuestoVigente, compararConMesAnterior } from '../calculos.js';
import { soles, solesConSigno, fechaCorta, esc, nombreMes, mesActual, mesCorto, sumarMeses, hoyISO } from '../formato.js';
import { estado, estaPendiente, avisar } from '../estado.js';
import { CATEGORIAS_GASTO, CATEGORIA_AHORRO } from '../categorias.js';
import { abrirHoja, cerrarHojaYVolver } from '../ui.js';
import { textoHora, masNuevo } from '../momento.js';
import { conQue } from '../cuentas.js';
import { viajeDe, nombreRuta } from '../rutas.js';
import { icono, iconoCategoria, iconoMovimiento, chipIcono } from '../iconos.js';
import { abrirRegistro } from './registro.js';
import { esMio, dueno } from '../personas.js';
import { cajaDe, gastoDeCaja, nombreCortoNegocio } from '../negocio.js';
import { abrirMovimiento } from './gasto.js';
import { htmlCuentasInicio, conectarCuentasInicio } from './cuentas.js';
import { htmlRevisarInicio, conectarRevisarInicio } from './por-revisar.js';
import { htmlPasar, conectarPasar } from './persona.js';

const MAX_BARRAS = 5;
const MESES = 6;
let categoriaElegida = null;   // la de "Evolución por categoría" (se recuerda mientras la app esté abierta)

export function vistaInicio(cont) {
  const r = resumenMes(estado.transacciones, estado.mes);

  if (!estado.transacciones.length) {
    cont.innerHTML = `
      <div class="card vacio">
        ${icono.billetera(44)}
        <h3>Empieza a registrar</h3>
        <p>Toca el botón <strong>+</strong> para anotar tu primer gasto o ingreso. Se guarda aunque no tengas señal.</p>
        <button type="button" class="btn btn-primario" data-nuevo>${icono.mas(20)}Nuevo movimiento</button>
      </div>`;
    cont.querySelector('[data-nuevo]').addEventListener('click', () => abrirRegistro());
    return;
  }

  const tasa = r.tasaAhorro === null ? '—' : `${r.tasaAhorro.toFixed(1)}%`;
  const notaTasa = r.ahorro > 0 ? `Incluye ${soles(r.ahorro)} en Ahorro` : (r.ingresos ? 'Del total de ingresos' : 'Sin ingresos este mes');
  const notaSaldo = r.saldoAnterior !== 0 ? `Viene ${soles(r.saldoAnterior)} de meses anteriores` : 'Sin arrastre de meses anteriores';

  /* Gastos por categoría (consumo real: sin Ahorro/Inversión) */
  const cats = gastoPorCategoria(r.txMes, { incluirAhorro: false });
  const top = cats.slice(0, MAX_BARRAS);
  const resto = cats.slice(MAX_BARRAS);
  const maximo = Math.max(1, ...top.map(c => c.cent), resto.reduce((s, c) => s + c.cent, 0));
  const { montos } = presupuestoVigente(estado.presupuestos, estado.mes);

  const barra = (nombre, cent, gris = false) => {
    const pres = montos.get(nombre);
    const sub = pres ? ` <span class="c-muted">/ ${soles(pres)}</span>` : '';
    return `
      <button type="button" class="barra-fila con-ico" ${gris ? 'data-otras' : `data-cat="${esc(nombre)}"`} aria-label="${esc(nombre)}: ${soles(cent)}. Ver detalle">
        ${chipIcono(iconoCategoria(gris ? 'Otros Gastos' : nombre, 18), gris ? 'neutro' : '')}
        <span class="cuerpo">
          <span class="linea"><span>${esc(nombre)}</span><strong>${soles(cent)}${gris ? '' : sub}</strong></span>
          <span class="barra${gris ? ' gris' : pres && cent > pres ? ' excedido' : ''}" style="display:block"><span style="width:${Math.max(2, Math.round(cent / maximo * 100))}%"></span></span>
        </span>
      </button>`;
  };

  const ultimos = [...r.txMes].filter(t => !gastoDeCaja(t, estado.transacciones)).sort(masNuevo).slice(0, 4);
  const esteMes = estado.mes === mesActual();

  cont.innerHTML = `
    <div class="col-a">
    <p class="saludo">${esc(saludo())}</p>

    <section class="card hero saldo" aria-label="Saldo acumulado">
      <div>
        <div class="etiqueta">Saldo acumulado</div>
        <div class="cifra${r.saldo < 0 ? ' neg' : ''}">${soles(r.saldo)}</div>
        <div class="nota">${esc(notaSaldo)}</div>
      </div>
      <div class="hero-cajas">
        <div><span>Ingresos</span><strong class="i">${soles(r.ingresos)}</strong></div>
        <div><span>Gastos</span><strong class="g">${soles(r.gastos)}</strong></div>
      </div>
    </section>

    ${htmlPasar()}
    ${htmlRevisarInicio()}
    ${htmlCuentasInicio()}
    ${avisoMensual()}

    <div class="kpis">
      <section class="kpi"><div class="etiqueta">Balance del mes</div><div class="cifra c-balance">${soles(r.balance)}</div></section>
      <section class="kpi"><div class="etiqueta">Tasa de ahorro</div><div class="cifra c-ahorro">${tasa}</div><div class="nota">${esc(notaTasa)}</div></section>
    </div>

    <section class="card">
      <div class="card-titulo"><h2>Gastos por categoría</h2><a class="enlace" href="#/presupuesto">Presupuesto</a></div>
      ${top.length ? '<p class="ayuda" style="margin:-6px 0 12px">Toca una para ver sus gastos</p>' : ''}
      ${top.length ? `<div class="barras">
        ${top.map(c => barra(c.categoria, c.cent)).join('')}
        ${resto.length ? barra(`Otras ${resto.length} categoría${resto.length > 1 ? 's' : ''}`, resto.reduce((s, c) => s + c.cent, 0), true) : ''}
      </div>` : `<p class="ayuda">Sin gastos en ${esc(nombreMes(estado.mes))}.</p>`}
    </section>

    </div>
    <div class="col-b">
    ${tarjetaIngresosGastos()}
    ${tarjetaEvolucion(cats)}

    <section class="card" style="padding:0">
      <div class="card-titulo" style="padding:16px 16px 0;margin-bottom:4px"><h2>${esteMes ? 'Últimos movimientos' : 'Movimientos del mes'}</h2><a class="enlace" href="#/movimientos">Ver todos</a></div>
      ${ultimos.length ? ultimos.map(filaMovimiento).join('') : `<p class="ayuda" style="padding:0 16px 16px">Sin movimientos en ${esc(nombreMes(estado.mes))}.</p>`}
    </section>
    </div>`;

  conectarRevisarInicio(cont);
  conectarPasar(cont);
  conectarCuentasInicio(cont);
  cont.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
    const t = estado.transacciones.find(x => x.id === b.dataset.id);
    if (t) abrirMovimiento(t);
  }));
  cont.querySelectorAll('.barras [data-cat]').forEach(b => b.addEventListener('click', () => abrirCategoria(b.dataset.cat)));
  cont.querySelector('.barras [data-otras]')?.addEventListener('click', () => abrirOtras(resto));
  // Tocar un mes en los gráficos lleva a ese mes
  cont.querySelectorAll('[data-ir-mes]').forEach(b => b.addEventListener('click', () => {
    if (estado.mes === b.dataset.irMes) return;
    estado.mes = b.dataset.irMes;
    avisar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  cont.querySelector('#evoCat')?.addEventListener('change', e => { categoriaElegida = e.target.value; vistaInicio(cont); });
}

/* ---------- Gráficos ---------- */

const ultimosMeses = () => Array.from({ length: MESES }, (_, i) => sumarMeses(estado.mes, i - MESES + 1));
/** Monto corto para encima de una barra: 650, 1.2k, 12k */
const corto = cent => {
  const s = cent / 100;
  if (s >= 10_000) return `${Math.round(s / 1000)}k`;
  if (s >= 1000) return `${(s / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(s));
};
const alto = (v, max) => (v > 0 ? Math.max(3, Math.round(v / max * 100)) : 0);

/** Ingresos vs gastos de los últimos 6 meses (tocar un mes lleva a ese mes) */
function tarjetaIngresosGastos() {
  const datos = ultimosMeses().map(m => { const r = resumenMes(estado.transacciones, m); return { mes: m, ingresos: r.ingresos, gastos: r.gastos }; });
  if (!datos.some(d => d.ingresos || d.gastos)) return '';
  const max = Math.max(1, ...datos.flatMap(d => [d.ingresos, d.gastos]));
  return `
    <section class="card">
      <div class="card-titulo"><h2>Ingresos vs gastos</h2><span class="ayuda">últimos ${MESES} meses</span></div>
      <div class="leyenda" aria-hidden="true"><span><i class="c-fondo-ingreso"></i>Ingresos</span><span><i class="c-fondo-gasto"></i>Gastos</span></div>
      <div class="columnas" role="list">
        ${datos.map(d => `
          <button type="button" class="columna${d.mes === estado.mes ? ' actual' : ''}" role="listitem" data-ir-mes="${d.mes}"
            aria-label="${esc(nombreMes(d.mes))}: ingresos ${soles(d.ingresos)}, gastos ${soles(d.gastos)}${d.mes === estado.mes ? ' (mes que estás viendo)' : '. Ir a ese mes'}">
            <span class="pila">
              <span class="col ingreso" style="height:${alto(d.ingresos, max)}%"></span>
              <span class="col gasto" style="height:${alto(d.gastos, max)}%"></span>
            </span>
            <span class="mes-et">${mesCorto(d.mes)}</span>
          </button>`).join('')}
      </div>
      ${(() => {
        const d = datos[datos.length - 1];
        const bal = d.ingresos - d.gastos;
        return `<p class="ayuda" style="margin-top:10px">En ${esc(nombreMes(d.mes).split(' ')[0])}: ${soles(d.ingresos)} de ingresos y ${soles(d.gastos)} de gastos · ${bal >= 0 ? 'sobraron' : 'faltaron'} <strong class="${bal >= 0 ? 'c-ingreso' : 'c-gasto'}">${soles(Math.abs(bal))}</strong>.</p>`;
      })()}
    </section>`;
}

/** Cuánto se gastó en una categoría cada mes, con total y promedio */
function tarjetaEvolucion(catsMes) {
  const meses = ultimosMeses();
  const desde = meses[0];
  const usadas = new Set(estado.transacciones.filter(t => t.tipo === 'Gasto' && t.categoria !== CATEGORIA_AHORRO && t.fecha.slice(0, 7) >= desde && t.fecha.slice(0, 7) <= estado.mes).map(t => t.categoria));
  if (!usadas.size) return '';
  const opciones = CATEGORIAS_GASTO.filter(c => usadas.has(c));
  if (!categoriaElegida || !opciones.includes(categoriaElegida)) categoriaElegida = catsMes[0]?.categoria && opciones.includes(catsMes[0].categoria) ? catsMes[0].categoria : opciones[0];
  const datos = meses.map(m => ({ mes: m, cent: estado.transacciones.reduce((s, t) => s + (t.tipo === 'Gasto' && t.categoria === categoriaElegida && t.fecha.startsWith(m) ? t.monto_cent : 0), 0) }));
  const max = Math.max(1, ...datos.map(d => d.cent));
  const total = datos.reduce((s, d) => s + d.cent, 0);
  return `
    <section class="card">
      <div class="card-titulo"><h2>Evolución por categoría</h2><span class="ayuda">últimos ${MESES} meses</span></div>
      <select id="evoCat" class="entrada" aria-label="Categoría" style="margin-bottom:14px">
        ${opciones.map(c => `<option ${c === categoriaElegida ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
      <div class="columnas" role="list">
        ${datos.map(d => `
          <button type="button" class="columna${d.mes === estado.mes ? ' actual' : ''}" role="listitem" data-ir-mes="${d.mes}"
            aria-label="${esc(nombreMes(d.mes))}: ${soles(d.cent)}${d.mes === estado.mes ? ' (mes que estás viendo)' : '. Ir a ese mes'}">
            <span class="valor">${d.cent ? corto(d.cent) : ''}</span>
            <span class="pila"><span class="col unica" style="height:${alto(d.cent, max)}%"></span></span>
            <span class="mes-et">${mesCorto(d.mes)}</span>
          </button>`).join('')}
      </div>
      <p class="ayuda" style="margin-top:10px">${total ? `Total: <strong>${soles(total)}</strong> · Promedio: <strong>${soles(Math.round(total / MESES))}</strong> al mes` : `Sin gastos en ${esc(categoriaElegida)} estos meses.`}</p>
    </section>`;
}

/* ---------- Detalle de una categoría del mes ---------- */
function abrirCategoria(categoria) {
  const txs = resumenMes(estado.transacciones, estado.mes).txMes
    .filter(t => t.tipo === 'Gasto' && t.categoria === categoria)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.actualizado_en.localeCompare(a.actualizado_en));
  const total = txs.reduce((s, t) => s + t.monto_cent, 0);
  const { montos } = presupuestoVigente(estado.presupuestos, estado.mes);
  const pres = montos.get(categoria);
  abrirHoja({
    titulo: categoria,
    cuerpo: `
      <section class="card hero" style="margin:0">
        <div class="etiqueta">Gastado en ${esc(nombreMes(estado.mes))}</div>
        <div class="cifra" style="color:var(--text)">${soles(total)}</div>
        <div class="nota">${txs.length} movimiento${txs.length === 1 ? '' : 's'}${pres ? ` · presupuesto ${soles(pres)} (${total > pres ? `te pasaste ${soles(total - pres)}` : `quedan ${soles(pres - total)}`})` : ''}</div>
      </section>
      <section class="lista">${txs.map(t => filaMovimiento(t)).join('')}</section>`,
    alMontar: hoja => hoja.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => {
      const t = estado.transacciones.find(x => x.id === b.dataset.id);
      if (!t) return;
      cerrarHojaYVolver();
      setTimeout(() => abrirMovimiento(t), 300);
    })),
  });
}

function abrirOtras(resto) {
  abrirHoja({
    titulo: `Otras ${resto.length} categorías`,
    cuerpo: `<section class="lista">${resto.map(c => `
      <button type="button" class="mov" data-cat="${esc(c.categoria)}">
        ${chipIcono(iconoCategoria(c.categoria))}
        <span class="izq"><span class="desc" style="display:block">${esc(c.categoria)}</span></span>
        <span class="der"><span class="monto" style="display:block">${soles(c.cent)}</span></span>
      </button>`).join('')}</section>`,
    alMontar: hoja => hoja.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => {
      cerrarHojaYVolver();
      setTimeout(() => abrirCategoria(b.dataset.cat), 300);
    })),
  });
}

export function filaMovimiento(t, { fecha = true } = {}) {
  const caja = cajaDe(t, estado.transacciones);
  const con = caja ? nombreCortoNegocio(estado.negocios.find(n => n.id === caja.negocio_id), false) : conQue(t, estado.cuentas).corto;
  const viaje = viajeDe(t), ruta = viaje ? nombreRuta(viaje.puntos, estado.lugares) : '';
  const boleta = t.boleta_id && estado.boletas.find(b => b.id === t.boleta_id);
  const meta = [t.categoria, t.evento, con, textoHora(t), boleta && (boleta.hora && boleta.hora === t.hora ? 'de la boleta' : 'con boleta')].filter(Boolean).map(esc).join(' · ');
  return `
    <button type="button" class="mov mov-tx" data-id="${esc(t.id)}">
      ${chipIcono(iconoMovimiento(t), t.tipo === 'Ingreso' ? 'ingreso' : '')}
      <span class="izq">
        <span class="linea"><span class="desc">${esc(t.descripcion)}</span><span class="monto${t.tipo === 'Ingreso' ? ' c-ingreso' : ''}">${solesConSigno(t.monto_cent, t.tipo)}</span></span>
        ${ruta && ruta !== t.descripcion ? `<span class="recorrido">${esc(ruta)}</span>` : ''}
        <span class="linea"><span class="meta completa">${meta}${esMio(t) ? '' : ` <span class="pildora persona">${esc(dueno(t))}</span>`}</span>${estaPendiente('transacciones', t.id) ? '<span class="pend">Pendiente</span>' : fecha ? `<span class="meta dia-tx">${esc(fechaCorta(t.fecha))}</span>` : ''}</span>
      </span>
    </button>`;
}

/* ---------- Saludo ---------- */
function saludo() {
  const h = new Date().getHours();
  const parte = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  const nombre = String(estado.usuario?.nombre || '').trim().split(/\s+/)[0];
  return nombre ? `${parte}, ${nombre}` : parte;
}

/* ---------- Aviso: comparación con el mes anterior ---------- */
function avisoMensual() {
  const c = compararConMesAnterior(estado.transacciones, estado.mes, hoyISO());
  if (!c) return '';
  const mesAntes = nombreMes(c.previo).split(' ')[0];
  const pct = Math.round(Math.abs(c.pct));
  const parecido = pct < 5;
  const tipo = parecido ? 'igual' : c.pct > 0 ? 'sube' : 'baja';
  const titulo = parecido
    ? (c.enCurso ? `Vas gastando parecido a ${mesAntes}` : `Gastaste parecido a ${mesAntes}`)
    : c.enCurso
      ? `Vas gastando ${pct} % ${c.pct > 0 ? 'más' : 'menos'} que a estas alturas de ${mesAntes}`
      : `Gastaste ${pct} % ${c.pct > 0 ? 'más' : 'menos'} que en ${mesAntes}`;
  const detalle = !parecido && c.clave
    ? `${c.pct > 0 ? 'Sobre todo en' : 'Lo que más bajó:'} ${c.clave.categoria}: ${soles(c.clave.ahora)} frente a ${soles(c.clave.antes)}.`
    : `${soles(c.ahora)} frente a ${soles(c.antes)}${c.enCurso ? ' al mismo día' : ''}.`;
  const ico = tipo === 'sube' ? icono.tendenciaSube(20) : tipo === 'baja' ? icono.tendenciaBaja(20) : icono.tendenciaIgual(20);
  return `
    <section class="card aviso-mes ${tipo}" aria-label="Comparación con ${esc(mesAntes)}">
      <span class="ico" aria-hidden="true">${ico}</span>
      <div><p class="t">${esc(titulo)}</p><p class="d">${esc(detalle)}</p></div>
    </section>`;
}
