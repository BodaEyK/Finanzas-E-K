/* ============================================================
   FINANZAS E&K v2 — Sincronización

   GET  /api/cambios?desde=<rev>
        → { cambios: [{ tabla, fila }], rev, hayMas }
   POST /api/cambios  { cambios: [{ tabla, fila }] }
        → { aceptados: [{ tabla, id }], rechazados: [{ tabla, id, error }] }

   Cada cambio aceptado toma el siguiente número de la tabla `secuencia`
   (una versión global para todas las tablas). El teléfono pide "lo que
   hay después de la última versión que vi". Si dos teléfonos cambian la
   misma fila, gana el último que llega al servidor.
   ============================================================ */

import { CATEGORIAS_GASTO, categoriaValida } from '../public/js/categorias.js';
import { codigoValido } from '../public/js/boletas.js';
import { TABLAS_NEGOCIO, SELECTS_NEGOCIOS, anotadoEn } from './negocios.js';
import { leerViaje, SIN_RUTA } from '../public/js/rutas.js';

const MAX_CAMBIOS_POR_ENVIO = 200;
const MAX_FILAS_POR_LECTURA = 500;
const MAX_CENT = 1_000_000_000;            // S/ 10 millones: tope de cordura

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const FECHA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const HORA_RE = /^(([01]\d|2[0-3]):[0-5]\d)?$/;
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/* ---------- Lectura ---------- */
export async function leerCambios(url, env, json) {
  const desde = Number.parseInt(url.searchParams.get('desde') || '0', 10);
  if (!Number.isInteger(desde) || desde < 0) return json({ error: 'Parámetro "desde" inválido' }, 400);

  // Una consulta por tabla (D1 no acepta tantas uniones en un solo SELECT),
  // todas en un solo viaje. Cada una trae sus primeras N filas después de
  // `desde`; al juntarlas y quedarse con las N de menor rev, no se salta nada.
  const lecturas = await env.DB.batch(SELECTS.map(sql =>
    env.DB.prepare(`${sql} AND rev > ?1 ORDER BY rev LIMIT ?2`).bind(desde, MAX_FILAS_POR_LECTURA)));
  const todas = lecturas.flatMap(l => l.results).sort((a, b) => a.rev - b.rev);
  const results = todas.slice(0, MAX_FILAS_POR_LECTURA);
  const hayMas = todas.length > MAX_FILAS_POR_LECTURA || lecturas.some(l => l.results.length === MAX_FILAS_POR_LECTURA);

  const cambios = results.map(r => ({ tabla: r.tabla, fila: JSON.parse(r.fila) }));
  const rev = results.length ? results[results.length - 1].rev : desde;
  return json({ cambios, rev, hayMas });
}

/* Qué se lee de cada tabla (sin el filtro de rev, que se agrega arriba) */
const SELECTS = [
  `SELECT 'transacciones' AS tabla, rev, json_object( 'id', id, 'fecha', fecha, 'descripcion', descripcion, 'categoria', categoria, 'tipo', tipo, 'monto_cent', monto_cent, 'notas', notas, 'evento', evento, 'borrado', borrado, 'creado_por', creado_por, 'creado_en', creado_en, 'actualizado_en', actualizado_en, 'modificado_por', modificado_por, 'rev', rev, 'boleta_id', boleta_id, 'producto_id', producto_id, 'cantidad', cantidad, 'negocio_id', negocio_id, 'medio', medio, 'lat', lat, 'lng', lng, 'lugar_id', lugar_id, 'tarjeta_id', tarjeta_id, 'usd_cent', usd_cent, 'usado_por', usado_por, 'recurrente_id', recurrente_id, 'cuenta_id', cuenta_id, 'viaje', viaje, 'hora', hora, 'canal', canal, 'persona_id', persona_id) AS fila FROM transacciones WHERE 1`,
  `SELECT 'presupuestos' AS tabla, rev, json_object( 'id', id, 'mes', mes, 'categoria', categoria, 'monto_cent', monto_cent, 'borrado', borrado, 'actualizado_en', actualizado_en, 'modificado_por', modificado_por, 'rev', rev) AS fila FROM presupuestos WHERE 1`,
  `SELECT 'boletas' AS tabla, rev, json_object( 'id', id, 'fecha', fecha, 'tienda', tienda, 'ruc', ruc, 'comprobante', comprobante, 'total_cent', total_cent, 'qr_ok', qr_ok, 'items', json(items), 'hora', hora, 'borrado', borrado, 'creado_por', creado_por, 'creado_en', creado_en, 'actualizado_en', actualizado_en, 'modificado_por', modificado_por, 'rev', rev) AS fila FROM boletas WHERE 1`,
  `SELECT 'productos' AS tabla, rev, json_object( 'id', id, 'nombre', nombre, 'categoria', categoria, 'alias', json(alias), 'borrado', borrado, 'actualizado_en', actualizado_en, 'modificado_por', modificado_por, 'rev', rev) AS fila FROM productos WHERE 1`,
  ...SELECTS_NEGOCIOS,
];

