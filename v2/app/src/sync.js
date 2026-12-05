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

const MAX_CAMBIOS_POR_ENVIO = 200;
const MAX_FILAS_POR_LECTURA = 500;
const MAX_CENT = 1_000_000_000;            // S/ 10 millones: tope de cordura

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const FECHA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/* ---------- Lectura ---------- */
export async function leerCambios(url, env, json) {
  const desde = Number.parseInt(url.searchParams.get('desde') || '0', 10);
  if (!Number.isInteger(desde) || desde < 0) return json({ error: 'Parámetro "desde" inválido' }, 400);

  const { results } = await env.DB.prepare(
    `SELECT 'transacciones' AS tabla, rev, json_object(
        'id', id, 'fecha', fecha, 'descripcion', descripcion, 'categoria', categoria,
        'tipo', tipo, 'monto_cent', monto_cent, 'notas', notas, 'evento', evento,
        'borrado', borrado, 'creado_por', creado_por, 'creado_en', creado_en,
        'actualizado_en', actualizado_en, 'modificado_por', modificado_por, 'rev', rev) AS fila
       FROM transacciones WHERE rev > ?1
     UNION ALL
     SELECT 'presupuestos' AS tabla, rev, json_object(
        'id', id, 'mes', mes, 'categoria', categoria, 'monto_cent', monto_cent,
        'borrado', borrado, 'actualizado_en', actualizado_en,
        'modificado_por', modificado_por, 'rev', rev) AS fila
       FROM presupuestos WHERE rev > ?1
     ORDER BY rev
     LIMIT ?2`
  ).bind(desde, MAX_FILAS_POR_LECTURA).all();

  const cambios = results.map(r => ({ tabla: r.tabla, fila: JSON.parse(r.fila) }));
  const rev = results.length ? results[results.length - 1].rev : desde;
  return json({ cambios, rev, hayMas: results.length === MAX_FILAS_POR_LECTURA });
}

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
    const limpia = tabla === 'transacciones' ? limpiarTransaccion(f)
                 : tabla === 'presupuestos'  ? limpiarPresupuesto(f)
                 : { error: 'tabla desconocida' };
    if (limpia.error) { rechazados.push({ tabla, id, error: limpia.error }); continue; }

    sentencias.push(subir);
    sentencias.push(tabla === 'transacciones'
      ? sqlTransaccion(env, limpia.fila, usuario.email, ahora)
      : sqlPresupuesto(env, limpia.fila, usuario.email));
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
                                borrado, creado_por, creado_en, actualizado_en, modificado_por, rev)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?10, ${REV})
     ON CONFLICT(id) DO UPDATE SET
       fecha = excluded.fecha, descripcion = excluded.descripcion, categoria = excluded.categoria,
       tipo = excluded.tipo, monto_cent = excluded.monto_cent, notas = excluded.notas,
       evento = excluded.evento, borrado = excluded.borrado,
       actualizado_en = excluded.actualizado_en, modificado_por = excluded.modificado_por,
       rev = excluded.rev`
  ).bind(f.id, f.fecha, f.descripcion, f.categoria, f.tipo, f.monto_cent, f.notas, f.evento,
         f.borrado, email, ahora, f.actualizado_en);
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
  return { fila: {
    id: f.id, fecha: f.fecha, descripcion, categoria: f.categoria, tipo: f.tipo,
    monto_cent: f.monto_cent, notas, evento, borrado: f.borrado ? 1 : 0, actualizado_en: f.actualizado_en,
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
