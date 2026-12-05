/* ============================================================
   FINANZAS E&K v2 — PRUEBA TÉCNICA · App en el teléfono

   1. Todo se guarda primero en IndexedDB (el teléfono) + cola "pendientes".
   2. Si hay señal, se envía la cola al servidor y se piden los cambios
      nuevos (los del otro teléfono).
   3. Sin señal la app sigue funcionando; el service worker (sw.js)
      sirve la página desde la caché.
   ============================================================ */

const DB_NAME = 'fek-prueba';
const DB_VERSION = 1;

/* ---------- IndexedDB mínimo con promesas ---------- */
function abrirDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('registros', { keyPath: 'id' });
      db.createObjectStore('pendientes', { keyPath: 'id' }); // el último cambio de cada fila
      db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let _db;
async function tx(stores, modo, fn) {
  _db = _db || await abrirDB();
  return new Promise((resolve, reject) => {
    const t = _db.transaction(stores, modo);
    let resultado;
    Promise.resolve(fn(t)).then(
      r => { resultado = r; },
      err => { try { t.abort(); } catch { /* ya terminó */ } reject(err); }
    );
    t.oncomplete = () => resolve(resultado);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const pedir = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

const leerTodos = store => tx([store], 'readonly', t => pedir(t.objectStore(store).getAll()));
const leerMeta  = clave => tx(['meta'], 'readonly', t => pedir(t.objectStore('meta').get(clave)));

/* ---------- Ids generados en el teléfono ---------- */
function nuevoId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

/* ---------- Guardar (local primero) ---------- */
async function guardarLocal(registro) {
  await tx(['registros', 'pendientes'], 'readwrite', t => {
    t.objectStore('registros').put(registro);
    t.objectStore('pendientes').put(registro);
  });
  await pintar();
  sincronizar();
}

/* ---------- Sesión ----------
   La sesión real vive en una cookie que JavaScript no puede leer (HttpOnly).
   Aquí solo se recuerda quién entró, para poder abrir la app sin señal. */
const USUARIO_KEY = 'fek-usuario';
const leerUsuario = () => { try { return JSON.parse(localStorage.getItem(USUARIO_KEY)); } catch { return null; } };

class SinSesion extends Error {}

async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, { ...opciones, cache: 'no-store', credentials: 'same-origin' });
  if (res.status === 401 && ruta !== '/api/login') {
    // La sesión venció o se cerró: se pide entrar de nuevo.
    // Los datos y pendientes del teléfono se conservan.
    localStorage.removeItem(USUARIO_KEY);
    mostrarPantalla();
    throw new SinSesion('Sin sesión');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'El servidor respondió ' + res.status), { status: res.status });
  return data;
}

