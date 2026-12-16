/* ============================================================
   FINANZAS E&K v2 — Arranque, navegación y marco de la app
   ============================================================ */

import { estado, alCambiar, avisar, cargarLocal, trasGuardar } from './estado.js';
import { leerMeta, guardarMeta, leerTodo, borrarTodo, TABLAS_GENERICAS } from './db.js';
import { api, postJSON, alPerderSesion } from './api.js';
import { sincronizar, iniciarSincronizacion } from './sync.js';
import { nombreMes, sumarMeses, mesActual, mesCorto, esc } from './formato.js';
import { icono, chipIcono } from './iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso, hayHojaAbierta, conOjo } from './ui.js';
import { vistaEntrar } from './vistas/entrar.js';
import { vistaInicio } from './vistas/inicio.js';
import { vistaMovimientos } from './vistas/movimientos.js';
import { vistaPresupuesto } from './vistas/presupuesto.js';
import { vistaEventos } from './vistas/eventos.js';
import { vistaProductos } from './vistas/productos.js';
import { iniciarVersion, pintarVersion, buscarVersion, actualizar, versionNueva, versionActual, fechaVersion } from './version.js';
import { vistaTarjeta } from './vistas/tarjeta.js';
import { vistaCuentas } from './vistas/cuentas.js';
import { vistaRevisar } from './vistas/por-revisar.js';
import { traerAvisos } from './revisar.js';
import { vistaMapa } from './vistas/mapa.js';
import { vistaRutas } from './vistas/rutas.js';
import { vistaNegocios, negocioAbierto } from './vistas/negocios.js';
import { abrirVenta } from './vistas/venta.js';
import { exportarMes, exportarHistorial } from './exportar.js';
import { abrirExcelNegocio } from './vistas/negocio-excel.js';
import { abrirRegistro } from './vistas/registro.js';
import { iniciarCompartir, vaciarCompartidos } from './compartir.js';
import { pantallaCompartir } from './vistas/constancia.js';
import { abrirPagoRapido } from './vistas/pago-rapido.js';
import { esAppAndroid, iniciarAvisos, abrirPagosAutomaticos } from './android.js';

// `mas`: en el celular no van en la barra de abajo sino en el menú "Más"
// (en la computadora, con la barra lateral, se ven todas).
// `dentro`: no tiene entrada propia, se llega desde otra sección.
const RUTAS = {
  inicio:      { titulo: 'Inicio',      icono: icono.inicio,      vista: vistaInicio,      mes: true },
  movimientos: { titulo: 'Movimientos', icono: icono.lista,       vista: vistaMovimientos, mes: true },
  negocios:    { titulo: 'Negocios',    icono: icono.tienda,      vista: vistaNegocios,    mes: true },
  presupuesto: { titulo: 'Presupuesto', icono: icono.presupuesto, vista: vistaPresupuesto, mes: true },
  cuentas:     { titulo: 'Cuentas y tarjetas', icono: icono.tarjeta, vista: vistaCuentas, mes: false, mas: 'Cuánto tienes en cada una y cuánto debes' },
  tarjeta:     { titulo: 'Tarjeta de crédito', icono: icono.tarjeta, vista: vistaTarjeta, mes: false, dentro: 'cuentas' },
  revisar:     { titulo: 'Por revisar',  icono: icono.campana,     vista: vistaRevisar,     mes: false, dentro: 'inicio' },
  mapa:        { titulo: 'Dónde gastas', icono: icono.pin,         vista: vistaMapa,        mes: true, mas: 'Mapa de tus gastos por lugar' },
  rutas:       { titulo: 'Rutas',       icono: icono.ruta,        vista: vistaRutas,       mes: true, mas: 'Tus viajes de siempre y cuánto gastas en ellos' },
  productos:   { titulo: 'Productos',   icono: icono.bolsa,       vista: vistaProductos,   mes: true, mas: 'Precios y boletas del súper' },
  eventos:     { titulo: 'Eventos',     icono: icono.etiqueta,    vista: vistaEventos,     mes: false, mas: 'Viajes, cumpleaños y gastos agrupados' },
};

const raiz = document.getElementById('app');
let rutaActual = null;
let hashActual = '';

