/* ============================================================
   Pagos por revisar: los avisos de esta persona que todavía no se
   decidieron (sin pantalla). Nada se anota solo.

   Solo cuentan los avisos que llegaron después de agregar la primera
   cuenta: lo anterior ya está en el saldo que se escribió.
   ============================================================ */

import { api } from './api.js';
import { estado, avisar, guardarJuntos } from './estado.js';
import { APPS, leerAviso, emparejar } from './avisos-pago.js';
import { cuentaDeApp, fechaDeAviso } from './cuentas.js';
import { normalizar } from './formato.js';
import { diasEntre } from './tarjeta.js';

const CLAVE = 'revisar-separados';   // avisos que la persona dijo que son pagos distintos
const separados = () => { try { return new Set(JSON.parse(localStorage.getItem(CLAVE)) || []); } catch { return new Set(); } };
export function separar(ids) {
  try { localStorage.setItem(CLAVE, JSON.stringify([...new Set([...separados(), ...ids])].slice(-200))); } catch { /* sin almacenamiento */ }
  avisar();
}

export const misCuentas = () => estado.cuentas.filter(c => !c.archivado && c.creado_por === estado.usuario?.email);

/** Trae los avisos del servidor. Solo repinta si llegó algo nuevo. */
export async function traerAvisos() {
  if (!estado.usuario || !navigator.onLine) return;
  try {
    const { avisos = [] } = await api('/api/avisos?limite=300');
    const iguales = avisos.length === estado.avisos.length && avisos.every((a, i) => a.id === estado.avisos[i].id);
    if (!iguales) { estado.avisos = avisos; avisar(); }
  } catch (e) {
    console.warn('Avisos:', e);
  }
}

export function porRevisar() {
  const mias = misCuentas();
  if (!mias.length || !estado.avisos.length) return [];
  const desde = mias.reduce((m, c) => c.abierta_en < m ? c.abierta_en : m, mias[0].abierta_en);
  const vistos = new Set(estado.avisos_vistos.map(v => v.id)), aparte = separados();
  const lista = [], sueltos = [];
  for (const aviso of estado.avisos) {
    if (aviso.recibido_en < desde || vistos.has(aviso.id)) continue;
    const pago = leerAviso(aviso);
    if (!pago) continue;
    const app = APPS[aviso.app] || '';
    const tarjeta = pago.credito && pago.sentido === 'salio'
      ? estado.tarjetas.find(t => !t.archivado && t.banco === app) || estado.tarjetas.find(t => !t.archivado) || null : null;
    const x = { aviso, pago, app, tarjeta, cuenta: tarjeta ? null : cuentaDeApp(app, mias), fecha: fechaDeAviso(aviso.recibido_en) };
    (aparte.has(aviso.id) ? sueltos : lista).push(x);
  }
  const todos = [...emparejar(lista), ...sueltos.map(x => ({ tipo: 'pago', ...x }))];
  const cuando = x => (x.tipo === 'traspaso' ? x.de : x).aviso.recibido_en;
  todos.sort((a, b) => cuando(b).localeCompare(cuando(a)));
  for (const x of todos) if (x.tipo === 'pago' && !aparte.has(x.aviso.id)) x.repetido = yaAnotados(x)[0] || null;
  return todos;
}

/** Movimientos que podrían ser este mismo pago: igual monto y tipo, cerca de la fecha. */
export function yaAnotados(x, dias = 0) {
  const tipo = x.pago.sentido === 'salio' ? 'Gasto' : 'Ingreso';
  const usados = new Set(estado.avisos_vistos.map(v => v.ref_id).filter(Boolean));
  return estado.transacciones.filter(t => t.tipo === tipo && !usados.has(t.id) && t.creado_por === estado.usuario?.email
    && (x.pago.usd ? t.usd_cent === x.pago.cent : t.monto_cent === x.pago.cent)
    && Math.abs(diasEntre(t.fecha, x.fecha)) <= dias
    && (!t.cuenta_id || !x.cuenta || t.cuenta_id === x.cuenta.id))
    .sort((a, b) => Math.abs(diasEntre(a.fecha, x.fecha)) - Math.abs(diasEntre(b.fecha, x.fecha)));
}

/** La categoría usada la última vez con ese nombre ('' si no hay). */
export function categoriaHabitual(quien, tipo) {
  const q = normalizar(quien).replace(/\s+/g, ' ');
  if (!q) return '';
  let mejor = null;
  for (const t of estado.transacciones) {
    if (t.tipo !== tipo || normalizar(t.descripcion).replace(/\s+/g, ' ') !== q) continue;
    if (!mejor || t.fecha > mejor.fecha || (t.fecha === mejor.fecha && t.actualizado_en > mejor.actualizado_en)) mejor = t;
  }
  return mejor?.categoria || '';
}

/** Guarda lo decidido junto con su movimiento. extra: filas para guardarJuntos. */
export const decidir = (avisos, resultado, ref_id = '', extra = []) => guardarJuntos([
  ...extra, ...avisos.map(a => ({ tabla: 'avisos_vistos', datos: { id: a.id, resultado, ref_id } })),
]);
/** Vuelve a dejar los avisos por revisar y borra lo que se creó con ellos. */
export const deshacer = (avisos, creados = []) => guardarJuntos([
  ...creados.filter(c => estado[c.tabla].some(x => x.id === c.id)).map(c => ({ tabla: c.tabla, datos: { id: c.id }, borrar: true })),
  ...avisos.filter(a => estado.avisos_vistos.some(v => v.id === a.id)).map(a => ({ tabla: 'avisos_vistos', datos: { id: a.id }, borrar: true })),
]);
