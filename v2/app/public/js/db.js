/* ============================================================
   Base de datos del teléfono (IndexedDB)

   transacciones / presupuestos / boletas / productos : copia local
   negocios / neg_*             : copia local de los negocios
   pendientes                   : cambios por enviar (clave 'tabla:id';
                                  solo el último cambio de cada fila)
   meta                         : rev, usuario, miembros, última sync
   ============================================================ */

const NOMBRE = 'finanzas-ek';
const VERSION = 10;
export const TABLAS_NEGOCIO = ['negocios', 'neg_productos', 'neg_clientes', 'neg_ventas', 'neg_compras', 'neg_ajustes',
  'neg_inventario', 'neg_prestamos', 'neg_caja'];
/* Tablas que se guardan igual que las de negocios (guardarNegocio) pero no son de un negocio */
export const TABLAS_EXTRA = ['lugares', 'eventos', 'tarjetas', 'tarjeta_pagos', 'recurrentes',
  'cuentas', 'cuenta_movs', 'avisos_vistos', 'rutas', 'personas'];
export const TABLAS_GENERICAS = [...TABLAS_NEGOCIO, ...TABLAS_EXTRA];
export const TABLAS = ['transacciones', 'presupuestos', 'boletas', 'productos', ...TABLAS_GENERICAS];

let _db;

function abrir() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NOMBRE, VERSION);
    req.onupgradeneeded = e => {
      const db = req.result;
      // Crea solo lo que falta: así una actualización conserva los datos
      for (const t of TABLAS) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('pendientes')) db.createObjectStore('pendientes', { keyPath: 'clave' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      // Al llegar tablas nuevas (v3 negocios, v4 caja e inventario, v5 lugares, v6 eventos, v7 tarjeta, v8 cuentas, v9 rutas, v10 personas) se vuelve a
      // pedir todo al servidor: la versión anterior saltaba esas filas sin guardarlas.
      if (e.oldVersion > 0 && e.oldVersion < 10) req.transaction.objectStore('meta').delete('rev');
    };
    req.onsuccess = () => {
      _db = req.result;
      _db.onversionchange = () => { _db.close(); _db = null; };
      resolve(_db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('La base local está ocupada en otra pestaña'));
  });
}

export const pedir = req => new Promise((res, rej) => {
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(req.error);
});

/** Ejecuta fn dentro de una transacción; resuelve cuando la transacción termina. */
export async function tx(stores, modo, fn) {
  const db = await abrir();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, modo);
    let resultado;
    Promise.resolve(fn(t)).then(
      r => { resultado = r; },
      err => { try { t.abort(); } catch { /* ya cerrada */ } reject(err); }
    );
    t.oncomplete = () => resolve(resultado);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transacción cancelada'));
  });
}

export const leerTodo = store => tx([store], 'readonly', t => pedir(t.objectStore(store).getAll()));
export const leerMeta = clave => tx(['meta'], 'readonly', t => pedir(t.objectStore('meta').get(clave)));
export const guardarMeta = (clave, valor) => tx(['meta'], 'readwrite', t => { t.objectStore('meta').put(valor, clave); });

/** Guarda filas localmente y las encola para enviar, en una sola transacción. */
export function guardarLocal(cambios) {
  return tx([...TABLAS, 'pendientes'], 'readwrite', t => {
    for (const { tabla, fila } of cambios) {
      t.objectStore(tabla).put(fila);
      t.objectStore('pendientes').put({ clave: `${tabla}:${fila.id}`, tabla, fila });
    }
  });
}

/** Borra todo lo local (al cerrar sesión). */
export function borrarTodo() {
  return tx([...TABLAS, 'pendientes', 'meta'], 'readwrite', t => {
    for (const s of [...TABLAS, 'pendientes', 'meta']) t.objectStore(s).clear();
  });
}

/** Id único generado en el teléfono */
export function nuevoId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}