const rutaDeHash = () => {
  const r = location.hash.replace(/^#\/?/, '').split('?')[0];
  return RUTAS[r] ? r : 'inicio';
};

/* ---------- Marco ---------- */
function montarMarco() {
  raiz.innerHTML = `
    <div class="app">
      <header class="topbar">
        <div class="topbar-in">
          <div class="topbar-titulo" id="titulo"></div>
          <div style="display:flex;align-items:center;gap:4px">
            <button type="button" id="estadoSync" class="estado" aria-live="polite"></button>
            <button type="button" id="btnCuenta" class="btn-icono" aria-label="Mi cuenta"></button>
          </div>
        </div>
      </header>
      <div id="bannerOff" class="aviso warn" style="margin:12px 16px 0;max-width:608px;align-self:center;width:calc(100% - 32px)" hidden role="status"></div>
      <main id="vista" class="vista" tabindex="-1"></main>
      <button type="button" class="fab" id="fab" aria-label="Nuevo movimiento">${icono.mas(26)}<span class="fab-texto" aria-hidden="true">Nuevo movimiento</span></button>
      <nav class="nav" aria-label="Secciones">
        <div class="nav-in">
          <div class="nav-marca" aria-hidden="true"><span class="nav-logo">${icono.logo(20)}</span><span>Finanzas E&amp;K</span></div>
          ${Object.entries(RUTAS).filter(([, r]) => !r.dentro).map(([id, r]) => `<a href="#/${id}" data-ruta="${id}"${r.mas ? ' data-mas' : ''}>${r.icono(22)}<span>${r.titulo}</span></a>`).join('')}
          <button type="button" class="nav-mas" id="navMas" aria-haspopup="dialog">${icono.masOpciones(22)}<span>Más</span></button>
        </div>
      </nav>
    </div>`;

  // Dentro de un negocio el botón + registra una venta; en el resto, un movimiento
  document.getElementById('fab').addEventListener('click', () => {
    const neg = rutaActual === 'negocios' ? negocioAbierto() : '';
    if (neg && estado.negocios.some(n => n.id === neg)) abrirVenta(neg); else abrirRegistro();
  });
  document.getElementById('estadoSync').addEventListener('click', () => sincronizar());
  document.getElementById('btnCuenta').addEventListener('click', abrirCuenta);
  document.getElementById('navMas').addEventListener('click', abrirMas);
  pintarVersion();
  document.getElementById('titulo').addEventListener('click', e => {
    const b = e.target.closest('[data-mes]');
    if (!b) return;
    estado.mes = b.dataset.mes === 'hoy' ? mesActual() : sumarMeses(estado.mes, Number(b.dataset.mes));
    avisar();
  });
}

function pintarMarco() {
  const r = RUTAS[rutaActual];
  const titulo = document.getElementById('titulo');
  if (r.mes) {
    const esHoy = estado.mes === mesActual();
    titulo.innerHTML = `
      <div class="mes-nav">
        <button type="button" class="btn-icono" data-mes="-1" aria-label="Mes anterior">${icono.izq(20)}</button>
        <h1 class="mes" ${esHoy ? '' : 'role="button" tabindex="0" data-mes="hoy" title="Volver al mes actual"'}>${esc(nombreMes(estado.mes))}</h1>
        <button type="button" class="btn-icono" data-mes="1" aria-label="Mes siguiente">${icono.der(20)}</button>
      </div>`;
  } else {
    titulo.innerHTML = `<h1 style="padding-left:4px">${esc(r.titulo)}</h1>`;
  }
  document.querySelectorAll('[data-ruta]').forEach(a => {
    if (a.dataset.ruta === (r.dentro || rutaActual)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  // En el celular, "Más" se marca cuando estás en una sección que vive ahí
  document.getElementById('navMas').classList.toggle('actual', !!RUTAS[r.dentro || rutaActual].mas);

  const inicial = (estado.usuario?.nombre || '?').trim().charAt(0).toUpperCase();
  document.getElementById('btnCuenta').innerHTML =
    `<span style="width:32px;height:32px;border-radius:50%;background:var(--primary-soft);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;color:var(--primary-text)">${esc(inicial)}</span>`;

  // Botón +: "Nueva venta" dentro de un negocio
  const enNegocio = rutaActual === 'negocios' && estado.negocios.some(n => n.id === negocioAbierto());
  const fab = document.getElementById('fab');
  fab.hidden = rutaActual === 'revisar';   // taparía los botones de cada pago
  const textoFab = enNegocio ? 'Nueva venta' : 'Nuevo movimiento';
  if (fab.getAttribute('aria-label') !== textoFab) {
    fab.setAttribute('aria-label', textoFab);
    fab.querySelector('.fab-texto').textContent = textoFab;
  }

  pintarSync();
}

function pintarSync() {
  const el = document.getElementById('estadoSync');
  if (!el) return;
  const n = estado.pendientes.size;
  const modo = estado.sync.modo;
  let clase = 'estado ok', texto = 'Al día';
  if (!navigator.onLine || modo === 'off') { clase = 'estado pend'; texto = n ? `Sin señal · ${n}` : 'Sin señal'; }
  else if (modo === 'sync') { clase = 'estado sync'; texto = 'Sincronizando'; }
  else if (modo === 'err') { clase = 'estado err'; texto = 'Reintentar'; }
  else if (n) { clase = 'estado pend'; texto = `${n} por enviar`; }
  el.className = clase;
  el.textContent = texto;
  el.setAttribute('aria-label', `Estado: ${texto}. Toca para sincronizar.`);

  const banner = document.getElementById('bannerOff');
  const sinSenal = !navigator.onLine || modo === 'off';
  banner.hidden = !sinSenal;
  if (sinSenal) banner.innerHTML = n
    ? `<strong>Sin conexión.</strong> ${n} cambio${n > 1 ? 's están guardados' : ' está guardado'} en el teléfono y se enviará${n > 1 ? 'n' : ''} solo${n > 1 ? 's' : ''} al volver la señal.`
    : '<strong>Sin conexión.</strong> Puedes seguir registrando; se enviará al volver la señal.';
}

function pintarVista() {
  if (!estado.usuario) return;
  const nueva = rutaDeHash();
  const vista = document.getElementById('vista');
  if (nueva !== rutaActual || location.hash !== hashActual) {
    hashActual = location.hash;
    rutaActual = nueva;
    vista.innerHTML = '';
    window.scrollTo(0, 0);
  }
  pintarMarco();
  RUTAS[rutaActual].vista(vista);
}

/* ---------- Menú "Más" (celular) ---------- */
function abrirMas() {
  const filas = Object.entries(RUTAS).filter(([, r]) => r.mas).map(([id, r]) => `
    <a class="mov" href="#/${id}" data-ir="${id}"${id === rutaActual ? ' aria-current="page"' : ''}>
      ${chipIcono(r.icono(20))}
      <span class="izq"><span class="desc" style="display:block">${esc(r.titulo)}</span><span class="meta" style="display:block">${esc(r.mas)}</span></span>
      <span class="der c-muted">${icono.der(18)}</span>
    </a>`).join('');
  abrirHoja({
    titulo: 'Más',
    cuerpo: `
      <div class="lista">${filas}
        ${esAppAndroid() ? `<button type="button" class="mov" id="masAvisos">
          ${chipIcono(icono.tendenciaSube(20))}
          <span class="izq"><span class="desc" style="display:block">Pagos automáticos</span><span class="meta" style="display:block">Avisos de Yape, BCP, Interbank y Sip</span></span>
          <span class="der c-muted">${icono.der(18)}</span>
        </button>` : ''}
        <div class="mov-doble">
          <button type="button" class="mov" id="masCuenta">
            ${chipIcono(icono.cuenta(20), 'neutro')}
            <span class="izq"><span class="desc" style="display:block">Mi cuenta</span><span class="meta" style="display:block">${versionNueva() ? '<span class="punto" aria-hidden="true"></span>Hay una versión nueva' : 'Apariencia, Excel, contraseña y sesión'}</span></span>
            ${versionNueva() ? '' : `<span class="der c-muted">${icono.der(18)}</span>`}
          </button>
          ${versionNueva() ? '<button type="button" class="btn-texto" data-actualizar>Actualizar</button>' : ''}
        </div>
      </div>`,
    alMontar: hoja => {
      // Cierra la hoja (vuelve atrás en el historial) y luego navega
      hoja.querySelectorAll('[data-ir]').forEach(a => a.addEventListener('click', e => {
        e.preventDefault();
        window.addEventListener('popstate', () => { location.hash = '#/' + a.dataset.ir; }, { once: true });
        cerrarHojaYVolver();
      }));
      hoja.querySelector('[data-actualizar]')?.addEventListener('click', actualizar);
      hoja.querySelector('#masCuenta').addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(abrirCuenta, 300); });
      hoja.querySelector('#masAvisos')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(abrirPagosAutomaticos, 300); });
    },
  });
}

