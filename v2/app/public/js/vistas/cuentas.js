/* ============================================================
   Cuentas y tarjetas: cuánto hay en cada una, sus movimientos con el
   saldo después de cada uno, y comprobar el saldo real.
   Los dos ven todas; cada persona corrige solo las suyas (y las de
   quien todavía no usa la app, si las anota por ella: personas.js).
   ============================================================ */

import { estado, guardarNegocio, guardarJuntos } from '../estado.js';
import { movimientosCuenta, saldoCuenta, mesDeCuenta, comprobacion, nombreCorto, tienePlin, tarjetaDeCuenta, madreDe, canalDe } from '../cuentas.js';
import { conHora, horaDeIso } from '../momento.js';
import { misCuentas } from '../revisar.js';
import { puedeCompartir } from '../compartir.js';
import { soles, aCentimos, centimosATexto, hoyISO, mesActual, mesSolo, fechaCorta, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { htmlPlastico, miniPlastico, logoCuenta, logoLetra, colorCuenta, logoApp } from './plastico.js';
import { tarjetasActivas, ordenarCuentas } from './pago-campo.js';
import { abrirAgregar, abrirEditarCuenta } from './vincular.js';
import { abrirRegistro } from './registro.js';
import { abrirMovimiento as abrirGastoOIngreso } from './gasto.js';
import { cuentaDe } from './tarjeta.js';
import { otras, esMio, esDe, dueno, nombreCuenta, misPersonas } from '../personas.js';
import { yapeActual, datosNegocio, cajaNegocio, nombreCortoNegocio } from '../negocio.js';
import { rutaNegocio } from './negocio-comun.js';
import { abrirPersona, htmlPasar, conectarPasar } from './persona.js';

const PRIMEROS = 40;
const CLAVE_NOTA = 'cuentas-nota-vista';
let filtro = 'mias';            // 'mias' · 'todas' · id de la otra persona
let mostrados = PRIMEROS, abierta = '';

const activas = () => ordenarCuentas(estado.cuentas.filter(c => !c.archivado));
const puedo = c => c.creado_por === estado.usuario?.email;   // corregirla: quien la anota
/** "Cuenta Interbank", "Yape"… como la llama su dueño; "Yape de Ana" si la anotas por ella. */
const corta = c => c.persona_id ? nombreCuenta(c) : nombreCorto(c, activas().filter(x => !x.persona_id && x.creado_por === c.creado_por));
export const nombreDeCuenta = c => corta(c);
/** Para qué sirve una cuenta de banco, en una línea ('' si no es de pagar ni alcancía). */
const paraQue = (c, cuentas) => madreDe(c, cuentas) ? 'Ahorro guardado · no paga directo'
  : c.tarjeta ? `Para pagar · ${tienePlin(c) ? 'Plin y débito' : 'débito'}` : '';
const conSigno = cent => `${cent < 0 ? '− ' : ''}${soles(Math.abs(cent))}`;
const masMenos = cent => `${cent < 0 ? '−' : '+'} ${soles(Math.abs(cent))}`;
const numero = cent => `${cent < 0 ? '− ' : ''}${soles(Math.abs(cent)).replace(/^S\/\s*/, '')}`;
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
const diaMes = iso => `${Number(iso.slice(8))} de ${mesSolo(iso.slice(0, 7))}`;
const rutaCuenta = c => `#/cuentas?c=${encodeURIComponent(c.id)}`;

/** Cuenta de pagar (azul), alcancía (cerdito) u otra. */
const logoUso = c => madreDe(c, estado.cuentas) ? logoCuenta(c) : `<span class="logo-l ${c.tarjeta ? 'azul' : 'arena'}" aria-hidden="true">${icono.billetera(19)}</span>`;

/* ---------- Inicio ---------- */
export function htmlCuentasInicio() {
  if (estado.mes !== mesActual()) return '';
  const mias = ordenarCuentas(misCuentas());
  const tarjetas = tarjetasActivas().map(t => {
    const { deuda } = cuentaDe(t);
    return `
      <a class="card cta-fila" href="#/tarjeta">${miniPlastico(t)}
        <span class="izq"><span class="t">${esc(t.nombre)}</span><span class="d">${deuda > 0 ? `Debes ${soles(deuda)}` : 'Nada por pagar'}</span></span>
        <span class="enlace">Ver</span></a>`;
  }).join('');
  if (!mias.length) return `
    <a class="card cta-fila" href="#/cuentas"><span class="logo-l claro" aria-hidden="true">${icono.billetera(19)}</span>
      <span class="izq"><span class="t">Mis cuentas</span><span class="d">Cuánto tienes en Yape, débito y efectivo</span></span>
      <span class="enlace">Empezar</span></a>${tarjetas}`;
  const xs = mias.map(c => ({ c, saldo: saldoCuenta(c, estado) }));
  // Con alcancía, las cuentas de banco van en lista: la de pagar, lo guardado y las otras
  const lista = mias.some(c => madreDe(c, mias)) ? xs.filter(x => x.c.clase === 'banco') : [], grilla = xs.filter(x => !lista.includes(x));
  const puesto = c => madreDe(c, mias) ? 1 : c.tarjeta ? 0 : 2;
  lista.sort((a, b) => puesto(a.c) - puesto(b.c));
  let vista = false;
  try { vista = !!localStorage.getItem(CLAVE_NOTA); } catch { /* sin almacenamiento */ }
  return `
    <section class="card cta-inicio" aria-label="En mis cuentas">
      <div class="cta-cab"><div><p class="et">En mis cuentas</p><p class="total">${conSigno(xs.reduce((s, x) => s + x.saldo, 0))}</p></div><a class="enlace" href="#/cuentas">Ver</a></div>
      ${lista.length ? `<div class="cta-lista">${lista.map(({ c, saldo }) => `
        <a href="${rutaCuenta(c)}">${logoUso(c)}<span class="izq"><span class="t">${esc(corta(c))}</span><span class="d">${esc(paraQue(c, mias) || 'Otras cuentas')}</span></span><strong>${conSigno(saldo)}</strong></a>`).join('')}</div>` : ''}
      <div class="cta-grilla">${grilla.map(({ c, saldo }) => `
        <a href="${rutaCuenta(c)}"><span class="n"><i style="background:${colorCuenta(c)}"></i>${esc(corta(c))}</span><strong>${numero(saldo)}</strong></a>`).join('')}</div>
    </section>${tarjetas}
    ${vista ? '' : `<div class="aviso bien cta-nota">El <strong>saldo acumulado</strong> no cambia: es ingresos menos gastos desde que usas la app. <strong>En mis cuentas</strong> es la plata que hay hoy en cada una.
      <button type="button" class="btn-texto" data-nota-vista>Entendido</button></div>`}`;
}
export function conectarCuentasInicio(cont) {
  cont.querySelector('[data-nota-vista]')?.addEventListener('click', e => {
    try { localStorage.setItem(CLAVE_NOTA, '1'); } catch { /* sin almacenamiento */ }
    e.target.closest('.aviso').remove();
  });
}

/* ---------- Lista ---------- */
export function vistaCuentas(cont) {
  const id = new URLSearchParams(location.hash.split('?')[1] || '').get('c');
  const una = id && estado.cuentas.find(x => x.id === id);
  if (una) {
    if (abierta !== id) { abierta = id; mostrados = PRIMEROS; }
    vistaCuenta(cont, una);
    return;
  }
  abierta = '';
  const otros = otras(), otra = otros.find(o => o.id === filtro) || null;   // otra: la persona que se está viendo
  if (filtro !== 'mias' && filtro !== 'todas' && !otra) filtro = 'mias';
  const anoto = !!otra?.persona && misPersonas().includes(otra.persona);       // sus cuentas las lleva este usuario
  const conUsuario = otros.filter(o => !o.persona);
  const deEsta = x => filtro === 'todas' || (otra ? esDe(x, otra) : esMio(x));
  const cuentas = activas().filter(deEsta), tarjetas = tarjetasActivas().filter(deEsta);
  const total = cuentas.reduce((s, x) => s + saldoCuenta(x, estado), 0);
  const chip = (v, n) => `<button type="button" class="chip" role="radio" data-filtro="${esc(v)}" aria-checked="${filtro === v}">${esc(n)}</button>`;
  const de = x => filtro === 'todas' && !esMio(x) && !x.persona_id ? `${dueno(x)} · ` : '';

  const fila = x => {
    const comp = comprobacion(x);
    const que = x.persona_id ? (puedo(x) ? 'Lo anotas tú' : 'Lo anota otra persona') : x.clase === 'efectivo' ? 'Lo que tienes en la mano' : paraQue(x, cuentas) || (tarjetaDeCuenta(x, cuentas) ? 'Tu ahorro, aparte' : '');
    const sub = que || (comp.vigente ? comp.texto : 'Solo cuenta');
    return `
      <a class="mov" href="${rutaCuenta(x)}">${logoCuenta(x)}
        <span class="izq"><span class="desc" style="display:block">${esc(corta(x))}</span><span class="meta completa" style="display:block">${esc(de(x) + sub)}</span>
          ${comp.vigente ? '' : `<span class="pildora pendiente">${esc(comp.texto)}</span>`}</span>
        <span class="der"><span class="monto">${conSigno(saldoCuenta(x, estado))}</span></span></a>`;
  };
  // Cada tarjeta de débito, con las cuentas que tiene dentro
  const conTarjeta = cuentas.filter(x => x.tarjeta), sueltas = cuentas.filter(x => !x.tarjeta && !tarjetaDeCuenta(x, cuentas));
  const bloqueTarjeta = c => `
    <a class="pl-enlace" href="${rutaCuenta(c)}">${plasticoDebito(c, `Disponible en ${corta(c)}`)}</a>
    <div class="sm-tit">CUENTAS DE ESTA TARJETA</div>
    <div class="lista">${[c, ...cuentas.filter(x => tarjetaDeCuenta(x, cuentas) === c)].map(fila).join('')}</div>`;
  const filaTarjeta = t => {
    const k = cuentaDe(t);
    return `
      <a class="mov" href="#/tarjeta">${miniPlastico(t)}
        <span class="izq"><span class="desc" style="display:block">${esc(t.nombre)}</span><span class="meta completa" style="display:block">${esc(de(t) + (k.pagar ? `Pagar antes del ${diaMes(k.pagar.limite)}` : 'Nada por pagar'))}</span></span>
        <span class="der"><span class="monto">${soles(k.deuda)}</span></span></a>`;
  };
  cont.innerHTML = `
    ${otros.length ? `<div class="chips" role="radiogroup" aria-label="De quién">${chip('mias', 'Mías')}${otros.map(o => chip(o.id, o.nombre)).join('')}${chip('todas', otros.length > 1 ? 'Todas' : 'Los dos')}</div>`
      : `<div class="chips"><button type="button" class="chip chip-nuevo" id="ctaPersona">${icono.mas(16)}Anotar por otra persona</button></div>`}
    ${anoto ? htmlPasar({ id: otra.persona.id, siempre: true }) : filtro === 'mias' ? htmlPasar() : ''}
    ${cuentas.length ? `
      <section class="card cta-total"><p class="et">${otra ? `Total de ${esc(otra.nombre)} hoy` : 'Total hoy'}</p><p class="total">${conSigno(total)}</p><p class="ayuda">${otra ? 'No se suma a tu total' : 'Sin contar lo que debes en la tarjeta de crédito'}</p></section>
      ${conTarjeta.map(bloqueTarjeta).join('')}
      ${sueltas.length ? `${conTarjeta.length ? '<div class="sm-tit">OTRAS CUENTAS</div>' : ''}<div class="lista">${sueltas.map(fila).join('')}</div>` : ''}
      ${filtro === 'todas' ? '' : cuentas.map(x => htmlEnSuYape(x, otra)).join('')}` : `
      <div class="card vacio">${icono.billetera(44)}
        <h3>${anoto ? `Agrega el Yape o el efectivo de ${esc(otra.nombre)}` : otra ? `${esc(otra.nombre)} todavía no agregó cuentas` : 'Cuánto tienes en cada app, sin entrar a ellas'}</h3>
        <p>${anoto ? 'Escribes cuánto tiene ahora y desde ahí se suma y resta con cada gasto que anotes por esta persona.' : otra ? 'Cada persona agrega las suyas desde su celular.' : 'Los bancos no dejan leer tu saldo. Lo escribes una vez y desde ahí se suma y resta con cada pago.'}</p></div>`}
    ${tarjetas.length ? `<div class="sm-tit">${otra ? 'LO QUE DEBE' : 'LO QUE DEBES'}</div><div class="lista">${tarjetas.map(filaTarjeta).join('')}</div>` : ''}
    ${otra && !anoto ? '' : `<button type="button" class="btn ${cuentas.length ? 'btn-borde' : 'btn-primario'} btn-bloque" id="ctaMas">${icono.mas(18)}${anoto ? `Agregar cuenta de ${esc(otra.nombre)}` : 'Agregar cuenta o tarjeta'}</button>`}
    ${anoto ? `<button type="button" class="btn-texto" id="ctaPersonaDatos">Datos de ${esc(otra.nombre)}</button>` : ''}
    ${conUsuario.length ? `<p class="ayuda tj-nota">${esc(conUsuario.map(o => o.nombre).join(' y '))} agrega las suyas desde su celular. Los dos pueden ver ambas, pero cada quien corrige solo las suyas.</p>` : ''}`;
  cont.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => { filtro = b.dataset.filtro; vistaCuentas(cont); }));
  cont.querySelector('#ctaMas')?.addEventListener('click', () => abrirAgregar(anoto ? otra.persona : null));
  const elegir = p => { filtro = p.id; vistaCuentas(cont); };
  cont.querySelector('#ctaPersona')?.addEventListener('click', () => abrirPersona(null, elegir));
  cont.querySelector('#ctaPersonaDatos')?.addEventListener('click', () => abrirPersona(otra.persona));
  conectarPasar(cont);
}