/* ---------- Escritura ---------- */
export async function recibirCambios(request, env, usuario, json) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }

  const cambios = body && Array.isArray(body.cambios) ? body.cambios : null;
  if (!cambios) return json({ error: 'Falta "cambios"' }, 400);
  if (cambios.length > MAX_CAMBIOS_POR_ENVIO) return json({ error: 'Demasiados cambios en un envío' }, 413);

  const aceptados = [];
  const rechazados = [];
  const sentencias = [];
  const ahora = new Date().toISOString();
  const subir = env.DB.prepare('UPDATE secuencia SET valor = valor + 1 WHERE id = 1');

  for (const c of cambios) {
    const tabla = c && c.tabla;
    const f = c && c.fila;
    const id = f && typeof f.id === 'string' ? f.id : null;
    const tipo = TABLAS[tabla];
    const limpia = tipo ? tipo.limpiar(f) : { error: 'tabla desconocida' };
    if (limpia.error) { rechazados.push({ tabla, id, error: limpia.error }); continue; }

    sentencias.push(subir);
    sentencias.push(tipo.sql(env, limpia.fila, usuario.email, ahora));
    aceptados.push({ tabla, id: limpia.fila.id });
  }

  // Un batch de D1 es una sola transacción: o entra todo o nada.
  if (sentencias.length) await env.DB.batch(sentencias);
  return json({ aceptados, rechazados });
}

const REV = '(SELECT valor FROM secuencia WHERE id = 1)';

function sqlTransaccion(env, f, email, ahora) {
  return env.DB.prepare(
    `INSERT INTO transacciones (id, fecha, descripcion, categoria, tipo, monto_cent, notas, evento,
                                borrado, creado_por, creado_en, actualizado_en, modificado_por, rev, boleta_id,
                                producto_id, cantidad, negocio_id, medio, lat, lng, lugar_id,
                                tarjeta_id, usd_cent, usado_por, recurrente_id, cuenta_id, viaje, hora, canal, persona_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?10, ${REV}, ?13, COALESCE(?14, ''), COALESCE(?15, 0), COALESCE(?16, ''), COALESCE(?17, ''),
             ${coordSql(18, null)}, ${coordSql(19, null)}, COALESCE(?20, ''),
             COALESCE(?21, ''), COALESCE(?22, 0), COALESCE(?23, ''), COALESCE(?24, ''), COALESCE(?25, ''), COALESCE(?26, ''),
             COALESCE(?27, ''), COALESCE(?28, ''), COALESCE(?29, ''))
     ON CONFLICT(id) DO UPDATE SET
       fecha = excluded.fecha, descripcion = excluded.descripcion, categoria = excluded.categoria,
       tipo = excluded.tipo, monto_cent = excluded.monto_cent, notas = excluded.notas,
       evento = excluded.evento, borrado = excluded.borrado, boleta_id = excluded.boleta_id,
       -- Un teléfono con la versión anterior no envía estos campos: se conservan
       producto_id = COALESCE(?14, transacciones.producto_id), cantidad = COALESCE(?15, transacciones.cantidad),
       negocio_id = COALESCE(?16, transacciones.negocio_id), medio = COALESCE(?17, transacciones.medio),
       lat = ${coordSql(18, 'transacciones.lat')}, lng = ${coordSql(19, 'transacciones.lng')},
       lugar_id = COALESCE(?20, transacciones.lugar_id),
       tarjeta_id = COALESCE(?21, transacciones.tarjeta_id), usd_cent = COALESCE(?22, transacciones.usd_cent),
       usado_por = COALESCE(?23, transacciones.usado_por), recurrente_id = COALESCE(?24, transacciones.recurrente_id),
       cuenta_id = COALESCE(?25, transacciones.cuenta_id), viaje = COALESCE(?26, transacciones.viaje),
       hora = COALESCE(?27, transacciones.hora), canal = COALESCE(?28, transacciones.canal),
       persona_id = COALESCE(?29, transacciones.persona_id),
       actualizado_en = excluded.actualizado_en, modificado_por = excluded.modificado_por,
       rev = excluded.rev`
  ).bind(f.id, f.fecha, f.descripcion, f.categoria, f.tipo, f.monto_cent, f.notas, f.evento,
         f.borrado, email, anotadoEn(f.creado_en, ahora), f.actualizado_en, f.boleta_id, f.producto_id, f.cantidad, f.negocio_id, f.medio,
         f.lat, f.lng, f.lugar_id, f.tarjeta_id, f.usd_cent, f.usado_por, f.recurrente_id, f.cuenta_id, f.viaje,
         f.hora, f.canal, f.persona_id);
}

