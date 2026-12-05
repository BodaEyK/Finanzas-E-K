/* ============================================================
   Estado de la app en memoria + avisos de cambio

   Los datos se leen de IndexedDB una vez y se mantienen en memoria
   (para una familia son pocos miles de filas: es instantáneo).
   Cada cambio se guarda primero en el teléfono y luego se sincroniza.
   ============================================================ */

import { leerTodo, guardarLocal, nuevoId } from './db.js';
import { mesActual } from './formato.js';

export const estado = {
  usuario: null,            // { email, nombre }
  miembros: [],             // [{ email, nombre }]
  mes: mesActual(),         // 'YYYY-MM' que se está viendo
  transacciones: [],        // sin las borradas
  presupuestos: [],         // sin las borradas
  pendientes: new Set(),    // 'tabla:id' aún no enviados
  sync: { modo: 'ok', error: null, ultima: null },
};

/* ---------- Suscripción ---------- */
const oyentes = new Set();
export function alCambiar(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
let _programado = false;
export function avisar() {
  if (_programado) return;
  _programado = true;
  queueMicrotask(() => { _programado = false; oyentes.forEach(fn => fn(estado)); });
}

/* ---------- Carga desde el teléfono ---------- */
export async function cargarLocal() {
  const [tx, pr, pend] = await Promise.all([leerTodo('transacciones'), leerTodo('presupuestos'), leerTodo('pendientes')]);
  estado.transacciones = tx.filter(t => !t.borrado);
  estado.presupuestos = pr.filter(p => !p.borrado);
  estado.pendientes = new Set(pend.map(p => p.clave));
  avisar();
}

/* ---------- Cambios hechos en este teléfono ---------- */
let _alGuardar = () => {};
export function trasGuardar(fn) { _alGuardar = fn; }

async function aplicar(cambios) {
  await guardarLocal(cambios);
  for (const { tabla, fila } of cambios) {
    const lista = estado[tabla].filter(x => x.id !== fila.id);
    if (!fila.borrado) lista.push(fila);
    estado[tabla] = lista;
    estado.pendientes.add(`${tabla}:${fila.id}`);
  }
  avisar();
  _alGuardar();
}

/** Crea o edita un movimiento. Devuelve la fila guardada. */
export async function guardarTransaccion(datos) {
  const previa = datos.id ? estado.transacciones.find(t => t.id === datos.id) : null;
  const fila = {
    ...(previa || {}),
    id: datos.id || nuevoId(),
    fecha: datos.fecha,
    descripcion: datos.descripcion.trim().replace(/\s+/g, ' '),
    categoria: datos.categoria,
    tipo: datos.tipo,
    monto_cent: datos.monto_cent,
    notas: (datos.notas || '').trim(),
    evento: (datos.evento || '').trim().replace(/\s+/g, ' '),
    borrado: 0,
    creado_por: previa ? previa.creado_por : estado.usuario?.email,
    actualizado_en: new Date().toISOString(),
  };
  await aplicar([{ tabla: 'transacciones', fila }]);
  return fila;
}

export async function borrarTransaccion(id) {
  const previa = estado.transacciones.find(t => t.id === id);
  if (!previa) return null;
  await aplicar([{ tabla: 'transacciones', fila: { ...previa, borrado: 1, actualizado_en: new Date().toISOString() } }]);
  return previa;
}

export async function restaurarTransaccion(fila) {
  await aplicar([{ tabla: 'transacciones', fila: { ...fila, borrado: 0, actualizado_en: new Date().toISOString() } }]);
}

/** Guarda varios montos de presupuesto de un mes: { categoria: cent } */
export async function guardarPresupuestos(mes, montos) {
  const ahora = new Date().toISOString();
  const cambios = Object.entries(montos).map(([categoria, monto_cent]) => ({
    tabla: 'presupuestos',
    fila: { id: `${mes}|${categoria}`, mes, categoria, monto_cent, borrado: 0, actualizado_en: ahora },
  }));
  if (cambios.length) await aplicar(cambios);
}

/* ---------- Utilidades ---------- */
export function nombreDe(email) {
  if (!email) return '';
  const m = estado.miembros.find(x => x.email === email);
  return m ? m.nombre : email.split('@')[0];
}

export function estaPendiente(tabla, id) {
  return estado.pendientes.has(`${tabla}:${id}`);
}