/** En el Yape que recibe las ventas hay plata del negocio y de su dueño: cuánto es de cada quien. */
function htmlEnSuYape(c, otra) {
  const n = estado.negocios.find(x => !x.archivado && yapeActual(x) === c.id);
  if (!n) return '';
  const caja = cajaNegocio(datosNegocio(estado, n.id)), saldo = saldoCuenta(c, estado), negocio = nombreCortoNegocio(n);
  return `
    <div class="sm-tit">${otra ? 'En su Yape hay' : 'En tu Yape hay'}</div>
    ${caja.empieza ? `
      <div class="cuenta-bloque">
        <div><span>De ${esc(negocio)}</span><span>${conSigno(caja.yape)}</span></div>
        <div><span>${otra ? `De ${esc(otra.nombre)}` : 'Tuyo'}</span><span>${conSigno(saldo - caja.yape)}</span></div>
        <div class="fin"><span>Saldo</span><span>${conSigno(saldo)}</span></div>
      </div>` : `
      <a class="aviso info en-yape" href="${rutaNegocio(n.id, 'caja')}">Para saber cuánto es de ${esc(negocio)}, primero <strong>cuenta su caja</strong>.</a>`}`;
}

const plasticoDebito = (c, etiqueta) => htmlPlastico({ nombre: c.tarjeta_nombre, banco: c.tarjeta_banco, termina: c.termina, diseno: c.diseno },
  { debito: true, etiqueta, monto: conSigno(saldoCuenta(c, estado)), pie: `Este mes salió ${soles(mesDeCuenta(c, estado, mesActual()).salio)}` });

