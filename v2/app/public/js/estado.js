/* ============================================================
   Estado de la app en memoria + avisos de cambio

   Los datos se leen de IndexedDB una vez y se mantienen en memoria
   (para una familia son pocos miles de filas: es instantáneo).
   Cada cambio se guarda primero en el teléfono y luego se sincroniza.
   ============================================================ */

import { leerTodo, guardarLocal, nuevoId, TABLAS_NEGOCIO, TABLAS_GENERICAS } from './db.js';
import { mesActual } from './formato.js';
import { idCaja } from './negocio.js';
import { idPaso } from './cuentas.js';
import { repartirPago } from './boletas.js';

export const estado = {
  usuario: null,            // { email, nombre }
  miembros: [],             // [{ email, nombre }]
  mes: mesActual(),         // 'YYYY-MM' que se está viendo
  transacciones: [],        // sin las borradas
  presupuestos: [],         // sin las borradas
  boletas: [],              // sin las borradas
  productos: [],            // sin los borrados
  // Negocios (sin los borrados): ver negocio.js para los cálculos
  negocios: [], neg_productos: [], neg_clientes: [], neg_ventas: [], neg_compras: [], neg_ajustes: [],
  neg_inventario: [], neg_prestamos: [], neg_caja: [],
  lugares: [],              // lugares con nombre del mapa de gastos
  eventos: [],              // eventos creados a mano (los demás salen de los movimientos)
  tarjetas: [], tarjeta_pagos: [], recurrentes: [],   // tarjeta de crédito: ver tarjeta.js
  cuentas: [], cuenta_movs: [], avisos_vistos: [],    // cuentas de cada persona: ver cuentas.js
  personas: [],             // de la casa y todavía sin usuario: ver personas.js
  rutas: [],                // viajes de siempre: ver rutas.js
  avisos: [],               // avisos de pago de esta persona (los trae avisos.js; no se sincronizan)
  constancias: [],          // constancias leídas sin señal que esperan en Por revisar (compartir.js; solo este teléfono)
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
  const [tx, pr, bo, po, pend, ...neg] = await Promise.all(
    ['transacciones', 'presupuestos', 'boletas', 'productos', 'pendientes', ...TABLAS_GENERICAS].map(leerTodo));
  TABLAS_GENERICAS.forEach((t, i) => { estado[t] = neg[i].filter(x => !x.borrado); });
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

/** Crea o edita un movimiento. Devuelve la fila guardada.
    datos.caja: { negocio_id, medio, nombre } si se pagó con la plata de un negocio
    (se guarda junto con su "A la casa") · null = no · undefined = no cambia.
    datos.alcancia: { de_id } si la plata salió de la alcancía (se guarda su paso a la cuenta), igual. */
export async function guardarTransaccion(datos) {
  const fila = filaTransaccion(datos), cambios = [{ tabla: 'transacciones', fila }];
  if (datos.caja && fila.tipo === 'Gasto') {
    const { negocio_id, medio, nombre } = datos.caja;
    cambios.push({ tabla: 'transacciones', fila: filaTransaccion({
      id: idCaja(fila.id), fecha: fila.fecha, hora: fila.hora, tipo: 'Ingreso', categoria: 'Negocio/Emprendimiento', monto_cent: fila.monto_cent,
      descripcion: `De ${nombre}: ${fila.descripcion}`.slice(0, 120), notas: fila.descripcion, evento: fila.evento,
      negocio_id, medio, persona_id: fila.persona_id, cuenta_id: '', canal: '',
    }) });
  } else if (datos.caja !== undefined || fila.tipo !== 'Gasto') {
    const caja = estado.transacciones.find(t => t.id === idCaja(fila.id));
    if (caja) cambios.push({ tabla: 'transacciones', fila: { ...caja, borrado: 1, actualizado_en: fila.actualizado_en } });
  }
  cambios.push(...cambiosPaso([fila, ...hermanos(fila)], datos.alcancia));
  await aplicar(cambios);
  return fila;
}

/* ---------- El paso de la alcancía a la cuenta ---------- */
const hermanos = t => t.boleta_id ? estado.transacciones.filter(x => x.boleta_id === t.boleta_id && x.id !== t.id) : [];
const misPasos = ids => estado.cuenta_movs.filter(m => ids.has(m.id) && m.creado_por === estado.usuario?.email);
/**
 * Cambios para que el paso de la alcancía siga a su pago.
 * filas: los gastos de ese pago (los de una boleta, juntos) · antes: cómo estaban, si cambian de boleta
 * alcancia: { de_id } · null = no salió de ahí · undefined = como estaba
 */
function cambiosPaso(filas, alcancia, antes = []) {
  const previos = misPasos(new Set([...antes, ...filas].map(idPaso)));
  const de_id = alcancia === undefined ? previos[0]?.de_id : alcancia?.de_id;
  if (!de_id && !previos.length) return [];
  const gastos = filas.filter(t => t.tipo === 'Gasto' && t.cuenta_id && t.cuenta_id !== de_id), g = gastos[0];
  const id = de_id && g ? idPaso(g) : '', ahora = new Date().toISOString();
  const cambios = previos.filter(m => m.id !== id).map(m => ({ tabla: 'cuenta_movs', fila: { ...m, borrado: 1, actualizado_en: ahora } }));
  if (id) {
    const previo = previos.find(m => m.id === id);
    cambios.push({ tabla: 'cuenta_movs', fila: { ...(previo || {}), id, tipo: 'traspaso', fecha: g.fecha, hora: g.hora || '',
      monto_cent: gastos.reduce((s, t) => s + t.monto_cent, 0), de_id, a_id: g.cuenta_id, notas: '', borrado: 0,
      creado_por: estado.usuario?.email,
      // Un segundo antes que el pago: la plata entra a la cuenta y después sale
      creado_en: previo?.creado_en || new Date(Date.parse(g.creado_en || ahora) - 1000).toISOString(), actualizado_en: ahora } });
  }
  return cambios;
}
/** Vuelve a dejar los pasos de esos pagos como en `antes`. */
function volverPasos(ids, antes) {
  const ahora = new Date().toISOString();
  return [...misPasos(ids).filter(m => !antes.some(a => a.id === m.id)).map(m => ({ ...m, borrado: 1 })), ...antes.map(m => ({ ...m, borrado: 0 }))]
    .map(fila => ({ tabla: 'cuenta_movs', fila: { ...fila, actualizado_en: ahora } }));
}

function filaTransaccion(datos) {
  const previa = datos.id ? estado.transacciones.find(t => t.id === datos.id) : null;
  return {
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
    // Plata entre un negocio y la casa
    negocio_id: datos.negocio_id ?? previa?.negocio_id ?? '',
    medio: datos.medio ?? previa?.medio ?? '',
    // Dónde se hizo (solo gastos). ubicacion: undefined = no cambia · null = sin lugar · { lat, lng, lugar_id }
    ...ubicacionDeFila(datos, previa),
    ...tarjetaDeFila(datos, previa),
    // De qué cuenta salió o a cuál entró; con tarjeta de crédito, de ninguna
    ...cuentaDeFila(datos, previa),
    // Recorrido de un pasaje (ver rutas.js)
    viaje: datos.tipo === 'Gasto' ? (datos.viaje ?? previa?.viaje ?? '') : '',
    // Hora del pago, si se sabe ('' = la hora en que se anotó; ver momento.js)
    hora: datos.hora ?? previa?.hora ?? '',
    // Quién pagó o recibió, si no fue quien lo anota (ver personas.js)
    persona_id: datos.persona_id ?? previa?.persona_id ?? '',
    creado_en: previa ? previa.creado_en : new Date().toISOString(),
    creado_por: previa ? previa.creado_por : estado.usuario?.email,
    actualizado_en: new Date().toISOString(),
  };
}

function cuentaDeFila(datos, previa) {
  const cuenta_id = datos.tarjeta_id ? '' : (datos.cuenta_id ?? (datos.tarjeta_id === undefined && previa?.tarjeta_id ? '' : previa?.cuenta_id) ?? '');
  // canal: 'debito', 'plin' o 'transferencia'. Si no vino y la cuenta es la misma, se conserva
  return { cuenta_id, canal: cuenta_id ? (datos.canal ?? (cuenta_id === previa?.cuenta_id ? previa.canal : '') ?? '') : '' };
}

/** Con qué se pagó (solo gastos). Lo que no viene en `datos` se conserva. */
function tarjetaDeFila(datos, previa) {
  const tarjeta_id = datos.tipo === 'Gasto' ? (datos.tarjeta_id ?? previa?.tarjeta_id ?? '') : '';
  if (!tarjeta_id) return { tarjeta_id: '', usd_cent: 0, usado_por: '', recurrente_id: '' };
  return {
    tarjeta_id,
    usd_cent: datos.usd_cent ?? previa?.usd_cent ?? 0,
    usado_por: datos.usado_por ?? previa?.usado_por ?? '',
    recurrente_id: datos.recurrente_id ?? previa?.recurrente_id ?? '',
  };
}

function ubicacionDeFila(datos, previa) {
  if (datos.tipo !== 'Gasto' || datos.ubicacion === null) return { lat: '', lng: '', lugar_id: '' };
  if (datos.ubicacion === undefined) return { lat: previa?.lat ?? '', lng: previa?.lng ?? '', lugar_id: previa?.lugar_id ?? '' };
  const { lat, lng, lugar_id = '' } = datos.ubicacion;
  return { lat, lng, lugar_id };
}

/** paso: false = deja el paso de la alcancía que se anotó con este pago */
export async function borrarTransaccion(id, { paso = true } = {}) {
  const previa = estado.transacciones.find(t => t.id === id);
  if (!previa) return null;
  // Con el gasto se va su "A la casa"
  const caja = estado.transacciones.find(t => t.id === idCaja(id)), ahora = new Date().toISOString();
  const pasos = paso ? misPasos(new Set([idPaso(previa)])) : [];
  await aplicar([...[previa, caja].filter(Boolean).map(f => ({ tabla: 'transacciones', fila: { ...f, borrado: 1, actualizado_en: ahora } })),
    ...(pasos.length ? cambiosPaso(hermanos(previa), undefined, [previa]) : [])]);
  return caja || pasos.length ? { ...previa, ...(caja ? { _caja: caja } : {}), _pasos: pasos } : previa;
}

/** fila: lo que devolvió borrarTransaccion */
export async function restaurarTransaccion({ _caja, _pasos = [], ...fila }) {
  const ahora = new Date().toISOString();
  await aplicar([...[fila, _caja].filter(Boolean).map(f => ({ tabla: 'transacciones', fila: { ...f, borrado: 0, actualizado_en: ahora } })), ..._pasos.map(f => ({ tabla: 'cuenta_movs', fila: { ...f, borrado: 0, actualizado_en: ahora } }))]);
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

/* ---------- Eventos ---------- */
const mismoEvento = (a, b) => (a || '').toLocaleLowerCase('es') === (b || '').toLocaleLowerCase('es');

/** Crea un evento (si no existe) y le agrega movimientos. Devuelve lo necesario para deshacer. */
export async function agregarAEvento(nombre, ids = []) {
  const ahora = ahoraIso();
  const limpioNombre = limpio(nombre);
  const antes = estado.transacciones.filter(t => ids.includes(t.id));
  const cambios = antes.map(t => ({ tabla: 'transacciones', fila: { ...t, evento: limpioNombre, actualizado_en: ahora } }));
  let creado = null;
  if (!estado.eventos.some(e => mismoEvento(e.nombre, limpioNombre))) {
    creado = { id: nuevoId(), nombre: limpioNombre, borrado: 0, creado_por: estado.usuario?.email, actualizado_en: ahora };
    cambios.push({ tabla: 'eventos', fila: creado });
  }
  if (cambios.length) await aplicar(cambios);
  return { antes, creado };
}

/** Deshace agregarAEvento. */
export async function deshacerEvento({ antes, creado }) {
  const ahora = ahoraIso();
  await aplicar([
    ...antes.map(a => ({ a, hoy: estado.transacciones.find(t => t.id === a.id) })).filter(x => x.hoy)
      .map(({ a, hoy }) => ({ tabla: 'transacciones', fila: { ...hoy, evento: a.evento || '', actualizado_en: ahora } })),
    ...(creado ? [{ tabla: 'eventos', fila: { ...creado, borrado: 1, actualizado_en: ahora } }] : []),
  ]);
}

/** Cambia el nombre de un evento en todos sus movimientos. */
export async function renombrarEvento(viejo, nuevo) {
  const ahora = ahoraIso();
  const nombre = limpio(nuevo);
  const cambios = [
    ...estado.transacciones.filter(t => mismoEvento(t.evento, viejo))
      .map(t => ({ tabla: 'transacciones', fila: { ...t, evento: nombre, actualizado_en: ahora } })),
    ...estado.eventos.filter(e => mismoEvento(e.nombre, viejo))
      .map(e => ({ tabla: 'eventos', fila: { ...e, nombre, actualizado_en: ahora } })),
  ];
  if (cambios.length) await aplicar(cambios);
}

/** Quita un evento vacío. */
export async function borrarEvento(nombre) {
  const ahora = ahoraIso();
  const filas = estado.eventos.filter(e => mismoEvento(e.nombre, nombre));
  if (filas.length) await aplicar(filas.map(e => ({ tabla: 'eventos', fila: { ...e, borrado: 1, actualizado_en: ahora } })));
}

/* ---------- Negocios ---------- */
/** Crea o edita una fila de una tabla de negocios. Devuelve la fila guardada. */
export async function guardarNegocio(tabla, datos) {
  if (!TABLAS_GENERICAS.includes(tabla)) throw new Error('Tabla desconocida: ' + tabla);
  const previa = datos.id ? estado[tabla].find(x => x.id === datos.id) : null;
  const fila = {
    ...(previa || {}),
    ...datos,
    id: datos.id || nuevoId(),
    borrado: 0,
    creado_por: previa ? previa.creado_por : estado.usuario?.email,
    creado_en: previa ? previa.creado_en : datos.creado_en || new Date().toISOString(),
    actualizado_en: new Date().toISOString(),
  };
  await aplicar([{ tabla, fila }]);
  return fila;
}

/** Guarda varias filas juntas (de negocios y/o movimientos de la casa), como
    un solo cambio: ej. una compra pagada con plata de la casa y su gasto.
    lista: [{ tabla, datos, borrar }] (borrar: marca la fila `datos.id` como borrada).
    Devuelve las filas guardadas en el mismo orden. */
export async function guardarJuntos(lista) {
  const ahora = new Date().toISOString();
  const filas = lista.map(({ tabla, datos, borrar = false }) => {
    if (tabla !== 'transacciones' && !TABLAS_GENERICAS.includes(tabla)) throw new Error('Tabla desconocida: ' + tabla);
    const previa = datos.id ? estado[tabla].find(x => x.id === datos.id) : null;
    if (borrar) {
      if (!previa) throw new Error('No existe la fila a borrar');
      return { tabla, fila: { ...previa, borrado: 1, actualizado_en: ahora } };
    }
    return { tabla, fila: { ...(previa || {}), ...datos, id: datos.id || nuevoId(), borrado: 0,
      creado_por: previa ? previa.creado_por : estado.usuario?.email,
      creado_en: previa ? previa.creado_en : datos.creado_en || ahora, actualizado_en: ahora } };
  });
  await aplicar(filas);
  return filas.map(x => x.fila);
}

/** Guarda de una vez las filas de un negocio traídas de un archivo (ya revisadas).
    Los ids vienen del archivo: volver a importar actualiza, no duplica. */
export async function importarNegocio(tablas) {
  const ahora = new Date().toISOString();
  const cambios = [];
  for (const tabla of TABLAS_NEGOCIO) {
    for (const datos of tablas[tabla] || []) {
      const previa = estado[tabla].find(x => x.id === datos.id);
      cambios.push({ tabla, fila: { ...(previa || {}), ...datos, borrado: 0,
        creado_por: previa ? previa.creado_por : estado.usuario?.email, actualizado_en: ahora } });
    }
  }
  await aplicar(cambios);
  return cambios.length;
}

/** Borra (marca como borrada) una fila de negocios. Devuelve la fila previa para deshacer. */
export async function borrarNegocio(tabla, id) {
  const previa = estado[tabla].find(x => x.id === id);
  if (!previa) return null;
  await aplicar([{ tabla, fila: { ...previa, borrado: 1, actualizado_en: new Date().toISOString() } }]);
  return previa;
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
 * Productos de una boleta: crea los nuevos y agrega a los conocidos el texto
 * y el código de barras con que aparecen. Devuelve los ítems finales y los productos a guardar.
 */
function prepararItems(items, ahora) {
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
    const codigo = it.codigo || '';
    if (codigo && !nuevo.alias.includes(codigo)) {
      nuevo.alias.push(codigo);
      // Un código es de un solo producto: si lo tenía otro (mal reconocido), se le quita
      for (const otro of estado.productos) {
        const p = tocados.get(otro.id) || otro;
        if (p.id !== nuevo.id && (p.alias || []).includes(codigo)) {
          tocados.set(p.id, { ...p, alias: p.alias.filter(a => a !== codigo), actualizado_en: ahora });
        }
      }
    }
    if (nuevo.alias.length > 50) nuevo.alias = nuevo.alias.slice(-50);
    tocados.set(nuevo.id, nuevo);
    porNombre.set(clave(nuevo.nombre), nuevo);
    return {
      texto: alias, codigo, producto_id: nuevo.id, nombre: nuevo.nombre,
      cantidad: it.cantidad, unidad: it.unidad, precio_cent: it.precio_cent,
      total_cent: it.total_cent, categoria: it.categoria,
    };
  });
  return { itemsFinales, productos: [...tocados.values()] };
}

/** Suma de los ítems por categoría → [[categoria, cent], …] sin ceros */
function repartoPorCategoria(items) {
  const m = new Map();
  for (const it of items) m.set(it.categoria, (m.get(it.categoria) || 0) + it.total_cent);
  return [...m.entries()].filter(([, c]) => c > 0);
}

/**
 * Guarda una boleta revisada:
 *  · crea los productos nuevos y agrega a los conocidos el texto con que aparecen,
 *  · guarda la boleta con sus productos,
 *  · registra un gasto por cada categoría (todo en un solo paso).
 * Devuelve { boleta, gastos }.
 */
export async function guardarBoleta({ tienda, ruc, comprobante, fecha, hora = '', total_cent, qr_ok, items, ubicacion = null, evento = '', pago = null }) {
  const ahora = ahoraIso();
  const { itemsFinales, productos } = prepararItems(items, ahora);
  const cambios = productos.map(p => ({ tabla: 'productos', fila: p }));

  const boleta = {
    id: nuevoId(), fecha, tienda: limpio(tienda), ruc: ruc || '', comprobante: limpio(comprobante),
    hora, total_cent, qr_ok: qr_ok ? 1 : 0, items: itemsFinales, borrado: 0,
    creado_por: estado.usuario?.email, actualizado_en: ahora,
  };
  cambios.push({ tabla: 'boletas', fila: boleta });

  const gastos = repartoPorCategoria(itemsFinales).map(([categoria, monto_cent]) => ({
    id: nuevoId(), fecha, descripcion: boleta.tienda, categoria, tipo: 'Gasto', monto_cent,
    notas: boleta.comprobante ? `Boleta ${boleta.comprobante}` : 'Boleta escaneada',
    evento: limpio(evento), borrado: 0, boleta_id: boleta.id, creado_por: estado.usuario?.email, creado_en: ahora, actualizado_en: ahora,
    // Dónde se escaneó la boleta (si se pudo saber)
    lat: ubicacion ? ubicacion.lat : '', lng: ubicacion ? ubicacion.lng : '', lugar_id: ubicacion?.lugar_id || '',
    tarjeta_id: pago?.tarjeta_id || '', usado_por: pago?.usado_por || '', usd_cent: 0, recurrente_id: '', cuenta_id: pago?.cuenta_id || '', canal: pago?.canal || '',
    hora, viaje: '', persona_id: '',   // sin aviso de pago, la hora es la impresa
  }));
  for (const g of gastos) cambios.push({ tabla: 'transacciones', fila: g });
  cambios.push(...cambiosPaso(gastos, pago?.alcancia || null));

  await aplicar(cambios);
  return { boleta, gastos };
}

/**
 * Une una boleta a un pago que ya se sabe: un gasto anotado o un aviso por revisar.
 * El pago manda en la fecha, la hora, la cuenta y el evento; la boleta pone los productos y las categorías.
 * base: el gasto (con id si ya existe) · pagado: cuánto vale si no es lo que suma la boleta · avisos: quedan decididos
 * Devuelve { boleta, gastos, deshacer }.
 */
export async function adjuntarBoleta({ tienda, ruc, comprobante, fecha, hora = '', total_cent, qr_ok, items }, { base, pagado = 0, avisos = [] }) {
  const ahora = ahoraIso(), antes = base.id ? estado.transacciones.find(t => t.id === base.id) : null;
  if (base.id && !antes) throw new Error('Ese gasto ya no existe');
  if (antes?.boleta_id) throw new Error('Ese gasto ya tiene una boleta');
  const { itemsFinales, productos } = prepararItems(items, ahora);
  const cambios = productos.map(p => ({ tabla: 'productos', fila: p }));
  const boleta = { id: nuevoId(), fecha, tienda: limpio(tienda), ruc: ruc || '', comprobante: limpio(comprobante), hora,
    total_cent, qr_ok: qr_ok ? 1 : 0, items: itemsFinales, borrado: 0, creado_por: estado.usuario?.email, actualizado_en: ahora };
  cambios.push({ tabla: 'boletas', fila: boleta });

  const nota = boleta.comprobante ? `Boleta ${boleta.comprobante}` : 'Boleta escaneada';
  const comun = {
    descripcion: antes?.descripcion || boleta.tienda, fecha: base.fecha, tipo: 'Gasto', evento: base.evento || '',
    hora: base.hora || (fecha === base.fecha ? hora : ''),
    notas: [base.notas, nota].filter(Boolean).join(' · ').slice(0, 500),
    boleta_id: boleta.id, borrado: 0, producto_id: '', cantidad: 0, medio: '', viaje: '',
    lat: base.lat ?? '', lng: base.lng ?? '', lugar_id: base.lugar_id || '', persona_id: base.persona_id || '',
    cuenta_id: base.cuenta_id || '', canal: base.canal || '', tarjeta_id: base.tarjeta_id || '', usado_por: base.usado_por || '', usd_cent: 0,
    actualizado_en: ahora,
  };
  const reparto = repartirPago(repartoPorCategoria(itemsFinales), pagado);
  // El gasto que ya estaba sigue siendo el de su categoría o, si la boleta no la tiene, el mayor
  const suya = reparto.find(([c]) => c === base.categoria) || reparto.reduce((m, x) => x[1] > m[1] ? x : m);
  const gastos = reparto.map(x => x === suya && antes
    ? { ...antes, ...comun, categoria: x[0], monto_cent: x[1] }
    : { ...comun, id: nuevoId(), categoria: x[0], monto_cent: x[1], negocio_id: '', recurrente_id: '', creado_por: estado.usuario?.email, creado_en: ahora });
  for (const g of gastos) cambios.push({ tabla: 'transacciones', fila: g });

  const ids = new Set([idPaso(gastos[0]), ...(antes ? [idPaso(antes)] : [])]), pasosAntes = misPasos(ids);
  cambios.push(...cambiosPaso(gastos, antes ? undefined : base.alcancia || null, antes ? [antes] : []));
  const principal = gastos.find(g => g.categoria === suya[0]);
  const vistos = avisos.map(a => ({ tabla: 'avisos_vistos', fila: { id: a.id, resultado: 'gasto', ref_id: principal.id, borrado: 0, creado_por: estado.usuario?.email, creado_en: ahora, actualizado_en: ahora } }));
  await aplicar([...cambios, ...vistos]);

  const deshacer = async () => {
    const luego = ahoraIso();
    await aplicar([
      { tabla: 'boletas', fila: { ...boleta, borrado: 1, actualizado_en: luego } },
      ...gastos.map(g => ({ tabla: 'transacciones', fila: antes && g.id === antes.id ? { ...antes, actualizado_en: luego } : { ...g, borrado: 1, actualizado_en: luego } })),
      ...volverPasos(ids, pasosAntes),
      ...vistos.map(v => ({ ...v, fila: { ...v.fila, borrado: 1, actualizado_en: luego } })),
    ]);
  };
  return { boleta, gastos, deshacer };
}

/**
 * Guarda los cambios de una boleta ya registrada y rehace sus gastos:
 * cada categoría reutiliza su gasto anterior (conserva notas y evento),
 * las que ya no están se borran y las nuevas se crean.
 * Devuelve lo necesario para deshacer.
 */
export async function actualizarBoleta(id, { tienda, comprobante, fecha, hora, total_cent, qr_ok, items, pago }) {
  const antes = estado.boletas.find(x => x.id === id);
  if (!antes) throw new Error('Esa boleta ya no existe');
  const gastosAntes = estado.transacciones.filter(t => t.boleta_id === id);
  const ahora = ahoraIso();
  const { itemsFinales, productos } = prepararItems(items, ahora);
  const cambios = productos.map(p => ({ tabla: 'productos', fila: p }));

  const boleta = {
    ...antes, fecha, hora: hora ?? antes.hora ?? '', tienda: limpio(tienda), comprobante: limpio(comprobante),
    total_cent, qr_ok: qr_ok ? 1 : 0, items: itemsFinales, borrado: 0, actualizado_en: ahora,
  };
  cambios.push({ tabla: 'boletas', fila: boleta });

  // Con qué se pagó: lo elegido ahora o, si no se tocó, lo que ya tenía
  const con = { tarjeta_id: (pago || gastosAntes[0])?.tarjeta_id || '', usado_por: (pago || gastosAntes[0])?.usado_por || '',
    cuenta_id: (pago || gastosAntes[0])?.cuenta_id || '', canal: (pago || gastosAntes[0])?.canal || '' };
  // Si se adjuntó a un pago, sigue siendo de su fecha, su hora, su nombre y su monto
  const g0 = gastosAntes[0], fechaG = g0 && g0.fecha !== antes.fecha ? g0.fecha : fecha;
  const horaG = g0?.hora && g0.hora !== antes.hora ? g0.hora : fechaG === fecha ? boleta.hora : g0?.hora || '';
  const nombreG = g0 && g0.descripcion !== antes.tienda ? g0.descripcion : boleta.tienda;
  const libres = new Map(gastosAntes.map(g => [g.categoria, g]));
  const gastos = repartirPago(repartoPorCategoria(itemsFinales), pagadoDe(antes, gastosAntes)).map(([categoria, monto_cent]) => {
    const previo = libres.get(categoria);
    libres.delete(categoria);
    return previo
      ? { ...previo, ...con, fecha: fechaG, hora: horaG, descripcion: nombreG, monto_cent, borrado: 0, actualizado_en: ahora }
      : { id: nuevoId(), fecha: fechaG, hora: horaG, descripcion: nombreG, categoria, tipo: 'Gasto', monto_cent,
          notas: boleta.comprobante ? `Boleta ${boleta.comprobante}` : 'Boleta escaneada',
          evento: gastosAntes[0]?.evento || '', borrado: 0, boleta_id: id, persona_id: g0?.persona_id || '', ...con, usd_cent: 0, recurrente_id: '',
          creado_por: estado.usuario?.email, creado_en: ahora, actualizado_en: ahora };
  });
  for (const g of gastos) cambios.push({ tabla: 'transacciones', fila: g });
  for (const g of libres.values()) cambios.push({ tabla: 'transacciones', fila: { ...g, borrado: 1, actualizado_en: ahora } });

  const pasosAntes = misPasos(new Set([`${id}-alc`]));
  cambios.push(...cambiosPaso(gastos, pago ? pago.alcancia : undefined));
  await aplicar(cambios);
  return { antes, gastosAntes, pasosAntes, boleta, gastos };
}

/** Deshace actualizarBoleta: vuelve la boleta y sus gastos a como estaban. */
export async function deshacerEdicionBoleta({ antes, gastosAntes, pasosAntes, gastos }) {
  const ahora = ahoraIso();
  const previos = new Set(gastosAntes.map(g => g.id));
  await aplicar([
    { tabla: 'boletas', fila: { ...antes, actualizado_en: ahora } },
    ...gastosAntes.map(g => ({ tabla: 'transacciones', fila: { ...g, borrado: 0, actualizado_en: ahora } })),
    ...gastos.filter(g => !previos.has(g.id)).map(g => ({ tabla: 'transacciones', fila: { ...g, borrado: 1, actualizado_en: ahora } })),
    ...volverPasos(new Set([`${antes.id}-alc`]), pasosAntes),
  ]);
}

/** Lo que se pagó, si no fue lo que suma la boleta (se adjuntó a un pago con otro monto); 0 si coincide. */
export function pagadoDe(boleta, gastos) {
  const pago = gastos.reduce((s, g) => s + g.monto_cent, 0);
  return pago !== boleta.items.reduce((s, it) => s + it.total_cent, 0) ? pago : 0;
}

/** Elimina una boleta y los gastos que generó. paso: false = deja el paso de la alcancía. */
export async function borrarBoleta(id, { paso = true } = {}) {
  const b = estado.boletas.find(x => x.id === id);
  if (!b) return;
  const ahora = ahoraIso();
  await aplicar([
    { tabla: 'boletas', fila: { ...b, borrado: 1, actualizado_en: ahora } },
    ...estado.transacciones.filter(t => t.boleta_id === id)
      .map(t => ({ tabla: 'transacciones', fila: { ...t, borrado: 1, actualizado_en: ahora } })),
    ...(paso ? misPasos(new Set([`${id}-alc`])).map(m => ({ tabla: 'cuenta_movs', fila: { ...m, borrado: 1, actualizado_en: ahora } })) : []),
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

/** Deshace el borrado de una boleta (con sus gastos y su paso de la alcancía) */
export async function restaurarBoleta(boleta, gastos, paso = null) {
  const ahora = ahoraIso();
  await aplicar([
    { tabla: 'boletas', fila: { ...boleta, borrado: 0, actualizado_en: ahora } },
    ...gastos.map(g => ({ tabla: 'transacciones', fila: { ...g, borrado: 0, actualizado_en: ahora } })),
    ...(paso ? [{ tabla: 'cuenta_movs', fila: { ...paso, borrado: 0, actualizado_en: ahora } }] : []),
  ]);
}
