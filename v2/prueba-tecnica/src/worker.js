/* ============================================================
   FINANZAS E&K v2 — PRUEBA TÉCNICA · Worker (API)

   Sesión (ver auth.js): /api/registro, /api/login, /api/logout, /api/yo

   Sincronización (requiere sesión):
   GET  /api/cambios?desde=<rev>  → filas con rev mayor a <rev>
   POST /api/cambios              → { cambios: [...] } desde el teléfono

   Cada cambio aceptado recibe un número de versión (rev) nuevo y
   creciente. Así cada teléfono pide "lo que hay después de lo último
   que vi". Si dos teléfonos cambian la misma fila, gana el último que
   llega al servidor.
   ============================================================ */

import { manejarAuth, usuarioDeSesion } from './auth.js';

const MAX_CAMBIOS_POR_ENVIO = 200;
const MAX_FILAS_POR_LECTURA = 500;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return json({ error: 'No encontrado' }, 404);

    try {
      // Los POST solo se aceptan desde la propia app (defensa extra contra
      // formularios de otros sitios; la cookie ya es SameSite=Strict).
      if (request.method === 'POST') {
        const origen = request.headers.get('Origin');
        if (origen && origen !== url.origin) return json({ error: 'Origen no permitido' }, 403);
        if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) {
          return json({ error: 'Se esperaba JSON' }, 415);
        }
      }

      const respuestaAuth = await manejarAuth(request, env, url, json);
      if (respuestaAuth) return respuestaAuth;

      if (url.pathname === '/api/cambios') {
        const usuario = await usuarioDeSesion(request, env);
        if (!usuario) return json({ error: 'Sin sesión' }, 401);

        let res;
        if (request.method === 'GET')       res = await leerCambios(url, env);
        else if (request.method === 'POST') res = await recibirCambios(request, env, usuario);
        else                                res = json({ error: 'Método no permitido' }, 405);
        if (usuario.setCookie) res.headers.append('Set-Cookie', usuario.setCookie);
        return res;
      }

      return json({ error: 'No encontrado' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: 'Error interno' }, 500);
    }
  },
};

async function leerCambios(url, env) {
  const desde = Number.parseInt(url.searchParams.get('desde') || '0', 10);
  if (!Number.isInteger(desde) || desde < 0) return json({ error: 'Parámetro "desde" inválido' }, 400);

  const { results } = await env.DB
    .prepare(`SELECT id, texto, monto_cent, borrado, actualizado_en, rev, modificado_por
              FROM registros WHERE rev > ? ORDER BY rev LIMIT ?`)
    .bind(desde, MAX_FILAS_POR_LECTURA)
    .all();

  const rev = results.length ? results[results.length - 1].rev : desde;
  return json({ cambios: results, rev, hayMas: results.length === MAX_FILAS_POR_LECTURA });
}

async function recibirCambios(request, env, usuario) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }

  const cambios = body && Array.isArray(body.cambios) ? body.cambios : null;
  if (!cambios) return json({ error: 'Falta "cambios"' }, 400);
  if (cambios.length > MAX_CAMBIOS_POR_ENVIO) return json({ error: 'Demasiados cambios en un envío' }, 413);

  const rechazados = [];
  const validos = [];
  for (const c of cambios) {
    const error = validar(c);
    if (error) rechazados.push({ id: c && c.id, error });
    else validos.push(c);
  }

  if (validos.length) {
    // Un batch de D1 es una transacción: las sentencias corren en orden,
    // así cada una toma el rev siguiente al de la anterior.
    const stmt = env.DB.prepare(
      `INSERT INTO registros (id, texto, monto_cent, borrado, actualizado_en, modificado_por, rev)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(rev), 0) + 1 FROM registros))
       ON CONFLICT(id) DO UPDATE SET
         texto = excluded.texto,
         monto_cent = excluded.monto_cent,
         borrado = excluded.borrado,
         actualizado_en = excluded.actualizado_en,
         modificado_por = excluded.modificado_por,
         rev = (SELECT COALESCE(MAX(rev), 0) + 1 FROM registros)`
    );
    await env.DB.batch(validos.map(c =>
      stmt.bind(c.id, c.texto.trim(), c.monto_cent, c.borrado ? 1 : 0, c.actualizado_en, usuario.email)
    ));
  }

  return json({ aceptados: validos.map(c => c.id), rechazados });
}

/* El servidor no confía en el teléfono: revisa cada campo */
function validar(c) {
  if (!c || typeof c !== 'object')                              return 'Cambio vacío';
  if (typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(c.id)) return 'id inválido';
  if (typeof c.texto !== 'string' || !c.texto.trim() || c.texto.length > 200) return 'texto inválido';
  if (!Number.isInteger(c.monto_cent) || c.monto_cent < 0 || c.monto_cent > 100_000_000) return 'monto inválido';
  if (c.borrado !== 0 && c.borrado !== 1 && c.borrado !== true && c.borrado !== false) return 'borrado inválido';
  if (typeof c.actualizado_en !== 'string' || Number.isNaN(Date.parse(c.actualizado_en))) return 'fecha inválida';
  return null;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
