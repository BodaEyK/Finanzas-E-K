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
  boletas: [],              // sin las borradas
  productos: [],            // sin los borrados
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
  const [tx, pr, bo, po, pend] = await Promise.all(
    ['transacciones', 'presupuestos', 'boletas', 'productos', 'pendientes'].map(leerTodo));
  estado.transacciones = tx.filter(t => !t.borrado);
  estado.presupuestos = pr.filter(p => !p.borrado);
  estado.boletas = bo.filter(b => !b.borrado);
  estado.productos = po.filter(p => !p.borrado);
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
    boleta_id: previa?.boleta_id || '',
    // Producto vinculado (solo gastos sin boleta)
    producto_id: datos.tipo === 'Gasto' && !previa?.boleta_id ? (datos.producto_id ?? previa?.producto_id ?? '') : '',
    cantidad: datos.tipo === 'Gasto' && !previa?.boleta_id ? (datos.cantidad ?? previa?.cantidad ?? 0) : 0,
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

/* ---------- Boletas y productos ---------- */
const ahoraIso = () => new Date().toISOString();
const limpio = t => String(t || '').trim().replace(/\s+/g, ' ');
const clave = t => limpio(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Guarda una boleta revisada:
 *  · crea los productos nuevos y agrega a los conocidos el texto con que aparecen,
 *  · guarda la boleta con sus productos,
 *  · registra un gasto por cada categoría (todo en un solo paso).
 * Devuelve { boleta, gastos }.
 */
export async function guardarBoleta({ tienda, ruc, comprobante, fecha, total_cent, qr_ok, items }) {
  const ahora = ahoraIso();
  const cambios = [];
  const porNombre = new Map(estado.productos.map(p => [clave(p.nombre), p]));
  const tocados = new Map();

  const itemsFinales = items.map(it => {
    let prod = it.producto_id && (tocados.get(it.producto_id) || estado.productos.find(p => p.id === it.producto_id));
    if (!prod) prod = porNombre.get(clave(it.nombre));
    if (!prod) {
      prod = { id: nuevoId(), nombre: limpio(it.nombre), categoria: it.categoria, alias: [], borrado: 0, actualizado_en: ahora };
      porNombre.set(clave(prod.nombre), prod);
    }
    const alias = limpio(it.texto);
    const nuevo = { ...prod, alias: [...(prod.alias || [])], actualizado_en: ahora };
    if (alias && !nuevo.alias.includes(alias) && clave(alias) !== clave(nuevo.nombre)) nuevo.alias.push(alias);
    if (nuevo.alias.length > 50) nuevo.alias = nuevo.alias.slice(-50);
    tocados.set(nuevo.id, nuevo);
    porNombre.set(clave(nuevo.nombre), nuevo);
    return {
      texto: alias, producto_id: nuevo.id, nombre: nuevo.nombre,
      cantidad: it.cantidad, unidad: it.unidad, precio_cent: it.precio_cent,
      total_cent: it.total_cent, categoria: it.categoria,
    };
  });
  for (const p of tocados.values()) cambios.push({ tabla: 'productos', fila: p });

  const boleta = {
    id: nuevoId(), fecha, tienda: limpio(tienda), ruc: ruc || '', comprobante: limpio(comprobante),
    total_cent, qr_ok: qr_ok ? 1 : 0, items: itemsFinales, borrado: 0,
    creado_por: estado.usuario?.email, actualizado_en: ahora,
  };
  cambios.push({ tabla: 'boletas', fila: boleta });

  const porCategoria = new Map();
  for (const it of itemsFinales) porCategoria.set(it.categoria, (porCategoria.get(it.categoria) || 0) + it.total_cent);
  const gastos = [...porCategoria.entries()].filter(([, c]) => c > 0).map(([categoria, monto_cent]) => ({
    id: nuevoId(), fecha, descripcion: boleta.tienda, categoria, tipo: 'Gasto', monto_cent,
    notas: boleta.comprobante ? `Boleta ${boleta.comprobante}` : 'Boleta escaneada',
    evento: '', borrado: 0, boleta_id: boleta.id, creado_por: estado.usuario?.email, actualizado_en: ahora,
  }));
  for (const g of gastos) cambios.push({ tabla: 'transacciones', fila: g });

  await aplicar(cambios);
  return { boleta, gastos };
}

/** Elimina una boleta y los gastos que generó. */
export async function borrarBoleta(id) {
  const b = estado.boletas.find(x => x.id === id);
  if (!b) return;
  const ahora = ahoraIso();
  await aplicar([
    { tabla: 'boletas', fila: { ...b, borrado: 1, actualizado_en: ahora } },
    ...estado.transacciones.filter(t => t.boleta_id === id)
      .map(t => ({ tabla: 'transacciones', fila: { ...t, borrado: 1, actualizado_en: ahora } })),
  ]);
}

/** Cambia nombre o categoría de un producto (y lo refleja en sus boletas). */
export async function guardarProducto(id, { nombre, categoria }) {
  const p = estado.productos.find(x => x.id === id);
  if (!p) return;
  const ahora = ahoraIso();
  const fila = { ...p, nombre: limpio(nombre) || p.nombre, categoria: categoria || p.categoria, actualizado_en: ahora };
  const cambios = [{ tabla: 'productos', fila }];
  if (fila.nombre !== p.nombre) {
    for (const b of estado.boletas) {
      if (!b.items.some(it => it.producto_id === id)) continue;
      cambios.push({ tabla: 'boletas', fila: { ...b, actualizado_en: ahora,
        items: b.items.map(it => (it.producto_id === id ? { ...it, nombre: fila.nombre } : it)) } });
    }
  }
  await aplicar(cambios);
}

/** Une "origen" dentro de "destino": mismo producto con otro nombre en la boleta. */
export async function unirProductos(destinoId, origenId) {
  const d = estado.productos.find(x => x.id === destinoId);
  const o = estado.productos.find(x => x.id === origenId);
  if (!d || !o || d.id === o.id) return;
  const ahora = ahoraIso();
  const alias = [...new Set([...(d.alias || []), ...(o.alias || []), ...(clave(o.nombre) !== clave(d.nombre) ? [o.nombre] : [])])].slice(-50);
  const cambios = [
    { tabla: 'productos', fila: { ...d, alias, actualizado_en: ahora } },
    { tabla: 'productos', fila: { ...o, borrado: 1, actualizado_en: ahora } },
  ];
  for (const b of estado.boletas) {
    if (!b.items.some(it => it.producto_id === origenId)) continue;
    cambios.push({ tabla: 'boletas', fila: { ...b, actualizado_en: ahora,
      items: b.items.map(it => (it.producto_id === origenId ? { ...it, producto_id: d.id, nombre: d.nombre } : it)) } });
  }
  for (const t of estado.transacciones) {
    if (t.producto_id === origenId) cambios.push({ tabla: 'transacciones', fila: { ...t, producto_id: d.id, actualizado_en: ahora } });
  }
  await aplicar(cambios);
}

/** Vincula (o desvincula, con productoId '') gastos sin boleta a un producto */
export async function vincularProducto(ids, productoId) {
  const ahora = ahoraIso();
  const cambios = estado.transacciones
    .filter(t => ids.includes(t.id) && t.tipo === 'Gasto' && !t.boleta_id)
    .map(t => ({ tabla: 'transacciones', fila: { ...t, producto_id: productoId, cantidad: productoId ? t.cantidad || 0 : 0, actualizado_en: ahora } }));
  if (cambios.length) await aplicar(cambios);
  return cambios.length;
}

/** Deshace el borrado de una boleta (con sus gastos) */
export async function restaurarBoleta(boleta, gastos) {
  const ahora = ahoraIso();
  await aplicar([
    { tabla: 'boletas', fila: { ...boleta, borrado: 0, actualizado_en: ahora } },
    ...gastos.map(g => ({ tabla: 'transacciones', fila: { ...g, borrado: 0, actualizado_en: ahora } })),
  ]);
}