/* ---------- Una cuenta ---------- */
/** Cómo se ve un movimiento de la cuenta: { ico, titulo, meta } */
function describir(c, m) {
  const ico = (svg, tono = '') => `<span class="tj-ico ${tono}" aria-hidden="true">${svg}</span>`;
  const otra = id => { const x = estado.cuentas.find(y => y.id === id); return x ? corta(x) : 'otra cuenta'; };
  if (m.clase === 'tx') {
    const canal = canalDe(m.fila), plin = canal === 'plin';
    return {
      ico: c.tarjeta ? (plin ? logoApp('plin') : logoLetra('D', '#00A545')) : m.cent > 0 ? ico(icono.venida(19), 'bien') : ico(icono.ida(19)),
      titulo: m.fila.descripcion,
      meta: `${{ plin: 'Plin · ', debito: 'Débito · ', transferencia: 'Transferencia · ' }[canal] || ''}${m.fila.tipo === 'Ingreso' ? 'Ingreso' : m.fila.categoria}`,
    };
  }
  // Si la plata entró o salió de una alcancía, el mismo cerdito de Inicio y Movimientos
  const deAlcancia = m.clase === 'traspaso' && [m.fila.de_id, m.fila.a_id].some(id => { const x = estado.cuentas.find(y => y.id === id); return x && madreDe(x, estado.cuentas); });
  if (m.clase === 'traspaso') return { ico: deAlcancia ? `<span class="logo-l rosa" aria-hidden="true">${icono.cerdito(19)}</span>` : ico(icono.cambio(19), 'azul'), titulo: m.cent > 0 ? `Desde ${otra(m.fila.de_id)}` : `A ${otra(m.fila.a_id)}`, meta: 'Entre tus cuentas' };
  if (m.clase === 'caja') return { ico: ico(icono.tienda(19), m.cent > 0 ? 'bien' : ''), titulo: m.texto, meta: `De ${nombreCortoNegocio(m.negocio)}` };
  if (m.clase === 'negocio') return { ico: ico(icono.tienda(19), 'bien'), titulo: m.fila.notas || 'Pago de un cliente', meta: 'Del negocio' };
  if (m.clase === 'tarjeta') return { ico: ico(icono.tarjeta(19)), titulo: 'Pago de la tarjeta de crédito', meta: 'No es otro gasto' };
  return { ico: ico(icono.lapiz(19), 'apagado'), titulo: 'Corrección de saldo', meta: 'Para igualar con el real' };
}

