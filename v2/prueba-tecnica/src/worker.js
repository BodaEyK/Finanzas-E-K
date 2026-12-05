/* ============================================================
   FINANZAS E&K v2 — PRUEBA TÉCNICA · Worker (API de sincronización)

   GET  /api/cambios?desde=<rev>  → filas con rev mayor a <rev>
   POST /api/cambios              → { cambios: [...] } desde el teléfono

   Cada cambio aceptado recibe un número de versión (rev) nuevo y
   creciente. Así cada teléfono pide "lo que hay después de lo último
   que vi". Si dos teléfonos cambian la misma fila, gana el último que
   llega al servidor.
   ============================================================ */

const MAX_CAMBIOS_POR_ENVIO = 200;
const MAX_FILAS_POR_LECTURA = 500;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      // Clave de prueba temporal (luego la reemplaza el inicio de sesión real).
      // Si el servidor no tiene clave configurada, rechaza todo.
      if (!(await claveValida(request.headers.get('X-Clave'), env.CLAVE_PRUEBA))) {
        return json({ error: 'Clave incorrecta' }, 401);
      }
    }

    if (url.pathname === '/api/cambios') {
      try {
        if (request.method === 'GET')  return await leerCambios(url, env);
        if (request.method === 'POST') return await recibirCambios(request, env);
        return json({ error: 'Método no permitido' }, 405);
      } catch (err) {
        return json({ error: 'Error interno', detalle: String(err && err.message || err) }, 500);
      }
    }

    return json({ error: 'No encontrado' }, 404);
  },
};

async function leerCambios(url, env) {
  const desde = Number.parseInt(url.searchParams.get('desde') || '0', 10);
  if (!Number.isInteger(desde) || desde < 0) return json({ error: 'Parámetro "desde" inválido' }, 400);

  const { results } = await env.DB
    .prepare('SELECT id, texto, monto_cent, borrado, actualizado_en, rev FROM registros WHERE rev > ? ORDER BY rev LIMIT ?')
    .bind(desde, MAX_FILAS_POR_LECTURA)
    .all();

  const rev = results.length ? results[results.length - 1].rev : desde;
  return json({ cambios: results, rev, hayMas: results.length === MAX_FILAS_POR_LECTURA });
}

async function recibirCambios(request, env) {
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
      `INSERT INTO registros (id, texto, monto_cent, borrado, actualizado_en, rev)
       VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(rev), 0) + 1 FROM registros))
       ON CONFLICT(id) DO UPDATE SET
         texto = excluded.texto,
         monto_cent = excluded.monto_cent,
         borrado = excluded.borrado,
         actualizado_en = excluded.actualizado_en,
         rev = (SELECT COALESCE(MAX(rev), 0) + 1 FROM registros)`
    );
    await env.DB.batch(validos.map(c =>
      stmt.bind(c.id, c.texto.trim(), c.monto_cent, c.borrado ? 1 : 0, c.actualizado_en)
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

/* Compara las claves por su hash, en tiempo constante */
async function claveValida(enviada, esperada) {
  if (typeof esperada !== 'string' || esperada.length < 16 || typeof enviada !== 'string') return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(enviada)),
    crypto.subtle.digest('SHA-256', enc.encode(esperada)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