/* lat/lng: null = no vino (versión anterior) → se conserva; '' = quitar el lugar; número = poner */
function coordSql(n, previo) {
  return `CASE WHEN ?${n} IS NULL THEN ${previo ?? 'NULL'} WHEN ?${n} = '' THEN NULL ELSE ?${n} END`;
}

function sqlBoleta(env, f, email, ahora) {
  return env.DB.prepare(
    `INSERT INTO boletas (id, fecha, tienda, ruc, comprobante, total_cent, qr_ok, items,
                          borrado, creado_por, creado_en, actualizado_en, modificado_por, rev, hora)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?10, ${REV}, COALESCE(?13, ''))
     ON CONFLICT(id) DO UPDATE SET
       hora = COALESCE(?13, boletas.hora),   -- la versión anterior no la envía: se conserva
       fecha = excluded.fecha, tienda = excluded.tienda, ruc = excluded.ruc,
       comprobante = excluded.comprobante, total_cent = excluded.total_cent, qr_ok = excluded.qr_ok,
       items = excluded.items, borrado = excluded.borrado,
       actualizado_en = excluded.actualizado_en, modificado_por = excluded.modificado_por,
       rev = excluded.rev`
  ).bind(f.id, f.fecha, f.tienda, f.ruc, f.comprobante, f.total_cent, f.qr_ok, JSON.stringify(f.items),
         f.borrado, email, ahora, f.actualizado_en, f.hora);
}

function sqlProducto(env, f, email) {
  return env.DB.prepare(
    `INSERT INTO productos (id, nombre, categoria, alias, borrado, actualizado_en, modificado_por, rev)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ${REV})
     ON CONFLICT(id) DO UPDATE SET
       nombre = excluded.nombre, categoria = excluded.categoria, alias = excluded.alias,
       borrado = excluded.borrado, actualizado_en = excluded.actualizado_en,
       modificado_por = excluded.modificado_por, rev = excluded.rev`
  ).bind(f.id, f.nombre, f.categoria, JSON.stringify(f.alias), f.borrado, f.actualizado_en, email);
}

function sqlPresupuesto(env, f, email) {
  return env.DB.prepare(
    `INSERT INTO presupuestos (id, mes, categoria, monto_cent, borrado, actualizado_en, modificado_por, rev)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ${REV})
     ON CONFLICT(id) DO UPDATE SET
       monto_cent = excluded.monto_cent, borrado = excluded.borrado,
       actualizado_en = excluded.actualizado_en, modificado_por = excluded.modificado_por,
       rev = excluded.rev`
  ).bind(f.id, f.mes, f.categoria, f.monto_cent, f.borrado, f.actualizado_en, email);
}

/* ---------- Validación: el servidor no confía en el teléfono ---------- */
const texto = (v, max, obligatorio) => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, ' ');
  if (obligatorio && !t) return null;
  return t.length <= max ? t : null;
};
/* null/undefined = no vino · '' = quitar · número dentro del rango = poner · false = inválido */
const coordOk = (v, max) => {
  if (v === undefined || v === null) return null;
  if (v === '') return '';
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? Math.round(v * 1e6) / 1e6 : false;
};
const borradoOk = v => v === 0 || v === 1 || v === true || v === false;
const fechaIsoOk = v => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