/** "Comprobado hoy, 9:10 a. m." */
function textoComprobado(c, comp) {
  if (comp.texto !== 'Comprobado hoy') return comp.texto;
  return `Comprobado hoy, ${horaDeIso(c.comprobado_en)}`;
}

function vistaCuenta(cont, c) {
  const movs = movimientosCuenta(c, estado), saldo = movs[0]?.quedo ?? c.saldo_cent, mia = puedo(c);
  const r = mesDeCuenta(c, estado, mesActual()), comp = comprobacion(c), comprobado = esc(textoComprobado(c, comp));
  const grupos = new Map();
  for (const m of movs.slice(0, mostrados)) {
    if (!grupos.has(m.fecha)) grupos.set(m.fecha, []);
    grupos.get(m.fecha).push(m);
  }
  const fila = m => {
    const d = describir(c, m);
    return `
      <button type="button" class="mov" data-mov="${esc(m.fila.id)}" data-clase="${m.clase}">${d.ico}
        <span class="izq"><span class="desc" style="display:block">${esc(d.titulo)}</span><span class="meta completa" style="display:block">${esc(d.meta + conHora(m.fila))} · quedó ${numero(m.quedo)}</span></span>
        <span class="der"><span class="monto${m.cent > 0 ? ' c-ingreso' : ''}">${masMenos(m.cent)}</span></span></button>`;
  };
  cont.innerHTML = `
    <a href="#/cuentas" class="volver">${icono.izq(18)}Cuentas y tarjetas</a>
    ${c.tarjeta ? `
      ${plasticoDebito(c, 'Disponible')}
      <div class="cuenta-bloque">
        <div><span>Tenías el ${esc(diaMes(r.desde))}</span><span>${conSigno(r.tenia)}</span></div>
        <div><span>Entró</span><span class="c-ingreso">+ ${soles(r.entro)}</span></div>
        <div><span>Salió</span><span>− ${soles(r.salio)}</span></div>
        <div class="fin"><span>Queda</span><span>${conSigno(r.queda)}</span></div>
      </div>` : `
      <section class="card cta-total"><p class="et">${esc(corta(c))}</p><p class="total">${conSigno(saldo)}</p><p class="ayuda${comp.vigente ? '' : ' c-ahorro'}">${comprobado}</p></section>`}
    ${[...grupos].map(([f, ms]) => `<div class="sm-tit">${esc(fechaCorta(f).toUpperCase())}</div><div class="lista">${ms.map(fila).join('')}</div>`).join('')}
    ${movs.length ? '' : '<p class="ayuda tj-nota">Todavía no hay movimientos. Al anotar un gasto o un ingreso, elige esta cuenta y aparecerá aquí.</p>'}
    ${movs.length > mostrados ? '<button type="button" class="btn-texto" id="ctaVer">Ver anteriores</button>' : ''}
    ${mia ? `
      <button type="button" class="btn btn-borde btn-bloque" id="ctaComprobar">Comprobar saldo</button>
      <p class="ayuda tj-nota">${c.tarjeta ? `${comprobado.replace(/\.$/, '')}. Aquí entra todo lo que sale de esa cuenta: compras, Plin y transferencias.` : `Pasar plata entre ${c.persona_id ? 'las cuentas' : 'tus cuentas'} no es gasto ni ingreso: solo cambia de lugar.`}</p>
      <div class="cta-acciones">
        ${paraPasar(c).length > 1 ? `<button type="button" class="btn-texto tj-mas" id="ctaPasar">${icono.cambio(17)}Pasar plata</button>` : ''}
        <button type="button" class="btn-texto tj-mas" id="ctaEditar">${icono.lapiz(17)}Datos de la cuenta</button>
      </div>` : `<p class="ayuda tj-nota">Es de ${esc(dueno(c))}: ${c.persona_id ? 'la corrige quien la anota' : 'solo esa persona puede corregirla'}.</p>`}`;

  cont.querySelector('#ctaComprobar')?.addEventListener('click', () => abrirComprobar(c));
  cont.querySelector('#ctaEditar')?.addEventListener('click', () => abrirEditarCuenta(c));
  cont.querySelector('#ctaPasar')?.addEventListener('click', () => abrirTraspaso({ de: c.id, cuentas: paraPasar(c) }));
  cont.querySelector('#ctaVer')?.addEventListener('click', () => { mostrados += PRIMEROS; vistaCuentas(cont); });
  cont.querySelectorAll('[data-mov]').forEach(b => b.addEventListener('click', () => {
    const m = movs.find(x => x.fila.id === b.dataset.mov && x.clase === b.dataset.clase);
    if (!m) return;
    if (m.clase === 'tarjeta') location.hash = '#/tarjeta';
    else if (m.clase === 'caja') location.hash = rutaNegocio(m.negocio.id, 'caja');
    else if (m.clase === 'tx') abrirGastoOIngreso(m.fila);
    else abrirMovimiento(c, m);
  }));
}

