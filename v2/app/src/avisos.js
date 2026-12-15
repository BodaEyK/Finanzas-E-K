/* ============================================================
   Avisos de pago capturados por la app Android. Cada persona ve solo los suyos.
   La publicidad y las claves se descartan; los códigos de seguridad se borran.

   POST /api/avisos  { avisos: [{ id, app, titulo, texto, recibido_en }] }
        → { guardados: [id, …], descartados: [id, …] }
          (los repetidos cuentan como guardados; los inválidos se descartan
           para que el celular no los reintente para siempre)
   GET  /api/avisos?limite=100
        → { avisos: [...] }        (los más recientes primero)
   Los dos requieren sesión.
   ============================================================ */

import { sinCodigos, avisoUtil } from '../public/js/avisos-pago.js';

const MAX_POR_ENVIO = 100;
const ID_RE = /^av[A-Za-z0-9]{20}$/;
const APP_RE = /^[A-Za-z0-9_.]{3,120}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const textoLimpio = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max) : '';

export async function recibirAvisos(request, env, usuario, json) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  const lista = body && Array.isArray(body.avisos) ? body.avisos : null;
  if (!lista) return json({ error: 'Faltan "avisos"' }, 400);
  if (lista.length > MAX_POR_ENVIO) return json({ error: 'Demasiados avisos en un envío' }, 413);

  const ahora = new Date().toISOString();
  const guardados = [];
  const descartados = [];
  const sentencias = [];
  for (const a of lista) {
    const id = a && typeof a.id === 'string' && a.id.length <= 64 ? a.id : null;
    const titulo = textoLimpio(a?.titulo, 300);
    const texto = sinCodigos(textoLimpio(a?.texto, 1000));
    if (!a || !ID_RE.test(a.id) || !APP_RE.test(a.app) || !ISO_RE.test(a.recibido_en) || (!titulo && !texto) || !avisoUtil({ titulo, texto })) {
      if (id) descartados.push(id);
      continue;
    }
    sentencias.push(env.DB.prepare(
      `INSERT OR IGNORE INTO avisos (id, app, titulo, texto, recibido_en, usuario, creado_en)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`).bind(a.id, a.app, titulo, texto, a.recibido_en, usuario.email, ahora));
    guardados.push(a.id);
  }
  if (sentencias.length) await env.DB.batch(sentencias);
  return json({ guardados, descartados });
}

export async function leerAvisos(url, env, usuario, json) {
  const limite = Math.min(300, Math.max(1, Number.parseInt(url.searchParams.get('limite') || '100', 10) || 100));
  const { results } = await env.DB.prepare(
    'SELECT id, app, titulo, texto, recibido_en, usuario FROM avisos WHERE usuario = ?1 ORDER BY recibido_en DESC LIMIT ?2').bind(usuario.email, limite).all();
  return json({ avisos: results });
}
