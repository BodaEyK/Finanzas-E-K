/* ============================================================
   Pagos por revisar: lo que avisó el celular, listo para confirmar.
   Nada se anota solo: cada aviso espera un toque.
   ============================================================ */

import { horaDeIso, enLocal } from '../momento.js';
import { estado, guardarJuntos, avisar } from '../estado.js';
import { nuevoId } from '../db.js';
import { porRevisar, enEspera, categoriaHabitual, yaAnotados, decidir, deshacer, separar, misCuentas } from '../revisar.js';
import { nombreCorto, saldoCuenta, madreDe, idPaso, conQue } from '../cuentas.js';
import { esMiNombre } from '../constancia.js';
import { quitarConstancia, agregarConstancia } from '../compartir.js';
import { sumarDias } from '../tarjeta.js';
import { conMotivo } from '../rutas.js';
import { soles, dolares, fechaCorta, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { datosNegocio, saldosClientes, yapeActual } from '../negocio.js';
import { logoApp } from './plastico.js';
import { abrirRegistro } from './registro.js';
import { abrirEscaner } from './escanear.js';
import { abrirTraspaso } from './cuentas.js';
import { abrirAjuste } from './negocio-clientes.js';
import { abrirConstancia, resumenConstancia } from './constancia.js';

export const APP = { yape: 'Yape', sip: 'Sip', interbank: 'Interbank', bcp: 'BCP' };
const corta = c => nombreCorto(c, misCuentas());
const monto = p => p.usd ? dolares(p.cent) : soles(p.cent);
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
export const MINUTOS_AQUI = 10;   // pasado este tiempo, quizá ya no estás donde pagaste
const DESHACER = { accion: 'Deshacer', ms: 8000 };
const avisosDe = x => x.avisos || (x.tipo === 'traspaso' ? [x.de.aviso, x.a.aviso] : [x.aviso]);
/** Deshacer: vuelve a quedar por revisar, o en espera si ahí estaba. */
const volver = async (x, creados = []) => { await deshacer(avisosDe(x), creados); if (x.espera) await decidir(avisosDe(x), 'espera'); };

/* ---------- Inicio ---------- */
export function htmlRevisarInicio() {
  const xs = porRevisar(), hojas = estado.constancias.length, espera = enEspera().length, total = xs.length + hojas, yape = misCuentas().some(c => c.banco === 'yape');
  const salidas = xs.filter(x => x.tipo === 'pago' && x.pago.sentido === 'salio').length, entradas = xs.filter(x => x.tipo === 'pago' && x.pago.sentido === 'entro').length;
  const entre = xs.length - salidas - entradas;
  const partes = [
    salidas && `${salidas} salida${salidas > 1 ? 's' : ''}`,
    entradas && `${entradas} entrada${entradas > 1 ? 's' : ''}`,
    entre && `${entre} entre tus cuentas`,
    hojas && `${hojas} constancia${hojas > 1 ? 's' : ''}`,
    total && espera && `${espera} en espera`,
  ].filter(Boolean);
  const detalle = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}` : partes[0];
  return `
    ${total || espera ? `
      <a class="card cta-fila" href="#/revisar"><span class="rv-campana" aria-hidden="true">${icono.campana(20)}</span>
        <span class="izq"><span class="t">${total === 1 ? '1 pago por revisar' : total ? `${total} pagos por revisar` : espera === 1 ? '1 pago en espera' : `${espera} pagos en espera`}</span><span class="d">${total ? detalle : 'Avisó, pero todavía no lo ves'}</span></span>
        <span class="enlace">Revisar</span></a>` : ''}
    ${yape ? `
      <button type="button" class="card cta-fila" data-yapear>${logoApp('yape')}
        <span class="izq"><span class="t">Acabo de yapear</span><span class="d">Escribes el monto y listo</span></span>
        <span class="c-muted">${icono.der(18)}</span></button>` : ''}`;
}
export function conectarRevisarInicio(cont) {
  // Yape solo avisa cuando recibes: este botón abre el gasto con Yape ya elegido
  cont.querySelector('[data-yapear]')?.addEventListener('click', () => {
    abrirRegistro(null, { tipo: 'Gasto', cuenta_id: misCuentas().find(c => c.banco === 'yape')?.id });
  });
}

/* ---------- Pantalla ---------- */
export function vistaRevisar(cont) {
  const normales = porRevisar(), espera = enEspera(), xs = [...normales, ...espera], hojas = estado.constancias;
  const seccion = (x, i) => `<section class="card rv" data-i="${i}">${x.espera ? htmlEspera(x) : x.tipo === 'traspaso' ? htmlTraspaso(x) : htmlPago(x)}</section>`;
  cont.innerHTML = xs.length || hojas.length
    ? hojas.map((l, i) => { const r = resumenConstancia(l); return `<section class="card rv">${cabecera(r.logo, r.titulo, r.meta, r.cifra)}
        <div class="rv-botones"><button type="button" class="btn btn-primario" data-abrir="${i}">Revisar</button><button type="button" class="btn btn-borde" data-quitar="${i}">Descartar</button></div></section>`; }).join('')
      + normales.map(seccion).join('')
      + (normales.length ? '<p class="ayuda tj-nota">Propone la categoría que usaste la última vez con ese nombre.</p>' : '')
      + (espera.length ? `<h2 class="sm-tit con-total"><span>EN ESPERA</span><span>${soles(espera.reduce((s, x) => s + (x.pago.usd ? 0 : x.pago.cent), 0))}</span></h2>${espera.map((x, i) => seccion(x, normales.length + i)).join('')}
        <p class="ayuda tj-nota">“Ya llegó” lo anota. “No llegó” lo descarta, y se puede deshacer.</p>` : '')
    : `<div class="card vacio">${icono.check(44)}<h3>Nada por revisar</h3>
        <p>${misCuentas().length ? 'Cuando pagues o te paguen y tu celular reciba el aviso, aparecerá aquí.' : 'Primero agrega tus cuentas. Desde ese momento, los avisos de tus pagos aparecerán aquí.'}</p>
        ${misCuentas().length ? '' : '<a class="btn btn-primario" href="#/cuentas">Agregar mis cuentas</a>'}</div>`;
  cont.querySelectorAll('[data-abrir]').forEach(b => b.addEventListener('click', () => abrirConstancia(hojas[Number(b.dataset.abrir)])));
  cont.querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', async () => {
    const l = hojas[Number(b.dataset.quitar)];
    await quitarConstancia(l.id);
    aviso('Constancia descartada: no cambia ningún saldo', { ...DESHACER, alAccion: () => agregarConstancia(l) });
  }));
  cont.querySelectorAll('[data-hacer]').forEach(b => b.addEventListener('click', () => {
    const x = xs[Number(b.closest('[data-i]').dataset.i)];
    b.disabled = true;                // un doble toque no debe anotarlo dos veces
    Promise.resolve(ACCIONES[b.dataset.hacer](x)).finally(() => { b.disabled = false; });
  }));
}

/* ---------- La cuenta no tiene esa plata: ¿salió de la alcancía? ---------- */
const respuestas = new Map();   // id del aviso → true (sí) · false (ya estaba en la cuenta)
/** { cuenta, alcancia, saldo } si el pago no alcanza en la cuenta y hay una alcancía; null si no hace falta preguntar. */
export function faltaPlata(x) {
  if (x.pago.sentido !== 'salio' || x.pago.usd || !x.cuenta) return null;
  const alcancia = misCuentas().find(c => madreDe(c, misCuentas()) === x.cuenta), saldo = alcancia ? saldoCuenta(x.cuenta, estado) : 0;
  return alcancia && saldo < x.pago.cent ? { cuenta: x.cuenta, alcancia, saldo } : null;
}
export const responderAlcancia = (x, si) => { respuestas.set(x.aviso.id, si); };
const deAlcancia = x => { const f = faltaPlata(x); return f && respuestas.get(x.aviso.id) ? { de_id: f.alcancia.id } : null; };
export const textoFalta = f => `<strong>Tu cuenta tiene ${f.saldo < 0 ? '− ' : ''}${soles(Math.abs(f.saldo))}.</strong> ¿Sacaste la plata de la alcancía?`;

const botones = (si, hacerSi, no, hacerNo) => `
  <div class="rv-botones"><button type="button" class="btn btn-primario" data-hacer="${hacerSi}">${esc(si)}</button>
    <button type="button" class="btn btn-borde" data-hacer="${hacerNo}">${esc(no)}</button></div>`;
const cabecera = (logo, titulo, meta, cifra, entra = false) => `
  <div class="rv-cab">${logo}<div><p class="t">${esc(titulo)}</p><p class="d">${esc(meta)}</p></div><strong${entra ? ' class="c-ingreso"' : ''}>${cifra}</strong></div>`;

function tituloDe({ pago, app }) {
  if (pago.sentido === 'entro') return pago.quien ? `${pago.quien} ${app === 'yape' ? 'te yapeó' : 'te pagó'}` : 'Te pagaron';
  return pago.quien || `Pago con ${APP[app] || 'tu cuenta'}`;
}

function htmlPago(x) {
  const { pago, app, cuenta, tarjeta } = x, entra = pago.sentido === 'entro';
  const cuando = `${fechaCorta(x.fecha)}, ${horaDeIso(x.aviso.recibido_en)}`;
  const de = tarjeta ? `Crédito ${tarjeta.nombre}` : pago.canal ? `${pago.canal}${cuenta ? ` desde ${corta(cuenta)}` : ''}`
    : !entra && !pago.quien ? 'No dice a quién' : !entra ? (cuenta ? corta(cuenta) : APP[app] || '') : '';
  const meta = de ? `${de} · ${/^(Hoy|Ayer)/.test(cuando) ? cuando.charAt(0).toLowerCase() + cuando.slice(1) : cuando}` : cuando;
  const cab = cabecera(logoApp(pago.canal === 'Plin' ? 'plin' : app), tituloDe(x), meta, `${entra ? '+' : '−'} ${monto(pago)}`, entra);
  if (x.repetido) return `${cab}
    <p class="rv-pregunta">¿Es “${esc(x.repetido.descripcion)}”, que ya anotaste?</p>${botones('Sí, es el mismo', 'repetido', 'Es otro', 'separar')}`;
  if (entra) return cab + botones('Es un ingreso', 'ingreso', 'Otra cosa', 'otra');
  const f = faltaPlata(x);
  if (f && !respuestas.has(x.aviso.id)) return `${cab}
    <div class="aviso warn rv-falta">${textoFalta(f)}</div>
    <div class="rv-apilados"><button type="button" class="btn btn-primario btn-bloque" data-hacer="sacada">Sí, anotar el paso de la alcancía</button>
      <button type="button" class="btn btn-borde btn-bloque" data-hacer="estaba">No, ya estaba en la cuenta</button></div>`;
  const paso = deAlcancia(x) ? `<div class="aviso bien rv-falta">Se anota también ${esc(corta(f.alcancia))} » ${esc(corta(f.cuenta))}: ${monto(pago)}. <button type="button" class="btn-texto" data-hacer="repreguntar">Cambiar</button></div>` : '';
  const boleta = pago.usd ? '' : `<div class="rv-apilados"><button type="button" class="btn btn-secundario btn-bloque" data-hacer="boleta">${icono.camara(18)}Tiene boleta: escanearla</button></div>`;
  const categoria = !pago.usd && categoriaHabitual(pago.quien, 'Gasto');
  return cab + paso + (categoria ? `<p class="rv-pregunta">¿${esc(categoria)}?</p>${botones('Sí, guardar', 'gasto', 'Cambiar', 'cambiar')}`
    : botones('Es un gasto', 'cambiar', 'No es gasto', 'otra')) + boleta;
}

function htmlEspera(x) {
  const cuando = `${fechaCorta(x.fecha)}, ${horaDeIso(x.aviso.recibido_en)}`;
  return cabecera(`<span class="rv-campana" aria-hidden="true">${icono.reloj(19)}</span>`, `${APP[x.app] || 'Tu app'}: ${x.pago.quien ? `te pagó ${x.pago.quien}` : 'te pagaron'}`,
    `Esperando desde ${/^(Hoy|Ayer)/.test(cuando) ? cuando.charAt(0).toLowerCase() + cuando.slice(1) : cuando}`, monto(x.pago)) + botones('Ya llegó', 'llego', 'No llegó', 'nollego');
}

function htmlTraspaso({ de, a, nombre }) {
  return cabecera(`<span class="logo-l azul" aria-hidden="true">${icono.cambio(19)}</span>`, `De ${corta(de.cuenta)} a ${corta(a.cuenta)}`,
    `Llegaron dos avisos del mismo monto${nombre ? ', con tu nombre' : ''}`, monto(de.pago)) + botones('Sí, entre mis cuentas', 'traspaso', 'No', 'separar');
}

/* ---------- Qué se hace con cada uno ---------- */
const canalDePago = x => x.cuenta && x.pago.canal === 'Plin' ? 'plin' : '';
/** El movimiento ya lleno con lo que dice el aviso. */
function movimientoDe(x) {
  const { pago, app, cuenta, tarjeta } = x, gasto = pago.sentido === 'salio';
  const usd = pago.usd && tarjeta ? pago.cent : 0;
  return {
    tipo: gasto ? 'Gasto' : 'Ingreso', fecha: x.fecha,
    descripcion: pago.quien || (gasto ? '' : `Me pagaron por ${APP[app] || 'transferencia'}`),
    monto_cent: pago.usd ? 0 : pago.cent, notas: pago.canal || '', hora: enLocal(x.aviso.recibido_en).hm, canal: canalDePago(x),
    cuenta_id: cuenta?.id || '', tarjeta_id: tarjeta?.id || '', usado_por: tarjeta ? estado.usuario?.email : '', usd_cent: usd,
    alcancia: gasto ? deAlcancia(x) : null,
  };
}
/** descripcion y ubicacion ({ lat, lng, lugar_id }): las pone el aviso de pago recién hecho. */
export async function guardarDirecto(x, categoria, { descripcion, ubicacion, viaje = '', texto, motivo = '', mas = [] } = {}) {
  const { alcancia, ...lleno } = movimientoDe(x);
  const id = nuevoId(), m = { ...lleno, ...(descripcion ? { descripcion: descripcion.slice(0, 120) } : {}) };
  // El viaje se llama como su ruta: a quién se pagó queda en las notas
  if (viaje && x.pago.quien) m.notas = `${x.pago.canal || APP[x.app] || 'Pago'} a ${x.pago.quien}`;
  if (motivo) m.notas = conMotivo(motivo, m.notas);
  // Si la plata salió de la alcancía, su paso a la cuenta va un segundo antes
  const paso = alcancia && { id: idPaso({ id }), tipo: 'traspaso', fecha: m.fecha, hora: m.hora, monto_cent: m.monto_cent, de_id: alcancia.de_id, a_id: m.cuenta_id, notas: '', creado_en: new Date(Date.now() - 1000).toISOString() };
  await decidir(avisosDe(x), m.tipo === 'Gasto' ? 'gasto' : 'ingreso', id, [{ tabla: 'transacciones', datos: {
    ...m, id, categoria, evento: '', boleta_id: '', producto_id: '', cantidad: 0, negocio_id: '', medio: '', lat: '', lng: '', lugar_id: '', ...(ubicacion || {}), recurrente_id: '', viaje,
  } }, ...(paso ? [{ tabla: 'cuenta_movs', datos: paso }] : []), ...mas]);
  aviso(texto || `${m.tipo} de ${soles(m.monto_cent)} guardado en ${categoria}`, { ...DESHACER, alAccion: () => volver(x, [{ tabla: 'transacciones', id }, ...(paso ? [{ tabla: 'cuenta_movs', id: paso.id }] : []), ...mas.map(y => ({ tabla: y.tabla, id: y.datos.id }))]) });
}
/** La boleta de ese pago: queda un solo gasto, con la cuenta y la hora del aviso. */
function conBoleta(x) {
  const m = movimientoDe(x), corto = conQue({ ...m, tipo: 'Gasto' }, estado.cuentas).corto.split(' · ')[0];
  abrirEscaner({ titulo: tituloDe(x), cent: x.pago.cent, como: corto ? `pago de ${corto}` : 'pago', base: { ...m, categoria: '' }, avisos: avisosDe(x) });
}
const abrirLleno = x => {
  const m = movimientoDe(x);
  abrirRegistro(null, { ...m, categoria: categoriaHabitual(x.pago.quien, m.tipo) || null }, {
    yaPaso: Date.now() - Date.parse(x.aviso.recibido_en) > MINUTOS_AQUI * 60_000,
    alGuardar: fila => decidir([x.aviso], fila.tipo === 'Gasto' ? 'gasto' : 'ingreso', fila.id),
  });
};
async function marcar(x, resultado, texto) {
  await decidir(avisosDe(x), resultado);
  aviso(texto, { ...DESHACER, alAccion: () => volver(x) });
}
async function guardarTraspaso(x, datos) {
  const id = nuevoId();
  await decidir(avisosDe(x), 'traspaso', id, [{ tabla: 'cuenta_movs', datos: { ...datos, id } }]);
  aviso(`${soles(datos.monto_cent)} cambiaron de lugar: no es gasto ni ingreso`, { ...DESHACER, alAccion: () => volver(x, [{ tabla: 'cuenta_movs', id }]) });
}
/** Une el aviso a un movimiento que ya estaba; si no decía de qué cuenta salió, ahora sí. */
async function unir(x, t) {
  const completar = !t.cuenta_id && !t.tarjeta_id && (x.cuenta || x.tarjeta);
  const datos = x.tarjeta ? { tarjeta_id: x.tarjeta.id, usado_por: estado.usuario?.email } : { cuenta_id: x.cuenta?.id, canal: canalDePago(x) };
  // El aviso también dice la hora exacta del pago: vale más que la impresa en la boleta
  const antes = t.hora || '', impresa = t.boleta_id && estado.boletas.find(b => b.id === t.boleta_id)?.hora;
  const hora = (!antes || antes === impresa) && t.fecha === x.fecha ? { hora: enLocal(x.aviso.recibido_en).hm } : null;
  await decidir([x.aviso], 'repetido', t.id, completar || hora ? [{ tabla: 'transacciones', datos: { id: t.id, ...(completar ? datos : {}), ...hora } }] : []);
  aviso(`Es “${t.descripcion}”: no se repite`, { ...DESHACER, alAccion: () => decidirAtras(x, t, completar, hora && { hora: antes }) });
}
const decidirAtras = async (x, t, completado, hora) => {
  await deshacer([x.aviso]);
  if (completado || hora) await guardarJuntos([{ tabla: 'transacciones', datos: { id: t.id, ...(completado ? { cuenta_id: '', canal: '', tarjeta_id: '', usado_por: '' } : {}), ...(hora || {}) } }]);
};

const ACCIONES = {
  boleta: conBoleta,
  sacada: x => { responderAlcancia(x, true); avisar(); },
  estaba: x => { responderAlcancia(x, false); avisar(); },
  repreguntar: x => { respuestas.delete(x.aviso.id); avisar(); },
  gasto: x => guardarDirecto(x, categoriaHabitual(x.pago.quien, 'Gasto')),
  cambiar: abrirLleno,
  // En otra moneda hay que escribir el monto en soles
  ingreso: x => x.pago.usd ? abrirLleno(x) : guardarDirecto(x, categoriaHabitual(x.pago.quien, 'Ingreso') || 'Otros Ingresos'),
  // Si lo mandaste tú, no es un ingreso: solo falta decir de qué cuenta salió
  llego: x => esMiNombre(x.pago.quien, estado.usuario?.nombre) && x.cuenta && !x.pago.usd
    ? abrirTraspaso({ a: x.cuenta.id, monto_cent: x.pago.cent, fecha: x.fecha, alGuardar: datos => guardarTraspaso(x, datos) }) : ACCIONES.ingreso(x),
  nollego: x => marcar(x, 'ignorado', 'Descartado: no llegó y no cambia ningún saldo'),
  otra: abrirOtraCosa,
  separar: x => separar(avisosDe(x).map(a => a.id)),
  repetido: x => unir(x, x.repetido),
  traspaso: x => guardarTraspaso(x, { tipo: 'traspaso', fecha: x.de.fecha, monto_cent: x.de.pago.cent, de_id: x.de.cuenta.id, a_id: x.a.cuenta.id, notas: '' }),
};

/* ---------- "Otra cosa" ---------- */
function abrirOtraCosa(x) {
  const entra = x.pago.sentido === 'entro', negocios = estado.negocios.filter(n => !n.archivado);
  const fila = (id, ico, tono, t, m) => `
    <button type="button" class="mov" data-op="${id}"><span class="tj-ico ${tono}" aria-hidden="true">${ico}</span>
      <span class="izq"><span class="desc" style="display:block">${esc(t)}</span><span class="meta completa" style="display:block">${esc(m)}</span></span></button>`;
  abrirHoja({
    titulo: entra ? 'No es un ingreso' : 'No es un gasto',
    cuerpo: `
      <div class="cuenta-bloque"><div><span>${esc(tituloDe(x))}</span><strong>${monto(x.pago)}</strong></div></div>
      <div class="lista">
        ${entra && !x.pago.usd && negocios.length ? fila('cliente', icono.bolsa(19), '', 'Pago de un cliente', `Lo relaciona con ${negocios.length === 1 ? negocios[0].nombre : 'tu negocio'}`) : ''}
        ${x.pago.usd || !x.cuenta ? '' : fila('pase', icono.cambio(19), 'azul', 'Pasé plata entre mis cuentas', `No cuenta como ${entra ? 'ingreso' : 'gasto'}`)}
        ${fila('ya', icono.check(19), 'bien', 'Ya lo había anotado', 'Elige cuál y no se repite')}
        ${entra ? fila('espera', icono.reloj(19), 'apagado', 'Todavía no la veo', 'Queda en espera y no suma a tu saldo') : ''}
        ${fila('ignorar', icono.campana(19), 'apagado', 'Ignorar', 'No cambia ningún saldo')}
      </div>`,
    alMontar: hoja => hoja.querySelectorAll('[data-op]').forEach(b => b.addEventListener('click', () => luego(() => {
      if (b.dataset.op === 'cliente') abrirCliente(x, negocios);
      else if (b.dataset.op === 'ya') abrirYaAnotado(x);
      else if (b.dataset.op === 'espera') marcar(x, 'espera', 'En espera: no suma a tu saldo hasta que llegue');
      else if (b.dataset.op === 'ignorar') marcar(x, 'ignorado', 'Aviso ignorado: no cambia ningún saldo');
      else abrirTraspaso({ [entra ? 'a' : 'de']: x.cuenta.id, monto_cent: x.pago.cent, fecha: x.fecha, alGuardar: datos => guardarTraspaso(x, datos) });
    }))),
  });
}

function abrirYaAnotado(x) {
  const xs = yaAnotados(x, 5).slice(0, 12);
  abrirHoja({
    titulo: '¿Cuál es?',
    cuerpo: xs.length ? `
      <div class="lista">${xs.map(t => `
        <button type="button" class="mov" data-tx="${esc(t.id)}"><span class="izq"><span class="desc" style="display:block">${esc(t.descripcion)}</span><span class="meta" style="display:block">${esc(t.categoria)} · ${esc(fechaCorta(t.fecha))}</span></span>
          <span class="der"><span class="monto">${soles(t.monto_cent)}</span></span></button>`).join('')}</div>`
      : `<p class="ayuda" style="text-align:left">No hay otro movimiento tuyo de ${monto(x.pago)} entre el ${esc(fechaCorta(sumarDias(x.fecha, -5)))} y el ${esc(fechaCorta(sumarDias(x.fecha, 5)))}. Si lo anotaste con otro monto, toca “Ignorar” en el paso anterior.</p>`,
    alMontar: hoja => hoja.querySelectorAll('[data-tx]').forEach(b => b.addEventListener('click', async () => {
      const t = xs.find(y => y.id === b.dataset.tx);
      cerrarHojaYVolver();
      await unir(x, t);
    })),
  });
}

/** La plata es del negocio: entra a la cuenta sin ser ingreso de la casa.
    Desde una constancia: x.avisos, x.nota (su n.º de operación) y x.alDecidir() → deshacer. */
export function abrirCliente(x, negocios) {
  const deudas = negocios.flatMap(n => {
    const d = datosNegocio(estado, n.id), saldos = saldosClientes(d);
    return d.clientes.map(c => ({ n, c, saldo: saldos.get(c.id)?.saldo || 0 })).filter(y => y.saldo > 0);
  }).sort((a, b) => Math.abs(a.saldo - x.pago.cent) - Math.abs(b.saldo - x.pago.cent) || b.saldo - a.saldo);
  let devolver = null;
  // ajuste: el abono que se acaba de anotar. Si el Yape del negocio entra a esta misma cuenta,
  // ese abono (o la venta) ya la sube solo; si entra a otra, el "-cta" dice que esta vez llegó aquí
  const sumar = async (nombre, creados, ajuste = null, negocio = null) => {
    const entraSola = x.cuenta && (negocio ? yapeActual(negocio) === x.cuenta.id : negocios.some(n => yapeActual(n) === x.cuenta.id));
    const id = ajuste ? `${ajuste.id}-cta` : nuevoId(), notas = [nombre, x.nota].filter(Boolean).join(' · ');
    devolver = await x.alDecidir?.();
    return decidir(avisosDe(x), 'negocio', entraSola ? '' : id, x.cuenta && !entraSola ? [{ tabla: 'cuenta_movs', datos: { id, tipo: 'negocio', fecha: x.fecha, monto_cent: x.pago.cent, de_id: '', a_id: x.cuenta.id, notas } }] : [])
      .then(() => [...creados, ...(x.cuenta && !entraSola ? [{ tabla: 'cuenta_movs', id }] : [])]);
  };
  const atras = async creados => { await deshacer(avisosDe(x), creados); await devolver?.(); };
  abrirHoja({
    titulo: 'Pago de un cliente',
    cuerpo: `
      ${deudas.length ? `<p class="ayuda" style="text-align:left">¿Quién te pagó ${monto(x.pago)}? Se anota como abono de su deuda.</p>
      <div class="lista">${deudas.slice(0, 30).map((y, i) => `
        <button type="button" class="mov" data-cli="${i}"><span class="izq"><span class="desc" style="display:block">${esc(y.c.nombre)}</span><span class="meta" style="display:block">Debe ${soles(y.saldo)}${negocios.length > 1 ? ` · ${esc(y.n.nombre)}` : ''}</span></span>
          <span class="der c-muted">${icono.der(18)}</span></button>`).join('')}</div>` : ''}
      <div class="lista"><button type="button" class="mov" data-suelto><span class="tj-ico bien" aria-hidden="true">${icono.tienda(19)}</span>
        <span class="izq"><span class="desc" style="display:block">La venta ya está anotada</span><span class="meta completa" style="display:block">Solo suma la plata a ${x.cuenta ? esc(corta(x.cuenta)) : 'tu cuenta'}</span></span></button></div>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-cli]').forEach(b => b.addEventListener('click', () => {
        const { n, c } = deudas[Number(b.dataset.cli)];
        luego(() => abrirAjuste(n.id, c.id, { tipo: 'abono', monto: x.pago.cent, medio: 'yape', fecha: x.fecha,
          alGuardar: fila => sumar(`Pago de ${c.nombre}`, [{ tabla: 'neg_ajustes', id: fila.id }], fila, n).then(creados => () => atras(creados)) }));
      }));
      hoja.querySelector('[data-suelto]').addEventListener('click', async () => {
        cerrarHojaYVolver();
        const creados = await sumar(x.pago.quien ? `Pago de ${x.pago.quien}` : 'Pago de un cliente', []);
        aviso('Sumado a tu cuenta: no es ingreso de la casa', { ...DESHACER, alAccion: () => atras(creados) });
      });
    },
  });
}
