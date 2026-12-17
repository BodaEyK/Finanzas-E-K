/* ============================================================
   FINANZAS E&K v2 — Worker (API)

   La página y sus archivos los sirve Cloudflare directamente (carpeta
   public/). Este código solo atiende /api/*.

   Sesión  (auth.js): /api/registro, /api/login, /api/logout, /api/yo
   Datos   (sync.js): /api/cambios   (requiere sesión)
   Escáner (escaner.js): /api/escanear (requiere sesión)
   Constancias (constancia.js): /api/constancia (requiere sesión)
   Personas (personas.js): /api/personas/pasar (requiere sesión)
   Avisos  (avisos.js): /api/avisos   (requiere sesión; app Android)
   Mapa    (direccion.js): /api/direccion, /api/buscar-lugar (requieren sesión)
   Respaldo diario (respaldo.js): tarea programada (cron)
   ============================================================ */

import { manejarAuth, usuarioDeSesion } from './auth.js';
import { leerCambios, recibirCambios } from './sync.js';
import { escanear } from './escaner.js';
import { leerConstancia } from './constancia.js';
import { respaldar } from './respaldo.js';
import { recibirAvisos, leerAvisos } from './avisos.js';
import { pasarPersona } from './personas.js';
import { direccion, buscarLugar } from './direccion.js';

const RUTAS_POST = { '/api/escanear': escanear, '/api/constancia': leerConstancia, '/api/personas/pasar': pasarPersona };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return json({ error: 'No encontrado' }, 404);

    try {
      // Los POST solo se aceptan desde la propia app (la cookie además es SameSite=Strict)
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
        if (request.method === 'GET')       res = await leerCambios(url, env, json);
        else if (request.method === 'POST') res = await recibirCambios(request, env, usuario, json);
        else                                res = json({ error: 'Método no permitido' }, 405);
        if (usuario.setCookie) res.headers.append('Set-Cookie', usuario.setCookie);
        return res;
      }

      if (RUTAS_POST[url.pathname]) {
        if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
        const usuario = await usuarioDeSesion(request, env);
        if (!usuario) return json({ error: 'Sin sesión' }, 401);
        const res = await RUTAS_POST[url.pathname](request, env, usuario, json);
        if (usuario.setCookie) res.headers.append('Set-Cookie', usuario.setCookie);
        return res;
      }

      if (url.pathname === '/api/direccion' || url.pathname === '/api/buscar-lugar') {
        if (request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);
        const usuario = await usuarioDeSesion(request, env);
        if (!usuario) return json({ error: 'Sin sesión' }, 401);
        const res = await (url.pathname === '/api/direccion' ? direccion : buscarLugar)(url, json, ctx);
        if (usuario.setCookie) res.headers.append('Set-Cookie', usuario.setCookie);
        return res;
      }

      if (url.pathname === '/api/avisos') {
        const usuario = await usuarioDeSesion(request, env);
        if (!usuario) return json({ error: 'Sin sesión' }, 401);
        let res;
        if (request.method === 'GET')       res = await leerAvisos(url, env, usuario, json);
        else if (request.method === 'POST') res = await recibirAvisos(request, env, usuario, json);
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

  async scheduled(evento, env, ctx) {
    ctx.waitUntil(respaldar(env));
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