const postJSON = (ruta, body) => api(ruta, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

function mostrarPantalla() {
  const u = leerUsuario();
  $('pantallaLogin').classList.toggle('hidden', !!u);
  $('pantallaApp').classList.toggle('hidden', !u);
  if (u) $('saludo').textContent = `Hola, ${u.nombre}`;
}

let _modoRegistro = false;
function cambiarModo(registro) {
  _modoRegistro = registro;
  $('camposRegistro').classList.toggle('hidden', !registro);
  $('codigo').required = registro;
  $('nombre').required = registro;
  $('password').autocomplete = registro ? 'new-password' : 'current-password';
  $('loginTitulo').textContent = registro ? 'Crear mi cuenta' : 'Entrar';
  $('btnLogin').textContent = registro ? 'Crear cuenta y entrar' : 'Entrar';
  $('btnModo').textContent = registro ? 'Ya tengo cuenta: entrar' : 'Primera vez: crear mi cuenta';
  mensajeLogin('');
}

function mensajeLogin(texto, error = false) {
  $('loginMsg').textContent = texto;
  $('loginMsg').classList.toggle('error', error);
}

async function enviarLogin(e) {
  e.preventDefault();
  if (!navigator.onLine) { mensajeLogin('Necesitas señal para entrar la primera vez.', true); return; }
  const datos = { email: $('email').value.trim(), password: $('password').value };
  if (_modoRegistro) Object.assign(datos, { codigo: $('codigo').value.trim(), nombre: $('nombre').value.trim() });
  $('btnLogin').disabled = true;
  mensajeLogin(_modoRegistro ? 'Creando tu cuenta…' : 'Entrando…');
  try {
    const u = await postJSON(_modoRegistro ? '/api/registro' : '/api/login', datos);
    localStorage.setItem(USUARIO_KEY, JSON.stringify({ email: u.email, nombre: u.nombre }));
    $('formLogin').reset();
    cambiarModo(false);
    mostrarPantalla();
    sincronizar();
  } catch (err) {
    mensajeLogin(err.message || 'No se pudo entrar', true);
  } finally {
    $('btnLogin').disabled = false;
  }
}

async function salir() {
  // Antes de salir se intenta enviar lo pendiente, para no perder nada.
  await sincronizar();
  const pendientes = await leerTodos('pendientes');
  if (pendientes.length) {
    $('pie').textContent = `Tienes ${pendientes.length} registro(s) sin enviar. Conéctate a internet antes de salir.`;
    return;
  }
  try { await postJSON('/api/logout', {}); } catch { /* si falla, igual se borra lo local */ }
  // Al salir se borran los datos del teléfono (quedan a salvo en el servidor).
  await tx(['registros', 'pendientes', 'meta'], 'readwrite', t => {
    ['registros', 'pendientes', 'meta'].forEach(s => t.objectStore(s).clear());
  });
  localStorage.removeItem(USUARIO_KEY);
  mostrarPantalla();
  await pintar();
}

/* ---------- Sincronización ---------- */
let _sincronizando = false;
let _ultimoError = null;

async function sincronizar() {
  if (_sincronizando) return;
  if (!navigator.onLine) { await pintar(); return; }
  if (!leerUsuario()) { await pintar(); return; }
  _sincronizando = true;
  _ultimoError = null;
  pintarEstado('sync');

  try {
    // 1) Enviar lo pendiente
    const pendientes = await leerTodos('pendientes');
    if (pendientes.length) {
      const { aceptados = [], rechazados = [] } = await api('/api/cambios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cambios: pendientes.map(sinCamposLocales) }),
      });
      const enviados = new Map(pendientes.map(p => [p.id, p]));
      await tx(['pendientes'], 'readwrite', async t => {
        const store = t.objectStore('pendientes');
        // Solo se quita de la cola si nadie lo cambió mientras se enviaba
        for (const id of [...aceptados, ...rechazados.map(r => r.id)]) {
          const actual = await pedir(store.get(id));
          if (actual && actual.actualizado_en === enviados.get(id)?.actualizado_en) store.delete(id);
        }
      });
      if (rechazados.length) console.warn('Cambios rechazados por el servidor:', rechazados);
    }

    // 2) Traer lo nuevo (incluye lo del otro teléfono)
    let desde = (await leerMeta('rev')) || 0;
    let hayMas = true;
    while (hayMas) {
      const data = await api('/api/cambios?desde=' + desde);
      await tx(['registros', 'pendientes', 'meta'], 'readwrite', async t => {
        const regs = t.objectStore('registros');
        const pend = t.objectStore('pendientes');
        for (const c of data.cambios) {
          // Si aquí hay un cambio sin enviar de esa fila, el local manda
          const local = await pedir(pend.get(c.id));
          if (!local) regs.put({ ...c, borrado: c.borrado ? 1 : 0 });
        }
        t.objectStore('meta').put(data.rev, 'rev');
      });
      desde = data.rev;
      hayMas = data.hayMas;
    }
    await tx(['meta'], 'readwrite', t => t.objectStore('meta').put(new Date().toISOString(), 'ultimaSync'));
  } catch (err) {
    _ultimoError = err;
    console.error('Sincronización fallida:', err);
  } finally {
    _sincronizando = false;
    await pintar();
  }
}

function sinCamposLocales(r) {
  return { id: r.id, texto: r.texto, monto_cent: r.monto_cent, borrado: r.borrado ? 1 : 0, actualizado_en: r.actualizado_en };
}

/* ---------- Pantalla ---------- */
const $ = id => document.getElementById(id);
const soles = cent => 'S/ ' + (cent / 100).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function pintarEstado(modo, nPend = 0) {
  const el = $('estado');
  if (modo === 'nadie')     { el.className = 'chip off';  el.textContent = 'Sin sesión'; }
  else if (modo === 'sync') { el.className = 'chip off';  el.textContent = 'Sincronizando…'; }
  else if (modo === 'off')  { el.className = 'chip pend'; el.textContent = nPend ? `Sin conexión · ${nPend} pendiente${nPend > 1 ? 's' : ''}` : 'Sin conexión'; }
  else if (modo === 'err')  { el.className = 'chip err';  el.textContent = 'Error al sincronizar'; }
  else if (nPend)           { el.className = 'chip pend'; el.textContent = `${nPend} pendiente${nPend > 1 ? 's' : ''}`; }
  else                      { el.className = 'chip ok';   el.textContent = 'Sincronizado'; }
}