/* ---------- Cuenta ---------- */
function abrirCuenta() {
  const u = estado.usuario;
  const ultima = estado.sync.ultima ? new Date(estado.sync.ultima).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' }) : 'todavía no';
  abrirHoja({
    titulo: 'Mi cuenta',
    cuerpo: `
      <div>
        <div style="font-size:17px;font-weight:650">${esc(u.nombre)}</div>
        <div class="ayuda">${esc(u.email)}</div>
      </div>
      <div class="lista">
        <div class="mov" style="cursor:default"><span class="izq"><span class="desc" style="display:block">Última sincronización</span><span class="meta" style="display:block">${esc(ultima)}</span></span></div>
        <div class="mov" style="cursor:default" id="cVersion" aria-live="polite"></div>
        <div class="mov" style="cursor:default"><span class="izq"><span class="desc" style="display:block">Cambios por enviar</span><span class="meta" style="display:block">${estado.pendientes.size || 'Ninguno'}</span></span></div>
        ${estado.miembros.length ? `<div class="mov" style="cursor:default"><span class="izq"><span class="desc" style="display:block">Familia</span><span class="meta" style="display:block">${estado.miembros.map(m => esc(m.nombre)).join(' y ')}</span></span></div>` : ''}
        <button type="button" class="mov" id="cClave"><span class="izq"><span class="desc" style="display:block">Cambiar contraseña</span><span class="meta" style="display:block">Cierra la sesión en tus otros equipos</span></span><span class="der c-muted">${icono.der(18)}</span></button>
      </div>
      <div class="card" style="padding:14px">
        <div id="cTemaEt" style="font-size:14px;font-weight:650;margin-bottom:10px">Apariencia</div>
        <div class="segmento" role="radiogroup" aria-labelledby="cTemaEt">
          ${[['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']].map(([v, n]) =>
            `<button type="button" role="radio" data-tema="${v}" aria-checked="${window.temaApp?.actual() === v}">${n}</button>`).join('')}
        </div>
        <p class="ayuda" style="margin-top:8px">Automático sigue el modo de tu celular. Se guarda solo en este equipo.</p>
      </div>
      <div class="card" style="padding:14px">
        <div style="font-size:14px;font-weight:650;margin-bottom:10px">Descargar en Excel</div>
        <div class="dos-botones">
          <button type="button" class="btn btn-secundario" id="cXlsMes">${icono.descarga(18)}${esc(mesCorto(estado.mes).replace(/^./, c => c.toUpperCase()) + ' ' + estado.mes.slice(0, 4))}</button>
          <button type="button" class="btn btn-secundario" id="cXlsTodo">${icono.descarga(18)}Todo</button>
        </div>
        <p class="ayuda" style="margin-top:8px">Movimientos, presupuesto, resumen por mes y productos.</p>
        ${estado.negocios.filter(n => !n.archivado).map(n => `<button type="button" class="btn btn-texto btn-excel" data-xls-negocio="${esc(n.id)}">${icono.descarga(18)}${esc(n.nombre)}</button>`).join('')}
      </div>
      <p id="cMsg" class="ayuda" aria-live="polite"></p>`,
    pie: `
      <button type="button" class="btn btn-secundario btn-bloque" id="cSync">Sincronizar ahora</button>
      <button type="button" class="btn btn-peligro btn-bloque" id="cSalir">${icono.salir(18)}Cerrar sesión</button>`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-tema]').forEach(b => b.addEventListener('click', () => {
        window.temaApp?.elegir(b.dataset.tema);
        hoja.querySelectorAll('[data-tema]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      }));
      const caja = hoja.querySelector('#cVersion');
      const linea = (titulo, meta, boton = '') => {
        caja.innerHTML = `<span class="izq"><span class="desc" style="display:block">${titulo}</span><span class="meta" style="display:block">${meta}</span></span>${boton}`;
      };
      const b = (attr, t) => `<button type="button" class="btn-texto" ${attr}>${t}</button>`;
      const pintarVer = modo => {
        const n = versionNueva(), a = versionActual();
        if (modo === 'buscando') linea('Buscando…', 'Necesita internet');
        else if (n) linea('Hay una versión nueva', esc(n.novedades || 'Tarda unos segundos'), b('data-actualizar', 'Actualizar'));
        else if (modo === 'error') linea('No se pudo comprobar', 'Revisa tu internet e inténtalo otra vez', b('data-buscar', 'Reintentar'));
        else if (modo === 'aldia') linea('Estás al día', 'Comprobado hace un momento', b('data-buscar', 'Buscar'));
        else linea('Versión de la app', a ? `${esc(fechaVersion(a))} · ${esc(a.version)}<br><span class="pildora bien">Estás al día</span>` : 'Sin datos todavía', b('data-buscar', 'Buscar'));
      };
      pintarVer();
      caja.addEventListener('click', async e => {
        if (e.target.closest('[data-actualizar]')) actualizar();
        else if (e.target.closest('[data-buscar]')) { pintarVer('buscando'); pintarVer(await buscarVersion()); }
      });
      hoja.querySelector('#cClave').addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(abrirCambioClave, 300); });
      hoja.querySelector('#cXlsMes').addEventListener('click', () => exportarMes());
      hoja.querySelector('#cXlsTodo').addEventListener('click', () => exportarHistorial());
      hoja.querySelectorAll('[data-xls-negocio]').forEach(b => b.addEventListener('click', () => {
        const n = estado.negocios.find(x => x.id === b.dataset.xlsNegocio);
        if (n) { cerrarHojaYVolver(); setTimeout(() => abrirExcelNegocio(n), 300); }
      }));
      hoja.querySelector('#cSync').addEventListener('click', async () => {
        await sincronizar();
        hoja.querySelector('#cMsg').textContent = estado.sync.modo === 'ok' ? 'Todo está al día.' : 'No se pudo sincronizar. Revisa tu conexión.';
      });
      hoja.querySelector('#cSalir').addEventListener('click', async () => {
        await sincronizar();
        const pend = await leerTodo('pendientes');
        if (pend.length) {
          hoja.querySelector('#cMsg').textContent = `Tienes ${pend.length} cambio(s) sin enviar. Conéctate a internet antes de cerrar sesión para no perderlos.`;
          return;
        }
        try { await postJSON('/api/logout', {}); } catch { /* igual se limpia lo local */ }
        cerrarHojaYVolver();
        await salirLocal();
      });
    },
  });
}

