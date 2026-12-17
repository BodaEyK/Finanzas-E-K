/* ============================================================
   FINANZAS E&K v2 — Pasarle a una persona lo que otra anotó por ella

   POST /api/personas/pasar  { persona_id, email }
        → { cuentas, movimientos }

   Las cuentas y movimientos anotados a nombre de la persona pasan a ser de
   su usuario (creado_por). Solo lo puede hacer quien los anotó, y solo hacia
   alguien de la familia que ya tiene usuario. Todo o nada.
   ============================================================ */

import { emailsPermitidos } from './auth.js';

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VALOR = '(SELECT valor FROM secuencia WHERE id = 1)';

export async function pasarPersona(request, env, usuario, json) {
  const body = await request.json().catch(() => null);
  const persona = body?.persona_id, email = body?.email;
  if (typeof persona !== 'string' || !ID_RE.test(persona) || typeof email !== 'string') return json({ error: 'Datos inválidos' }, 400);

  const p = await env.DB.prepare('SELECT creado_por FROM personas WHERE id = ?1 AND borrado = 0').bind(persona).first();
  if (!p) return json({ error: 'No existe esa persona' }, 404);
  if (p.creado_por !== usuario.email) return json({ error: 'Solo puede pasarlo quien lo anotó' }, 403);
  const destino = email !== usuario.email && emailsPermitidos(env).includes(email)
    && await env.DB.prepare('SELECT email FROM usuarios WHERE email = ?1').bind(email).first();
  if (!destino) return json({ error: 'Esa persona todavía no tiene usuario' }, 400);

  const ahora = new Date().toISOString(), yo = usuario.email;
  const DE_ELLA = `(SELECT id FROM cuentas WHERE persona_id = ?1 AND creado_por = ?2)`;
  // Cada fila toma su propio número (los teléfonos leen por páginas): primero se
  // numeran y después cambian de dueño, porque el orden depende de esas columnas
  const numerar = (tabla, filtro) => [
    env.DB.prepare(`UPDATE ${tabla} SET rev = ${VALOR} + (SELECT COUNT(*) FROM ${tabla} x WHERE ${filtro('x')} AND x.id <= ${tabla}.id) WHERE ${filtro(tabla)}`).bind(persona, yo),
    env.DB.prepare(`UPDATE secuencia SET valor = valor + (SELECT COUNT(*) FROM ${tabla} x WHERE ${filtro('x')}) WHERE id = 1`).bind(persona, yo),
  ];
  const suyas = t => `${t}.persona_id = ?1 AND ${t}.creado_por = ?2`;
  // Solo lo que movió sus cuentas; lo pasado entre las de los dos se queda con quien lo anotó
  const movs = t => `${t}.creado_por = ?2 AND ${t}.a_id IN ${DE_ELLA} AND (${t}.de_id = '' OR ${t}.de_id IN ${DE_ELLA})`;
  const r = await env.DB.batch([
    ...numerar('cuenta_movs', movs),
    env.DB.prepare(`UPDATE cuenta_movs SET creado_por = ?3, modificado_por = ?2, actualizado_en = ?4 WHERE ${movs('cuenta_movs')}`).bind(persona, yo, email, ahora),
    ...numerar('transacciones', suyas),
    env.DB.prepare(`UPDATE transacciones SET creado_por = ?3, persona_id = '', modificado_por = ?2, actualizado_en = ?4 WHERE ${suyas('transacciones')}`).bind(persona, yo, email, ahora),
    ...numerar('cuentas', suyas),
    env.DB.prepare(`UPDATE cuentas SET creado_por = ?3, persona_id = '', modificado_por = ?2, actualizado_en = ?4 WHERE ${suyas('cuentas')}`).bind(persona, yo, email, ahora),
    env.DB.prepare('UPDATE secuencia SET valor = valor + 1 WHERE id = 1'),
    env.DB.prepare(`UPDATE personas SET borrado = 1, modificado_por = ?2, actualizado_en = ?3, rev = ${VALOR} WHERE id = ?1`).bind(persona, yo, ahora),
  ]);
  return json({ movimientos: r[5].meta.changes, cuentas: r[8].meta.changes });
}