async function pintar() {
  const [registros, pendientes, ultimaSync] = await Promise.all([leerTodos('registros'), leerTodos('pendientes'), leerMeta('ultimaSync')]);
  const idsPend = new Set(pendientes.map(p => p.id));
  const visibles = registros.filter(r => !r.borrado).sort((a, b) => b.actualizado_en.localeCompare(a.actualizado_en));

  $('lista').innerHTML = visibles.length
    ? visibles.map(r => `
        <li>
          <div>
            <div>${escapar(r.texto)}</div>
            ${idsPend.has(r.id) ? '<div class="estado">Pendiente de enviar</div>' : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="monto">${soles(r.monto_cent)}</span>
            <button class="borrar" data-id="${r.id}" aria-label="Borrar">×</button>
          </div>
        </li>`).join('')
    : '<li class="vacio">Todavía no hay registros. Agrega uno arriba.</li>';

  $('bannerOffline').classList.toggle('hidden', navigator.onLine);
  if (!_sincronizando) pintarEstado(!leerUsuario() ? 'nadie' : !navigator.onLine ? 'off' : (_ultimoError && !(_ultimoError instanceof SinSesion)) ? 'err' : 'ok', pendientes.length);
  $('pie').textContent = ultimaSync
    ? 'Última sincronización: ' + new Date(ultimaSync).toLocaleString('es-PE')
    : 'Aún no se ha sincronizado con el servidor.';
}

function escapar(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- Eventos ---------- */
$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const texto = $('texto').value.trim();
  const monto = Number($('monto').value.replace(',', '.'));
  if (!texto || !Number.isFinite(monto) || monto < 0) { alertaSuave('Revisa la descripción y el monto'); return; }
  await guardarLocal({
    id: nuevoId(),
    texto,
    monto_cent: Math.round(monto * 100),
    borrado: 0,
    actualizado_en: new Date().toISOString(),
  });
  $('form').reset();
  $('texto').focus();
});

$('lista').addEventListener('click', async e => {
  const btn = e.target.closest('.borrar');
  if (!btn) return;
  const r = (await leerTodos('registros')).find(x => x.id === btn.dataset.id);
  if (r) await guardarLocal({ ...r, borrado: 1, actualizado_en: new Date().toISOString() });
});

$('formLogin').addEventListener('submit', enviarLogin);
$('btnModo').addEventListener('click', () => cambiarModo(!_modoRegistro));
$('btnSalir').addEventListener('click', salir);

$('btnSync').addEventListener('click', sincronizar);
window.addEventListener('online', sincronizar);
window.addEventListener('offline', pintar);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
setInterval(sincronizar, 30_000);

function alertaSuave(msg) {
  $('pie').textContent = msg;
}

/* ---------- Botón para ver / ocultar contraseñas ---------- */
const OJO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const OJO_TACHADO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';

function pintarOjo(btn, visible) {
  btn.innerHTML = visible ? OJO_TACHADO : OJO;
  btn.setAttribute('aria-pressed', String(visible));
  btn.setAttribute('aria-label', visible ? 'Ocultar' : 'Mostrar');
}

document.querySelectorAll('input[type="password"]').forEach(input => {
  const envoltura = document.createElement('span');
  envoltura.className = 'campo-clave';
  input.replaceWith(envoltura);
  envoltura.appendChild(input);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ver-clave';
  btn.setAttribute('aria-controls', input.id);
  pintarOjo(btn, false);
  btn.addEventListener('click', () => {
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    pintarOjo(btn, visible);
    input.focus({ preventScroll: true });
  });
  envoltura.appendChild(btn);

  // Al enviar o limpiar el formulario, vuelve a quedar oculta
  input.form.addEventListener('reset', () => { input.type = 'password'; pintarOjo(btn, false); });
});

/* ---------- Arranque ---------- */
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(err => console.warn('SW:', err));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  mostrarPantalla();
  await pintar();
  sincronizar();
})();