/** Un paso de la alcancía, desde Movimientos. */
export function abrirPaso(id) {
  const fila = estado.cuenta_movs.find(m => m.id === id), c = fila && estado.cuentas.find(x => x.id === fila.de_id);
  if (!c) return;
  const m = movimientosCuenta(c, estado).find(x => x.fila.id === id && x.cent < 0);
  abrirMovimiento(c, m || { clase: 'traspaso', fila, fecha: fila.fecha, cent: -fila.monto_cent, quedo: saldoCuenta(c, estado) });
}

/** Traspaso, corrección o pago del negocio: ver y borrar. */
function abrirMovimiento(c, m) {
  const d = describir(c, m);
  abrirHoja({
    titulo: d.titulo,
    cuerpo: `
      <div class="cuenta-bloque">
        <div><span>Fecha</span><span>${esc(fechaCorta(m.fecha) + conHora(m.fila))}</span></div>
        <div><span>${esc(d.meta)}</span><span>${masMenos(m.cent)}</span></div>
        <div class="fin"><span>Quedó en ${esc(corta(c))}</span><span>${conSigno(m.quedo)}</span></div>
      </div>
      <p class="ayuda" style="text-align:left">No cuenta como gasto ni como ingreso.${m.clase === 'negocio' ? ' Si lo eliminas, lo anotado en el negocio no cambia.' : ''}</p>`,
    pie: puedo(c) ? `<button type="button" class="btn btn-peligro btn-bloque" id="mvBorrar">${icono.basura(18)}Eliminar</button>` : '',
    alMontar: hoja => hoja.querySelector('#mvBorrar')?.addEventListener('click', async () => {
      await guardarJuntos([{ tabla: 'cuenta_movs', datos: { id: m.fila.id }, borrar: true }]);
      cerrarHojaYVolver();
      aviso('Eliminado', { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('cuenta_movs', m.fila) });
    }),
  });
}

