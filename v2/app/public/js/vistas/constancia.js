/* ============================================================
   Una constancia compartida desde otra app: se revisa y se guarda.
   También una captura con el saldo de una cuenta.
   Nada se anota sin un toque, y la imagen ya no existe a esta altura.
   ============================================================ */

import { hora12 } from '../momento.js';
import { estado, guardarJuntos, guardarTransaccion } from '../estado.js';
import { nuevoId } from '../db.js';
import { entender, categoriaHabitual, decidir, deshacer, misCuentas } from '../revisar.js';
import { agregarConstancia, quitarConstancia } from '../compartir.js';
import { notaOperacion, desdeElOrigen } from '../constancia.js';
import { nombreCorto, cuentaDeApp, BANCOS, idPaso } from '../cuentas.js';
import { categoriasDe } from '../categorias.js';
import { categoriasFrecuentes } from '../calculos.js';
import { soles, dolares, aCentimos, centimosATexto, hoyISO, fechaCorta, fechaBoton, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, hayHojaAbierta, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { logoApp, logoCuenta } from './plastico.js';
import { montarCampoPago } from './pago-campo.js';
import { montarCampoLugar } from './lugar-campo.js';
import { abrirRegistro } from './registro.js';
import { abrirTraspaso, abrirComprobar } from './cuentas.js';
import { abrirAgregar, abrirCuentaNueva, crearCuenta } from './vincular.js';
import { abrirCliente } from './por-revisar.js';

const APP = { yape: 'Yape', sip: 'Sip', plin: 'Plin', ...BANCOS };
const RECIENTE = 10 * 60_000;   // pasado este tiempo, quizá ya no estás donde pagaste
const CHIPS = 6;
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
const corta = c => nombreCorto(c, misCuentas());
const monto = l => l.usd ? dolares(l.cent) : soles(l.cent);
const minuscula = t => t.charAt(0).toLowerCase() + t.slice(1);
const cuando = l => `${fechaCorta(l.fecha)}${l.hora ? `, ${hora12(l.hora)}` : ''}`;
const tarjeta = (logo, titulo, meta, cifra, botones = '') => `
  <section class="card rv"><div class="rv-cab">${logo}<div><p class="t">${esc(titulo)}</p><p class="d">${esc(meta)}</p></div>${cifra ? `<strong>${cifra}</strong>` : ''}</div>${botones}</section>`;
const dosBotones = (si, no) => `
  <div class="rv-botones"><button type="button" class="btn btn-primario" data-si>${esc(si)}</button>
    <button type="button" class="btn btn-borde" data-no>${esc(no)}</button></div>`;
const conectar = (hoja, acciones) => Object.entries(acciones).forEach(([sel, fn]) =>
  hoja.querySelector(sel)?.addEventListener('click', async e => { e.currentTarget.disabled = true; await fn(); }));

/* ---------- Lo que muestra compartir.js mientras lee ---------- */
export const pantallaCompartir = {
  libre: () => !hayHojaAbierta(),   // con un formulario a medias, la constancia espera en "Por revisar"
  leyendo() {
    let cerrada = false;
    abrirHoja({
      titulo: 'Constancia',
      cuerpo: '<div class="ct-leyendo" role="status"><span class="giro" aria-hidden="true"></span><p><strong>Leyendo…</strong></p><p class="ayuda">Tarda unos segundos. La imagen no se guarda.</p></div>',
      alCerrar: () => { cerrada = true; },
    });
    return () => cerrada;
  },
  resultado: l => luego(() => abrirConstancia(l)),
  error: texto => luego(() => abrirNoSeLeyo(texto)),
  sinSenal() {
    const ver = () => abrirHoja({ titulo: 'Constancia', cuerpo: '<div class="aviso warn"><strong>Sin señal:</strong> se lee cuando vuelva, y queda en “Por revisar”.</div>',
      pie: '<button type="button" class="btn btn-primario btn-bloque" data-ok>Entendido</button>', alMontar: h => h.querySelector('[data-ok]').addEventListener('click', cerrarHojaYVolver) });
    if (hayHojaAbierta()) luego(ver); else ver();
  },
  enCola: () => aviso('La constancia te espera en “Por revisar”'),
  perdida: texto => aviso(texto ? `No se pudo leer lo que compartiste: ${minuscula(texto)}` : 'No se pudo leer lo que compartiste', { ms: 8000 }),
};

function abrirNoSeLeyo(texto) {
  abrirHoja({
    titulo: 'Constancia',
    cuerpo: tarjeta(`<span class="rv-campana" aria-hidden="true">${icono.buscar(19)}</span>`, 'No se pudo leer', texto || 'La imagen salió cortada o no es un pago', '', dosBotones('Escribirlo yo', 'Cancelar')),
    alMontar: hoja => conectar(hoja, { '[data-si]': () => luego(() => abrirRegistro()), '[data-no]': cerrarHojaYVolver }),
  });
}

/* ---------- Qué mostrar ---------- */
export function abrirConstancia(l) {
  if (l.tipo === 'saldo') return abrirSaldo(l);
  l = desdeElOrigen(l, estado.usuario?.nombre);
  const e = entender(l);
  if (e.guardado) return abrirGuardada(l, e);
  if (e.propio) return e.movRepetido ? abrirMismo(l, e, `De ${corta(e.cuenta)} a ${corta(e.entra)}`, 'cuenta_movs', e.movRepetido) : abrirQuien(l, e);
  if (e.repetido) return abrirMismo(l, e, e.repetido.descripcion, 'transacciones', e.repetido);
  return abrirPago(l, e);
}

/** Cómo se ve en la lista de "Por revisar" (la que se leyó al volver la señal). */
export const resumenConstancia = l => l.tipo === 'saldo'
  ? { logo: logoApp(l.app), titulo: `Saldo de ${APP[l.app] || 'tu cuenta'}`, meta: 'Leído de tu captura', cifra: soles(l.cent) }
  : { logo: logoApp(l.app), titulo: l.quien || 'Pago', meta: `Constancia de ${APP[l.app] || 'pago'} · ${/^(Hoy|Ayer)/.test(cuando(l)) ? minuscula(cuando(l)) : cuando(l)}`, cifra: monto(l) };

/** Al decidir: sale de "Por revisar". Deshacer la devuelve si estaba ahí. */
async function cerrar(l) {
  const estaba = estado.constancias.some(x => x.id === l.id);
  await quitarConstancia(l.id);
  return async () => { if (estaba) await agregarConstancia(l); };
}
const conDeshacer = fn => ({ accion: 'Deshacer', ms: 8000, alAccion: fn });

/* ---------- Ya estaba ---------- */
function abrirGuardada(l, { guardado }) {
  const gasto = guardado.tabla === 'transacciones', f = guardado.fila;
  abrirHoja({
    titulo: 'Constancia',
    cuerpo: `${tarjeta(logoApp(l.app), gasto ? f.descripcion : l.quien || 'Entre tus cuentas', fechaCorta(f.fecha), monto(l))}
      <div class="aviso bien"><strong>Esta constancia ya la guardaste.</strong> Tiene el mismo número de operación. <button type="button" class="ct-ver" data-ver>${gasto ? `Ver el ${f.tipo.toLowerCase()}` : 'Ver en tu cuenta'}</button></div>`,
    pie: '<button type="button" class="btn btn-primario btn-bloque" data-ok>Listo</button>',
    alMontar: hoja => conectar(hoja, {
      '[data-ok]': async () => { await cerrar(l); cerrarHojaYVolver(); },
      '[data-ver]': async () => { await cerrar(l); luego(() => { if (gasto) abrirRegistro(f); else location.hash = `#/cuentas?c=${f.de_id || f.a_id}`; }); },
    }),
  });
}

function abrirMismo(l, e, nombre, tabla, fila) {
  abrirHoja({
    titulo: 'Constancia',
    cuerpo: tarjeta(logoApp(l.app), `¿Es “${nombre}”?`, `Ya anotaste ${monto(l)} ${minuscula(fechaCorta(fila.fecha))}`, monto(l), dosBotones('Sí, es el mismo', 'Es otro')),
    alMontar: hoja => conectar(hoja, {
      '[data-no]': () => luego(() => tabla === 'transacciones' ? abrirPago(l, e) : abrirQuien(l, e)),
      '[data-si]': async () => {
        // Queda con su número de operación: si se comparte otra vez, se reconoce
        const antes = { id: fila.id, notas: fila.notas || '', ...(tabla === 'transacciones' ? { cuenta_id: fila.cuenta_id || '', canal: fila.canal || '', hora: fila.hora || '' } : {}) };
        const cuenta = tabla === 'transacciones' && !fila.cuenta_id && !fila.tarjeta_id ? e.cuenta || e.entra : null;
        const volver = await cerrar(l);
        await decidir(e.juntos, 'repetido', fila.id, [{ tabla, datos: { id: fila.id, notas: conNota(fila.notas, l), ...(cuenta ? { cuenta_id: cuenta.id } : {}),
          ...(tabla === 'transacciones' && l.hora && !fila.hora && fila.fecha === l.fecha ? { hora: l.hora } : {}) } }]);
        cerrarHojaYVolver();
        aviso(`Es “${nombre}”: no se repite`, conDeshacer(async () => { await deshacer(e.juntos); await guardarJuntos([{ tabla, datos: antes }]); await volver(); }));
      },
    }),
  });
}
const conNota = (notas, l) => [String(notas || '').trim(), notaOperacion(l.operacion)].filter(Boolean).join(' · ').slice(0, 200);

/* ---------- ¿Lo pasaste tú o te pagó otra persona? ---------- */
function abrirQuien(l, e) {
  const destino = APP[l.destino] || (e.entra ? corta(e.entra) : ''), de = APP[l.app] || 'Pago';
  const otra = !!e.quienPago, yo = e.quienPago === null;
  abrirHoja({
    titulo: 'Constancia',
    cuerpo: `
      ${tarjeta(logoApp(l.app), destino ? `${de} a tu ${destino}` : `${de} a tu nombre`, `A tu nombre · ${/^(Hoy|Ayer)/.test(cuando(l)) ? minuscula(cuando(l)) : cuando(l)}`, monto(l))}
      <p class="rv-pregunta" id="ctQ">¿Lo pasaste tú o te pagó otra persona?</p>
      <div class="cp-botones" role="group" aria-labelledby="ctQ">
        <button type="button" class="btn ${otra ? 'btn-primario' : 'btn-borde'} btn-bloque" data-otra>Me pagó otra persona</button>
        <button type="button" class="btn ${yo ? 'btn-primario' : 'btn-borde'} btn-bloque" data-yo>Lo pasé yo, entre mis cuentas</button>
      </div>
      ${otra ? `<div class="aviso bien">${esc(destino || 'Tu app')} avisó que <strong>te pagó ${esc(e.quienPago)}</strong> a esa hora. Por eso la primera opción va resaltada.</div>`
        : yo ? '<div class="aviso bien">Los avisos de esa hora dicen que lo pasaste tú. Por eso la segunda opción va resaltada.</div>' : ''}
      <p class="ayuda tj-nota">Si te pagaron, es ingreso. Si lo pasaste tú, solo cambia de cuenta.</p>
      <button type="button" class="btn btn-texto" data-tocayo>No soy yo: le pagué a alguien con mi nombre</button>`,
    alMontar: hoja => conectar(hoja, {
      '[data-otra]': () => luego(() => abrirPago({ ...l, sentido: 'entro', quien: e.quienPago || '' }, { ...e, cuenta: null })),
      '[data-yo]': () => traspasar(l, e),
      '[data-tocayo]': () => luego(() => abrirPago(l, { ...e, juntos: [] })),
    }),
  });
}

async function traspasar(l, e) {
  const guardar = async datos => {
    const id = nuevoId(), volver = await cerrar(l);
    await decidir(e.juntos, 'traspaso', id, [{ tabla: 'cuenta_movs', datos: { ...datos, id, notas: conNota('', l) } }]);
    aviso(`${soles(datos.monto_cent)} cambiaron de lugar: no es gasto ni ingreso`,
      conDeshacer(async () => { await deshacer(e.juntos, [{ tabla: 'cuenta_movs', id }]); await volver(); }));
  };
  if (e.cuenta && e.entra && e.cuenta.id !== e.entra.id && !l.usd) {
    await guardar({ tipo: 'traspaso', fecha: l.fecha, monto_cent: l.cent, de_id: e.cuenta.id, a_id: e.entra.id });
    cerrarHojaYVolver();
  } else {
    luego(() => abrirTraspaso({ de: e.cuenta?.id, a: e.entra?.id, monto_cent: l.usd ? 0 : l.cent, fecha: l.fecha, alGuardar: guardar }));
  }
}

/* ---------- El pago, lleno ---------- */
function abrirPago(l, e) {
  const tipo = l.sentido === 'entro' ? 'Ingreso' : 'Gasto', cuenta = tipo === 'Ingreso' ? e.entra : e.cuenta;
  const f = { categoria: categoriaHabitual(l.quien, tipo) || (tipo === 'Ingreso' ? 'Otros Ingresos' : null), fecha: l.fecha, todas: false };
  const conPlin = tipo === 'Gasto' && ['interbank', 'plin'].includes(l.app);
  const duda = k => l.dudosos.includes(k);
  const aqui = tipo === 'Gasto' && l.hora && Math.abs(Date.now() - new Date(`${l.fecha}T${l.hora}:00`).getTime()) < RECIENTE;
  const negocios = tipo === 'Ingreso' && !l.usd ? estado.negocios.filter(n => !n.archivado) : [];
  const dudoso = (k, texto) => `<p class="ct-duda" id="d-${k}"${duda(k) ? '' : ' hidden'}>${texto}</p>`;
  abrirHoja({
    titulo: `Constancia de ${APP[l.app] || 'pago'}`,
    cuerpo: `
      <form id="fCt" novalidate autocomplete="off">
        <div class="aviso bien"><strong>Leído de tu constancia.</strong> Revísalo antes de guardar.</div>
        ${l.usd ? `<div class="aviso warn">Está en dólares (${dolares(l.cent)}). Escribe cuánto ${tipo === 'Gasto' ? 'salió' : 'entró'} en soles.</div>` : ''}
        <div><div class="monto-grande ct-monto"><span aria-hidden="true">S/</span>
          <input id="ctMonto" inputmode="decimal" placeholder="0.00" aria-label="Monto" aria-describedby="d-monto eMonto" value="${l.usd ? '' : centimosATexto(l.cent)}" /></div>
          ${dudoso('monto', 'No se lee bien: confírmalo')}<div id="eMonto" class="error-campo" aria-live="polite"></div></div>
        <div><label class="ct-campo"><span>Descripción</span>
          <input id="ctDesc" maxlength="120" value="${esc(l.quien || (tipo === 'Ingreso' ? `Me pagaron por ${APP[l.destino] || APP[l.app] || 'transferencia'}` : ''))}" placeholder="¿En qué fue?" aria-describedby="d-quien eDesc" />
          ${dudoso('quien', 'No se lee bien: confírmalo')}</label><div id="eDesc" class="error-campo" aria-live="polite"></div></div>
        <fieldset class="campo" style="border:0;padding:0;margin:0"><legend class="etiqueta" style="margin-bottom:8px">Categoría</legend>
          <div id="ctCats" class="chips" role="radiogroup" aria-describedby="eCat"></div><div id="eCat" class="error-campo" aria-live="polite"></div></fieldset>
        <div id="ctPago"></div><div id="ePago" class="error-campo" aria-live="polite" tabindex="-1"></div>
        <label class="ct-campo" style="position:relative"><span>Fecha</span><strong id="ctFechaTxt"></strong>
          ${dudoso('fecha', 'No se lee bien: confírmala')}
          <input id="ctFecha" type="date" value="${f.fecha}" max="${hoyISO()}" aria-label="Fecha" class="ct-fecha" /></label>
        ${aqui ? '<div class="campo"><span class="etiqueta">Lugar</span><div id="ctLugar"></div></div>' : ''}
        ${negocios.length ? `<button type="button" class="btn btn-texto" data-cliente>Es el pago de un cliente de ${esc(negocios.length === 1 ? negocios[0].nombre : 'tu negocio')}</button>` : ''}
      </form>`,
    pie: `<button type="submit" form="fCt" class="btn btn-primario btn-bloque" id="ctGuardar">Guardar</button>
      ${tipo === 'Gasto' && !aqui ? '<p class="ayuda">Sin lugar si el pago fue hace rato: ya no estás ahí.</p>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s), inMonto = $('#ctMonto'), inDesc = $('#ctDesc');
      const pintarFecha = () => { $('#ctFechaTxt').textContent = fechaBoton(f.fecha); };
      const pintarCats = () => {
        const todas = categoriasFrecuentes(estado.transacciones, tipo, categoriasDe(tipo));
        let xs = f.todas ? todas : todas.slice(0, CHIPS);
        if (f.categoria && !xs.includes(f.categoria)) xs = [f.categoria, ...xs.slice(0, CHIPS - 1)];
        $('#ctCats').innerHTML = xs.map(c => `<button type="button" class="chip" role="radio" aria-checked="${c === f.categoria}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')
          + (todas.length > xs.length ? '<button type="button" class="chip" data-todas>Todas…</button>' : '');
      };
      const pago = montarCampoPago($('#ctPago'), { inicial: { cuenta_id: cuenta?.id || '', canal: conPlin ? 'plin' : '' }, nuevo: true, fecha: f.fecha, tipo, monto: () => aCentimos(inMonto.value) || 0, alCambiar: () => { $('#ePago').textContent = ''; } });
      const lugar = aqui ? montarCampoLugar($('#ctLugar')) : null;
      pintarFecha(); pintarCats();
      // Al corregir un dato ya no es dudoso
      const tocado = (input, k, e_) => input.addEventListener('input', () => { $(`#d-${k}`).hidden = true; if (e_) $(e_).textContent = ''; });
      tocado(inMonto, 'monto', '#eMonto'); tocado(inDesc, 'quien', '#eDesc');
      inMonto.addEventListener('input', () => pago.refrescar());
      $('#ctFecha').addEventListener('change', ev => { if (ev.target.value) { f.fecha = ev.target.value; pago.ponerFecha(f.fecha); pintarFecha(); $('#d-fecha').hidden = true; } });
      $('#ctCats').addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if ('todas' in b.dataset) f.todas = true; else { f.categoria = b.dataset.cat; $('#eCat').textContent = ''; }
        pintarCats();
      });
      $('[data-cliente]')?.addEventListener('click', () => luego(() => abrirCliente({
        avisos: e.juntos, pago: { sentido: 'entro', cent: aCentimos(inMonto.value) || l.cent, usd: false, quien: l.quien }, cuenta, fecha: f.fecha, nota: notaOperacion(l.operacion), alDecidir: () => cerrar(l),
      }, negocios)));
      $('#fCt').addEventListener('submit', async ev => {
        ev.preventDefault();
        const cent = aCentimos(inMonto.value), descripcion = inDesc.value.trim();
        let malo = null;
        const mal = (caja, texto, foco) => { $(caja).textContent = texto; malo = malo || foco || $(caja); };
        if (!cent || cent <= 0) mal('#eMonto', 'Escribe un monto mayor a 0 (ej: 12.50)', inMonto);
        if (!descripcion) mal('#eDesc', 'Escribe una descripción', inDesc);
        if (!f.categoria) mal('#eCat', 'Elige una categoría');
        const malPago = pago.error();
        if (malPago) mal('#ePago', malPago);
        if (malo) { malo.scrollIntoView({ block: 'center', behavior: 'smooth' }); malo.focus?.(); return; }
        const btn = $('#ctGuardar');
        btn.disabled = true;
        try {
          const con = pago.hay ? pago.valor() : {};
          const fila = await guardarTransaccion({
            ...con, tipo, descripcion, monto_cent: cent, categoria: f.categoria, fecha: f.fecha,
            ubicacion: lugar ? await lugar.valor(f.categoria) : null,
            usd_cent: 0, notas: conNota(conPlin ? 'Plin' : '', l), hora: f.fecha === l.fecha ? l.hora || '' : '',
          });
          pago.recordar();
          if (e.juntos.length) await decidir(e.juntos, tipo === 'Gasto' ? 'gasto' : 'ingreso', fila.id);
          const volver = await cerrar(l);
          cerrarHojaYVolver();
          aviso(`${tipo} de ${soles(cent)} guardado en ${f.categoria}`, conDeshacer(async () => { await deshacer(e.juntos, [{ tabla: 'transacciones', id: fila.id }, { tabla: 'cuenta_movs', id: idPaso(fila) }]); await volver(); }));
        } catch (err) {
          console.error(err);
          aviso('No se pudo guardar. Inténtalo de nuevo.');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- El saldo de una captura ---------- */
function abrirSaldo(l, elegida = null) {
  const c = elegida || (l.app ? cuentaDeApp(l.app === 'plin' ? 'interbank' : l.app, misCuentas()) : null);
  if (!c && !APP[l.app]) return abrirDeCual(l);
  const nombre = c ? corta(c) : APP[l.app];
  abrirHoja({
    titulo: 'Tu saldo',
    cuerpo: `${tarjeta(c ? logoCuenta(c) : logoApp(l.app), nombre, 'Leído de tu captura', soles(l.cent), dosBotones('Sí, ese es mi saldo', 'Corregir'))}
      ${l.dudosos.includes('monto') ? '<div class="aviso warn">La captura tiene más de un monto o no se lee bien: confirma que sea este.</div>' : ''}
      <p class="ayuda tj-nota">${c ? 'Se compara con lo que dice la app.' : `Se agrega ${esc(nombre)} a tus cuentas con ese saldo.`}</p>`,
    alMontar: hoja => conectar(hoja, {
      '[data-si]': async () => {
        await cerrar(l);
        if (c) return luego(() => abrirComprobar(c, { real: l.cent, captura: true }));
        await crearCuenta(l.app === 'plin' ? 'interbank' : l.app, l.cent);
        cerrarHojaYVolver();
        aviso(`${nombre}: empieza con ${soles(l.cent)}`);
      },
      '[data-no]': async () => { await cerrar(l); luego(() => c ? abrirComprobar(c, { real: l.cent }) : abrirCuentaNueva(l.app === 'plin' ? 'interbank' : l.app, l.cent)); },
    }),
  });
}

function abrirDeCual(l) {
  const mias = misCuentas().filter(c => c.clase !== 'efectivo');
  abrirHoja({
    titulo: '¿De qué cuenta es?',
    cuerpo: `<p class="ayuda" style="text-align:left">La captura dice ${soles(l.cent)}, pero no de qué cuenta.</p>
      <div class="lista">${mias.map(c => `<button type="button" class="mov" data-cta="${esc(c.id)}">${logoCuenta(c)}<span class="izq"><span class="desc" style="display:block">${esc(corta(c))}</span></span><span class="der c-muted">${icono.der(18)}</span></button>`).join('')}
        <button type="button" class="mov" data-nueva><span class="logo-l claro" aria-hidden="true">${icono.mas(19)}</span><span class="izq"><span class="desc" style="display:block">Agregar otra cuenta</span></span><span class="der c-muted">${icono.der(18)}</span></button></div>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-cta]').forEach(b => b.addEventListener('click', () => luego(() => abrirSaldo(l, mias.find(c => c.id === b.dataset.cta)))));
      hoja.querySelector('[data-nueva]').addEventListener('click', async () => { await cerrar(l); luego(abrirAgregar); });
    },
  });
}