function fechaReal(f) {
  const d = new Date(f + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

function limpiarTransaccion(f) {
  if (!f || typeof f !== 'object')                               return { error: 'fila vacía' };
  if (typeof f.id !== 'string' || !ID_RE.test(f.id))             return { error: 'id inválido' };
  if (typeof f.fecha !== 'string' || !FECHA_RE.test(f.fecha) || !fechaReal(f.fecha)) return { error: 'fecha inválida' };
  if (f.tipo !== 'Ingreso' && f.tipo !== 'Gasto')                return { error: 'tipo inválido' };
  if (!categoriaValida(f.tipo, f.categoria))                     return { error: 'categoría inválida' };
  if (!Number.isInteger(f.monto_cent) || f.monto_cent <= 0 || f.monto_cent > MAX_CENT) return { error: 'monto inválido' };
  const descripcion = texto(f.descripcion, 120, true);
  if (descripcion === null)                                      return { error: 'descripción inválida' };
  const notas = texto(f.notas, 500, false);
  if (notas === null)                                            return { error: 'notas inválidas' };
  const evento = texto(f.evento, 60, false);
  if (evento === null)                                           return { error: 'evento inválido' };
  if (!borradoOk(f.borrado))                                     return { error: 'borrado inválido' };
  if (!fechaIsoOk(f.actualizado_en))                             return { error: 'actualizado_en inválido' };
  const boleta_id = f.boleta_id === undefined || f.boleta_id === null ? '' : f.boleta_id;
  if (boleta_id !== '' && (typeof boleta_id !== 'string' || !ID_RE.test(boleta_id))) return { error: 'boleta_id inválido' };
  // producto_id / cantidad: null = no vino el campo (versión anterior de la app) → se conserva lo guardado
  const producto_id = f.producto_id === undefined || f.producto_id === null ? null : f.producto_id;
  if (producto_id !== null && producto_id !== '' && (typeof producto_id !== 'string' || !ID_RE.test(producto_id))) return { error: 'producto_id inválido' };
  const cantidad = f.cantidad === undefined || f.cantidad === null ? null : f.cantidad;
  if (cantidad !== null && (typeof cantidad !== 'number' || !Number.isFinite(cantidad) || cantidad < 0 || cantidad > 10000)) return { error: 'cantidad inválida' };
  // negocio_id: null = no vino el campo (versión anterior de la app) → se conserva lo guardado
  const negocio_id = f.negocio_id === undefined || f.negocio_id === null ? null : f.negocio_id;
  if (negocio_id !== null && negocio_id !== '' && (typeof negocio_id !== 'string' || !ID_RE.test(negocio_id))) return { error: 'negocio_id inválido' };
  // medio: por dónde entró o salió la plata de la caja de un negocio (null = conservar)
  const medio = f.medio === undefined || f.medio === null ? null : f.medio;
  if (medio !== null && !['', 'efectivo', 'yape'].includes(medio)) return { error: 'medio inválido' };
  // Dónde se hizo el gasto (ver coordSql). lugar_id: null = conservar, '' = ninguno
  const lat = coordOk(f.lat, 90), lng = coordOk(f.lng, 180);
  if (lat === false || lng === false || (lat === '') !== (lng === '') || (lat === null) !== (lng === null)) return { error: 'ubicación inválida' };
  const lugar_id = f.lugar_id === undefined || f.lugar_id === null ? null : f.lugar_id;
  if (lugar_id !== null && lugar_id !== '' && (typeof lugar_id !== 'string' || !ID_RE.test(lugar_id))) return { error: 'lugar_id inválido' };
  // Compra con tarjeta de crédito (null = no vino: versión anterior de la app → se conserva)
  const tarjeta_id = f.tarjeta_id ?? null, recurrente_id = f.recurrente_id ?? null, usd_cent = f.usd_cent ?? null;
  if (tarjeta_id !== null && tarjeta_id !== '' && (typeof tarjeta_id !== 'string' || !ID_RE.test(tarjeta_id))) return { error: 'tarjeta_id inválido' };
  if (recurrente_id !== null && recurrente_id !== '' && (typeof recurrente_id !== 'string' || !ID_RE.test(recurrente_id))) return { error: 'recurrente_id inválido' };
  if (usd_cent !== null && (!Number.isInteger(usd_cent) || usd_cent < 0 || usd_cent > MAX_CENT)) return { error: 'monto en dólares inválido' };
  const usado_por = f.usado_por === undefined || f.usado_por === null ? null : texto(f.usado_por, 120, false);
  if (usado_por === null && f.usado_por !== undefined && f.usado_por !== null) return { error: 'usado_por inválido' };
  // De qué cuenta salió o a cuál entró (null = no vino: se conserva). Con tarjeta de crédito no sale de ninguna todavía.
  const cuenta_id = f.cuenta_id ?? null;
  if (cuenta_id !== null && cuenta_id !== '' && (typeof cuenta_id !== 'string' || !ID_RE.test(cuenta_id))) return { error: 'cuenta_id inválido' };
  // Recorrido de un pasaje (null = no vino: se conserva)
  const viaje = f.viaje ?? null;
  if (viaje !== null && viaje !== '' && viaje !== SIN_RUTA && !leerViaje(viaje)) return { error: 'viaje inválido' };
  // Hora del pago y si fue con débito, Plin o transferencia (null = no vino: se conserva)
  const hora = f.hora ?? null;
  if (hora !== null && (typeof hora !== 'string' || !HORA_RE.test(hora))) return { error: 'hora inválida' };
  const canal = f.canal ?? null;
  if (canal !== null && !['', 'debito', 'plin', 'transferencia'].includes(canal)) return { error: 'canal inválido' };
  // Quién pagó, si no fue quien lo anota (null = no vino: se conserva)
  const persona_id = f.persona_id ?? null;
  if (persona_id !== null && persona_id !== '' && (typeof persona_id !== 'string' || !ID_RE.test(persona_id))) return { error: 'persona_id inválido' };
  const gasto = f.tipo === 'Gasto';
  return { fila: {
    id: f.id, fecha: f.fecha, descripcion, categoria: f.categoria, tipo: f.tipo,
    monto_cent: f.monto_cent, notas, evento, borrado: f.borrado ? 1 : 0, actualizado_en: f.actualizado_en, creado_en: f.creado_en,
    boleta_id, producto_id: f.tipo === 'Gasto' ? producto_id : '', cantidad: f.tipo === 'Gasto' ? cantidad : 0,
    negocio_id, medio, lat, lng, lugar_id,
    tarjeta_id: gasto ? tarjeta_id : '', usd_cent: gasto ? usd_cent : 0,
    usado_por: gasto ? usado_por : '', recurrente_id: gasto ? recurrente_id : '',
    cuenta_id: gasto && tarjeta_id ? '' : cuenta_id, viaje: gasto ? viaje : '',
    hora, canal: cuenta_id === '' || (gasto && tarjeta_id) ? '' : canal, persona_id,
  } };
}

function limpiarPresupuesto(f) {
  if (!f || typeof f !== 'object')                               return { error: 'fila vacía' };
  if (typeof f.mes !== 'string' || !MES_RE.test(f.mes))          return { error: 'mes inválido' };
  if (!CATEGORIAS_GASTO.includes(f.categoria))                   return { error: 'categoría inválida' };
  if (f.id !== `${f.mes}|${f.categoria}`)                        return { error: 'id inválido' };
  if (!Number.isInteger(f.monto_cent) || f.monto_cent < 0 || f.monto_cent > MAX_CENT) return { error: 'monto inválido' };
  if (!borradoOk(f.borrado))                                     return { error: 'borrado inválido' };
  if (!fechaIsoOk(f.actualizado_en))                             return { error: 'actualizado_en inválido' };
  return { fila: {
    id: f.id, mes: f.mes, categoria: f.categoria, monto_cent: f.monto_cent,
    borrado: f.borrado ? 1 : 0, actualizado_en: f.actualizado_en,
  } };
}

const MAX_ITEMS = 150;
const UNIDADES = ['u', 'kg', 'l'];

function limpiarBoleta(f) {
  if (!f || typeof f !== 'object')                               return { error: 'fila vacía' };
  if (typeof f.id !== 'string' || !ID_RE.test(f.id))             return { error: 'id inválido' };
  if (typeof f.fecha !== 'string' || !FECHA_RE.test(f.fecha) || !fechaReal(f.fecha)) return { error: 'fecha inválida' };
  const tienda = texto(f.tienda, 80, true);
  if (tienda === null)                                           return { error: 'tienda inválida' };
  const ruc = texto(f.ruc, 11, false);
  if (ruc === null || (ruc && !/^\d{11}$/.test(ruc)))           return { error: 'RUC inválido' };
  const comprobante = texto(f.comprobante, 30, false);
  if (comprobante === null)                                      return { error: 'comprobante inválido' };
  if (!Number.isInteger(f.total_cent) || f.total_cent < 0 || f.total_cent > MAX_CENT) return { error: 'total inválido' };
  if (!Array.isArray(f.items) || f.items.length > MAX_ITEMS)     return { error: 'productos inválidos' };
  const hora = f.hora ?? null;
  if (hora !== null && (typeof hora !== 'string' || !HORA_RE.test(hora))) return { error: 'hora inválida' };
  const items = [];
  for (const it of f.items) {
    const r = limpiarItem(it);
    if (r.error) return { error: 'producto: ' + r.error };
    items.push(r.item);
  }
  if (!borradoOk(f.borrado))                                     return { error: 'borrado inválido' };
  if (!fechaIsoOk(f.actualizado_en))                             return { error: 'actualizado_en inválido' };
  return { fila: {
    id: f.id, fecha: f.fecha, tienda, ruc, comprobante, total_cent: f.total_cent,
    qr_ok: f.qr_ok ? 1 : 0, items, hora, borrado: f.borrado ? 1 : 0, actualizado_en: f.actualizado_en,
  } };
}

function limpiarItem(it) {
  if (!it || typeof it !== 'object')                             return { error: 'vacío' };
  const textoBoleta = texto(it.texto, 80, false);
  const nombre = texto(it.nombre, 80, true);
  if (textoBoleta === null || nombre === null)                   return { error: 'nombre' };
  const producto_id = it.producto_id || '';
  if (producto_id && (typeof producto_id !== 'string' || !ID_RE.test(producto_id))) return { error: 'producto_id' };
  if (typeof it.cantidad !== 'number' || !Number.isFinite(it.cantidad) || it.cantidad <= 0 || it.cantidad > 10000) return { error: 'cantidad' };
  if (!UNIDADES.includes(it.unidad))                             return { error: 'unidad' };
  if (!Number.isInteger(it.precio_cent) || it.precio_cent < 0 || it.precio_cent > MAX_CENT) return { error: 'precio' };
  if (!Number.isInteger(it.total_cent) || it.total_cent < 0 || it.total_cent > MAX_CENT) return { error: 'total' };
  if (!CATEGORIAS_GASTO.includes(it.categoria))                  return { error: 'categoría' };
  const codigo = it.codigo || '';
  if (codigo && !codigoValido(codigo))                           return { error: 'código de barras' };
  return { item: {
    texto: textoBoleta, codigo, producto_id, nombre, cantidad: Math.round(it.cantidad * 1000) / 1000,
    unidad: it.unidad, precio_cent: it.precio_cent, total_cent: it.total_cent, categoria: it.categoria,
  } };
}

function limpiarProducto(f) {
  if (!f || typeof f !== 'object')                               return { error: 'fila vacía' };
  if (typeof f.id !== 'string' || !ID_RE.test(f.id))             return { error: 'id inválido' };
  const nombre = texto(f.nombre, 80, true);
  if (nombre === null)                                           return { error: 'nombre inválido' };
  if (!CATEGORIAS_GASTO.includes(f.categoria))                   return { error: 'categoría inválida' };
  if (!Array.isArray(f.alias) || f.alias.length > 50)            return { error: 'alias inválidos' };
  const alias = [];
  for (const a of f.alias) {
    const t = texto(a, 80, true);
    if (t === null)                                              return { error: 'alias inválido' };
    if (!alias.includes(t)) alias.push(t);
  }
  if (!borradoOk(f.borrado))                                     return { error: 'borrado inválido' };
  if (!fechaIsoOk(f.actualizado_en))                             return { error: 'actualizado_en inválido' };
  return { fila: { id: f.id, nombre, categoria: f.categoria, alias, borrado: f.borrado ? 1 : 0, actualizado_en: f.actualizado_en } };
}

/* Tablas que sincronizan: cómo se validan y cómo se guardan */
const TABLAS = {
  transacciones: { limpiar: limpiarTransaccion, sql: sqlTransaccion },
  presupuestos:  { limpiar: limpiarPresupuesto, sql: sqlPresupuesto },
  boletas:       { limpiar: limpiarBoleta,      sql: sqlBoleta },
  productos:     { limpiar: limpiarProducto,    sql: sqlProducto },
  ...TABLAS_NEGOCIO,
};
