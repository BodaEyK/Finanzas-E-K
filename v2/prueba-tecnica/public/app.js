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

/* ---------- Clave de prueba (temporal) ---------- */
const CLAVE_KEY = 'fek-prueba-clave';
const leerClave = () => localStorage.getItem(CLAVE_KEY) || '';

class ClaveIncorrecta extends Error {}

async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, {
    ...opciones,
    cache: 'no-store',
    headers: { ...(opciones.headers || {}), 'X-Clave': leerClave() },
  });
  if (res.status === 401) {
    localStorage.removeItem(CLAVE_KEY);
    mostrarClave('La clave no es correcta. Vuelve a pegarla.');
    throw new ClaveIncorrecta('Clave incorrecta');
  }
  if (!res.ok) throw new Error('El servidor respondió ' + res.status);
  return res.json();
}

function mostrarClave(msg) {
  $('cardClave').classList.remove('hidden');
  if (msg) $('claveMsg').textContent = msg;
}

/* ---------- Sincronización ---------- */
let _sincronizando = false;
let _ultimoError = null;

async function sincronizar() {
  if (_sincronizando) return;
  if (!navigator.onLine) { await pintar(); return; }
  if (!leerClave()) { mostrarClave(); await pintar(); return; }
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
  if (modo === 'sync')      { el.className = 'chip off';  el.textContent = 'Sincronizando…'; }
  else if (modo === 'off')  { el.className = 'chip pend'; el.textContent = nPend ? `Sin conexión · ${nPend} pendiente${nPend > 1 ? 's' : ''}` : 'Sin conexión'; }
  else if (modo === 'clave'){ el.className = 'chip err';  el.textContent = 'Falta la clave'; }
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
  if (!_sincronizando) pintarEstado(!navigator.onLine ? 'off' : !leerClave() ? 'clave' : _ultimoError ? 'err' : 'ok', pendientes.length);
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

$('formClave').addEventListener('submit', e => {
  e.preventDefault();
  const clave = $('clave').value.trim();
  if (!clave) return;
  localStorage.setItem(CLAVE_KEY, clave);
  $('formClave').reset();
  $('cardClave').classList.add('hidden');
  sincronizar();
});

$('btnSync').addEventListener('click', sincronizar);
window.addEventListener('online', sincronizar);
window.addEventListener('offline', pintar);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
setInterval(sincronizar, 30_000);

function alertaSuave(msg) {
  $('pie').textContent = msg;
}

/* ---------- Arranque ---------- */
(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(err => console.warn('SW:', err));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await pintar();
  sincronizar();
})();