/* ---------- Pasar plata entre cuentas propias ---------- */
/** Entre cuáles se puede pasar: las propias y, desde una de otra persona, también las suyas. */
const paraPasar = c => c.persona_id ? [...misCuentas(), ...activas().filter(x => x.persona_id === c.persona_id)] : misCuentas();

/** alGuardar(datos): si viene, guarda quien llama (ej. al revisar un aviso). */
export function abrirTraspaso({ de = '', a = '', monto_cent = 0, fecha = hoyISO(), cuentas = misCuentas(), alGuardar = null } = {}) {
  const mias = ordenarCuentas(cuentas);
  if (mias.length < 2) { aviso('Primero agrega tu otra cuenta en Más » Cuentas y tarjetas'); return; }
  const deId = de || mias.find(x => x.id !== a).id, aId = a || mias.find(x => x.id !== deId).id;
  const opciones = elegido => mias.map(x => `<option value="${esc(x.id)}"${x.id === elegido ? ' selected' : ''}>${esc(corta(x))} · ${conSigno(saldoCuenta(x, estado))}</option>`).join('');
  abrirHoja({
    titulo: mias.some(x => x.persona_id) ? 'Pasar plata' : 'Pasar plata entre mis cuentas',
    cuerpo: `
      <form id="fTras" novalidate autocomplete="off">
        <div class="campo"><label for="trMonto">Monto</label>
          <div class="monto-grande"><span aria-hidden="true">S/</span><input id="trMonto" inputmode="decimal" placeholder="0.00" value="${monto_cent ? centimosATexto(monto_cent) : ''}" /></div></div>
        <div class="campo"><label for="trDe">Salió de</label><select id="trDe" class="entrada">${opciones(deId)}</select></div>
        <div class="campo"><label for="trA">Entró a</label><select id="trA" class="entrada">${opciones(aId)}</select></div>
        <div class="campo"><label for="trFecha">Fecha</label><input id="trFecha" type="date" class="entrada" value="${fecha}" max="${hoyISO()}" /></div>
        <p class="ayuda" style="text-align:left">No es gasto ni ingreso: solo cambia de lugar.</p>
        <div id="trErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: '<button type="submit" form="fTras" class="btn btn-primario btn-bloque">Guardar</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      if (!monto_cent) setTimeout(() => $('#trMonto').focus(), 280);
      $('#fTras').addEventListener('submit', async e => {
        e.preventDefault();
        const datos = { tipo: 'traspaso', monto_cent: aCentimos($('#trMonto').value), de_id: $('#trDe').value, a_id: $('#trA').value, fecha: $('#trFecha').value, notas: '' };
        const mal = t => { $('#trErr').textContent = t; };
        if (!datos.monto_cent) return mal('Escribe el monto (ej: 50)');
        if (datos.de_id === datos.a_id) return mal('Elige dos cuentas distintas');
        if (!datos.fecha || datos.fecha > hoyISO()) return mal('Revisa la fecha');
        cerrarHojaYVolver();
        if (alGuardar) { await alGuardar(datos); return; }
        const fila = await guardarNegocio('cuenta_movs', datos);
        aviso(`${soles(datos.monto_cent)} cambiaron de lugar`, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarJuntos([{ tabla: 'cuenta_movs', datos: { id: fila.id }, borrar: true }]) });
      });
    },
  });
}

/* ---------- Comprobar el saldo ---------- */
/** real: el saldo leído de una captura · captura: ya se confirmó, solo falta decidir */
export function abrirComprobar(c, { real: leido = null, captura = false } = {}) {
  const segunApp = saldoCuenta(c, estado), nombre = corta(c), efectivo = c.clase === 'efectivo';
  const comprobado = (cuando = new Date().toISOString()) => ({ tabla: 'cuentas', datos: { id: c.id, comprobado_en: cuando } });
  abrirHoja({
    titulo: 'Comprobar saldo',
    cuerpo: `
      <form id="fComp" novalidate autocomplete="off">
        <div class="campo"${captura ? ' hidden' : ''}><label for="cpReal">${efectivo ? '¿Cuánto tienes en la mano ahora?' : `¿Cuánto dice ${esc(nombre)} ahora?`}</label>
          <div class="monto-grande"><span aria-hidden="true">S/</span><input id="cpReal" inputmode="decimal" placeholder="0.00" value="${leido === null ? '' : centimosATexto(leido)}" /></div></div>
        <div class="cuenta-bloque" id="cpCuenta" aria-live="polite"></div>
        <div id="cpBotones" class="cp-botones"></div>
        ${captura ? '<div class="aviso bien"><strong>La captura se descarta.</strong> Solo queda el saldo. No se guardan números de cuenta ni otros datos.</div>'
          : efectivo || !puedeCompartir() ? '' : '<p class="ayuda" style="text-align:left">También puedes compartir una captura de tu saldo con Finanzas E&amp;K. Si tu banco no permite capturas, escribe el monto.</p>'}
        ${!captura && c.banco === 'yape' ? '<div class="aviso warn"><strong>Yape no avisa cuando tú pagas.</strong> Si no lo anotas, su saldo se irá alejando del real. Aquí lo emparejas en segundos.</div>' : ''}
      </form>`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const leer = () => $('#cpReal').value.trim() ? aCentimos($('#cpReal').value) : null;
      const pintar = () => {
        const real = leer(), dif = real === null ? null : segunApp - real;
        $('#cpCuenta').innerHTML = `
          <div><span>Según la app</span><span>${conSigno(segunApp)}</span></div>
          ${dif === null ? '' : `<div><span>${captura ? 'Según tu captura' : efectivo ? 'En la mano' : `Según ${esc(nombre)}`}</span><span>${soles(real)}</span></div>
          <div class="fin ${dif ? 'c-ahorro' : 'c-ingreso'}"><span>${dif > 0 ? 'Faltan anotar' : dif < 0 ? 'Entró sin anotar' : 'Coincide'}</span><span>${dif ? soles(Math.abs(dif)) : icono.check(18)}</span></div>`}`;
        $('#cpBotones').innerHTML = dif === null ? '' : dif === 0 ? '<button type="button" class="btn btn-primario btn-bloque" data-listo>Listo</button>' : `
          <button type="button" class="btn btn-primario btn-bloque" data-anotar>Anotar un ${dif > 0 ? 'gasto' : 'ingreso'} de ${soles(Math.abs(dif))}</button>
          <button type="button" class="btn btn-borde btn-bloque" data-corregir>Solo corregir el saldo</button>`;
      };
      const igualar = real => guardarJuntos([{ tabla: 'cuenta_movs', datos: { tipo: 'ajuste', fecha: hoyISO(), monto_cent: real - segunApp, de_id: '', a_id: c.id, notas: '' } }, comprobado()]);
      $('#cpReal').addEventListener('input', pintar);
      $('#fComp').addEventListener('submit', e => { e.preventDefault(); $('#cpBotones button')?.focus(); });
      $('#cpBotones').addEventListener('click', async e => {
        const b = e.target.closest('button'), real = leer();
        if (!b || real === null) return;
        const dif = segunApp - real;
        if ('listo' in b.dataset) {
          await guardarJuntos([comprobado()]);
          cerrarHojaYVolver();
          aviso(`${nombre} comprobado`);
        } else if ('anotar' in b.dataset) {
          luego(() => abrirRegistro(null, { tipo: dif > 0 ? 'Gasto' : 'Ingreso', monto_cent: Math.abs(dif), cuenta_id: c.id, persona_id: c.persona_id || '' }, {
            yaPaso: true,
            // Solo queda comprobado si con eso el saldo ya coincide
            alGuardar: () => saldoCuenta(c, estado) === real ? guardarJuntos([comprobado()]) : null,
          }));
        } else {
          b.disabled = true;
          const [mov] = await igualar(real);
          cerrarHojaYVolver();
          aviso(`${nombre} ahora tiene ${soles(real)}`, { accion: 'Deshacer', ms: 8000,
            alAccion: () => guardarJuntos([{ tabla: 'cuenta_movs', datos: { id: mov.id }, borrar: true }, comprobado(c.comprobado_en)]) });
        }
      });
      pintar();
      if (!captura) setTimeout(() => $('#cpReal').focus(), 280);
    },
  });
}