/* ---------- Cambiar contraseña ---------- */
function abrirCambioClave() {
  abrirHoja({
    titulo: 'Cambiar contraseña',
    cuerpo: `
      <form id="fClave" novalidate>
        <input type="email" autocomplete="username" value="${esc(estado.usuario.email)}" hidden readonly />
        <div class="campo"><label for="kActual">Contraseña actual</label>
          <input id="kActual" class="entrada" type="password" autocomplete="current-password" maxlength="200" required /></div>
        <div class="campo"><label for="kNueva">Contraseña nueva</label>
          <input id="kNueva" class="entrada" type="password" autocomplete="new-password" minlength="10" maxlength="200" required aria-describedby="kAyuda" />
          <p class="ayuda" id="kAyuda">Al menos 10 caracteres. Una frase fácil de recordar es más segura que una palabra rara.</p></div>
        <div class="campo"><label for="kRepite">Repite la contraseña nueva</label>
          <input id="kRepite" class="entrada" type="password" autocomplete="new-password" maxlength="200" required /></div>
        <p id="kErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: `<button type="submit" form="fClave" class="btn btn-primario btn-bloque" id="kGuardar">Cambiar contraseña</button>
          <p class="ayuda">Este equipo sigue con la sesión abierta; en los demás tendrás que entrar con la nueva.</p>`,
    alMontar: hoja => {
      ['#kActual', '#kNueva', '#kRepite'].forEach(sel => conOjo(hoja.querySelector(sel)));
      setTimeout(() => hoja.querySelector('#kActual').focus(), 50);
      hoja.querySelector('#fClave').addEventListener('submit', async e => {
        e.preventDefault();
        const actual = hoja.querySelector('#kActual').value;
        const nueva = hoja.querySelector('#kNueva').value;
        const err = hoja.querySelector('#kErr');
        err.textContent = '';
        if (!actual) { err.textContent = 'Escribe tu contraseña actual.'; return; }
        if (nueva.length < 10) { err.textContent = 'La contraseña nueva debe tener al menos 10 caracteres.'; return; }
        if (nueva !== hoja.querySelector('#kRepite').value) { err.textContent = 'Las contraseñas nuevas no coinciden.'; return; }
        if (!navigator.onLine) { err.textContent = 'Necesitas internet para cambiar la contraseña.'; return; }
        const btn = hoja.querySelector('#kGuardar');
        btn.disabled = true;
        try {
          await postJSON('/api/cambiar-clave', { actual, nueva });
          cerrarHojaYVolver();
          aviso('Contraseña cambiada. Se cerró la sesión en tus otros equipos.');
        } catch (x) {
          err.textContent = x.message || 'No se pudo cambiar la contraseña.';
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- Sesión ---------- */
async function salirLocal() {
  await borrarTodo();
  estado.usuario = null;
  estado.transacciones = [];
  estado.presupuestos = [];
  estado.boletas = [];
  estado.productos = [];
  for (const t of TABLAS_GENERICAS) estado[t] = [];
  await vaciarCompartidos();
  estado.avisos = [];
  estado.pendientes = new Set();
  rutaActual = null;
  mostrarEntrar();
}

function mostrarEntrar() {
  vistaEntrar(raiz, async u => {
    // Si entra otra persona en este teléfono, se empieza limpio
    const anterior = await leerMeta('usuario');
    if (anterior && anterior.email !== u.email) await borrarTodo();
    await iniciarApp(u);
  });
}

async function iniciarApp(u) {
  estado.usuario = { email: u.email, nombre: u.nombre };
  if (u.miembros) estado.miembros = u.miembros;
  await guardarMeta('usuario', estado.usuario);
  if (u.miembros) await guardarMeta('miembros', u.miembros);
  montarMarco();
  await cargarLocal();
  // Acceso directo "Nuevo movimiento" (mantener pulsado el ícono de la app)
  if (/[?&]nuevo=1/.test(location.hash)) {
    history.replaceState(null, '', '#/inicio');
    pintarVista();
    abrirRegistro();
  } else {
    pintarVista();
  }
  iniciarSincronizacion();
  iniciarCompartir(pantallaCompartir);   // constancias compartidas desde otra app (Android)
  iniciarAvisos(abrirPagoRapido);   // trae los avisos por revisar; en la app Android, antes los sube
  // Datos frescos del usuario y la familia (sin bloquear el arranque)
  if (navigator.onLine) api('/api/yo').then(async yo => {
    estado.usuario = { email: yo.email, nombre: yo.nombre };
    estado.miembros = yo.miembros || [];
    await guardarMeta('usuario', estado.usuario);
    await guardarMeta('miembros', estado.miembros);
    avisar();
  }).catch(() => {});
}

// Si el servidor dice que la sesión ya no vale, se pide entrar de nuevo.
// Los datos y pendientes del teléfono se conservan (se envían al volver a entrar).
alPerderSesion(() => {
  if (!estado.usuario) return;
  estado.usuario = null;
  rutaActual = null;
  guardarMeta('usuario', null).catch(() => {});
  if (hayHojaAbierta()) cerrarHojaYVolver();
  mostrarEntrar();
  aviso('Tu sesión venció. Vuelve a entrar; tus datos siguen en el teléfono.', { ms: 7000 });
});

alCambiar(() => { if (estado.usuario) pintarVista(); });
trasGuardar(() => sincronizar());
window.addEventListener('hashchange', () => { if (estado.usuario) pintarVista(); });
window.addEventListener('online', pintarSync);
window.addEventListener('offline', pintarSync);

/* ---------- Arranque ---------- */
(async () => {
  iniciarVersion();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  // Se abre con lo que hay en el teléfono (funciona sin señal);
  // el servidor confirma la sesión en la primera sincronización.
  const u = await leerMeta('usuario').catch(() => null);
  const miembros = await leerMeta('miembros').catch(() => null);
  if (u) await iniciarApp({ ...u, miembros: miembros || [] });
  else mostrarEntrar();
})();
