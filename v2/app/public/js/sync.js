/* ============================================================
   Sincronización con el servidor

   1) Envía la cola de pendientes.
   2) Trae lo nuevo desde la última versión vista (incluye lo que
      registró el otro teléfono).
   Corre al abrir, al guardar, al volver la señal, al volver a la app
   y cada 30 s mientras está abierta.
   ============================================================ */

import { tx, pedir, leerTodo, leerMeta, guardarMeta, TABLAS } from './db.js';
import { api, postJSON, SinSesion } from './api.js';
import { estado, avisar, cargarLocal } from './estado.js';

const LOTE = 200;
let _corriendo = false;
let _otraVez = false;

export async function sincronizar() {
  if (!estado.usuario) return;
  if (!navigator.onLine) { estado.sync.modo = 'off'; avisar(); return; }
  if (_corriendo) { _otraVez = true; return; }
  _corriendo = true;
  estado.sync.modo = 'sync';
  avisar();

  try {
    do {
      _otraVez = false;
      await enviarPendientes();
      await traerCambios();
    } while (_otraVez);
    const ahora = new Date().toISOString();
    await guardarMeta('ultimaSync', ahora);
    estado.sync = { modo: 'ok', error: null, ultima: ahora };
  } catch (err) {
    estado.sync.modo = err instanceof SinSesion ? 'ok' : (navigator.onLine ? 'err' : 'off');
    estado.sync.error = err;
    if (!(err instanceof SinSesion)) console.warn('Sincronización:', err);
  } finally {
    _corriendo = false;
    await cargarLocal();
  }
}

async function enviarPendientes() {
  const pendientes = await leerTodo('pendientes');
  for (let i = 0; i < pendientes.length; i += LOTE) {
    const lote = pendientes.slice(i, i + LOTE);
    const { aceptados = [], rechazados = [] } = await postJSON('/api/cambios', {
      cambios: lote.map(p => ({ tabla: p.tabla, fila: p.fila })),
    });
    const enviados = new Map(lote.map(p => [p.clave, p.fila.actualizado_en]));
    const listos = [...aceptados, ...rechazados].map(a => `${a.tabla}:${a.id}`);
    await tx(['pendientes'], 'readwrite', async t => {
      const s = t.objectStore('pendientes');
      for (const clave of listos) {
        // Solo se quita si nadie la volvió a cambiar mientras se enviaba
        const actual = await pedir(s.get(clave));
        if (actual && actual.fila.actualizado_en === enviados.get(clave)) s.delete(clave);
      }
    });
    if (rechazados.length) console.warn('El servidor rechazó cambios:', rechazados);
  }
}

async function traerCambios() {
  let desde = (await leerMeta('rev')) || 0;
  for (;;) {
    const data = await api('/api/cambios?desde=' + desde);
    await tx([...TABLAS, 'pendientes', 'meta'], 'readwrite', async t => {
      const pend = t.objectStore('pendientes');
      for (const { tabla, fila } of data.cambios) {
        if (!TABLAS.includes(tabla)) continue;
        // Si aquí hay un cambio sin enviar de esa fila, manda el local
        const local = await pedir(pend.get(`${tabla}:${fila.id}`));
        if (!local) t.objectStore(tabla).put(fila);
      }
      t.objectStore('meta').put(data.rev, 'rev');
    });
    desde = data.rev;
    if (!data.hayMas) break;
  }
}

/* ---------- Disparadores ---------- */
let _timer;
export function iniciarSincronizacion() {
  window.addEventListener('online', sincronizar);
  window.addEventListener('offline', () => { estado.sync.modo = 'off'; avisar(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sincronizar();
  });
  clearInterval(_timer);
  _timer = setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 30_000);
  leerMeta('ultimaSync').then(u => { estado.sync.ultima = u || null; });
  sincronizar();
}
