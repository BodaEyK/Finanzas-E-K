/* ============================================================
   FINANZAS E&K v2 — Inicio de sesión propio

   POST /api/registro  { codigo, email, nombre, password }
        Crea la cuenta (o cambia la contraseña) de un correo permitido.
        Exige el código de invitación; así nadie más puede crear cuentas.
   POST /api/login     { email, password }  → cookie de sesión (30 días)
   POST /api/logout                          → borra la sesión
   POST /api/cambiar-clave { actual, nueva }  → con sesión; cierra las otras sesiones
   GET  /api/yo                              → { email, nombre, miembros }

   Contraseñas: PBKDF2-SHA256 con sal única por usuario.
   Sesiones: token aleatorio en cookie HttpOnly; en la base solo su hash.
   ============================================================ */

const ITERACIONES = 100_000;            // máximo que permite PBKDF2 en Workers
const DIAS_SESION = 30;
const RENOVAR_SI_QUEDAN_DIAS = 15;      // al usarla, se extiende otros 30 días
const COOKIE = 'fek_sesion';
const MAX_FALLOS_EMAIL = 5;             // por correo...
const MAX_FALLOS_IP = 20;               // ...y por red (la casa comparte IP)
const VENTANA_MIN = 15;                 // en esta cantidad de minutos
const MIN_PASSWORD = 10;

const enc = new TextEncoder();

/* ---------- utilidades ---------- */
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ahora = () => new Date();
const iso = d => d.toISOString();
const masDias = (d, n) => new Date(d.getTime() + n * 86_400_000);

async function sha256(texto) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(texto)));
}

async function pbkdf2(password, sal, iteraciones) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones }, base, 256);
}

function igualSeguro(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}

function normalizarEmail(e) {
  return typeof e === 'string' ? e.trim().toLowerCase() : '';
}

export function emailsPermitidos(env) {
  return String(env.EMAILS_PERMITIDOS || '')
    .split(',').map(normalizarEmail).filter(Boolean);
}

function ipDe(request) {
  return request.headers.get('CF-Connecting-IP') || 'desconocida';
}

/* ---------- límite de intentos ---------- */
async function bloqueado(env, claves) {
  const desde = iso(new Date(Date.now() - VENTANA_MIN * 60_000));
  for (const clave of claves) {
    const fila = await env.DB
      .prepare('SELECT COUNT(*) AS n FROM intentos_fallidos WHERE clave = ? AND en > ?')
      .bind(clave, desde).first();
    const max = clave.startsWith('ip:') ? MAX_FALLOS_IP : MAX_FALLOS_EMAIL;
    if (fila && fila.n >= max) return true;
  }
  return false;
}

async function anotarFallo(env, claves) {
  const en = iso(ahora());
  await env.DB.batch([
    ...claves.map(c => env.DB.prepare('INSERT INTO intentos_fallidos (clave, en) VALUES (?, ?)').bind(c, en)),
    // limpieza de lo viejo (más de un día)
    env.DB.prepare('DELETE FROM intentos_fallidos WHERE en < ?').bind(iso(masDias(ahora(), -1))),
  ]);
}

async function limpiarFallos(env, claves) {
  await env.DB.batch(claves.map(c => env.DB.prepare('DELETE FROM intentos_fallidos WHERE clave = ?').bind(c)));
}

/* ---------- sesiones ---------- */
function cookieSesion(token, expira) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Expires=${expira.toUTCString()}`;
}
const cookieBorrada = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

function tokenDeCookie(request) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`));
  return m ? m[1] : null;
}

async function crearSesion(env, email) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const creada = ahora();
  const expira = masDias(creada, DIAS_SESION);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sesiones (token_hash, email, creada_en, expira_en) VALUES (?, ?, ?, ?)')
      .bind(await sha256(token), email, iso(creada), iso(expira)),
    env.DB.prepare('DELETE FROM sesiones WHERE expira_en < ?').bind(iso(creada)),
  ]);
  return { token, expira };
}

/**
 * Devuelve { email, nombre, setCookie? } si la petición trae una sesión válida.
 * Si a la sesión le quedan pocos días, la extiende (setCookie).
 */
export async function usuarioDeSesion(request, env) {
  const token = tokenDeCookie(request);
  if (!token) return null;
  const th = await sha256(token);
  const fila = await env.DB
    .prepare(`SELECT s.email, s.expira_en, u.nombre FROM sesiones s JOIN usuarios u ON u.email = s.email
              WHERE s.token_hash = ?`)
    .bind(th).first();
  if (!fila) return null;
  // Un correo quitado de la lista de permitidos pierde el acceso al instante
  if (!emailsPermitidos(env).includes(fila.email)) return null;

  const expira = new Date(fila.expira_en);
  const hoy = ahora();
  if (expira <= hoy) {
    await env.DB.prepare('DELETE FROM sesiones WHERE token_hash = ?').bind(th).run();
    return null;
  }
  let setCookie;
  if (expira < masDias(hoy, RENOVAR_SI_QUEDAN_DIAS)) {
    const nueva = masDias(hoy, DIAS_SESION);
    await env.DB.prepare('UPDATE sesiones SET expira_en = ? WHERE token_hash = ?').bind(iso(nueva), th).run();
    setCookie = cookieSesion(token, nueva);
  }
  return { email: fila.email, nombre: fila.nombre, setCookie };
}

/* ---------- endpoints ---------- */
export async function manejarAuth(request, env, url, json) {
  const ruta = url.pathname;

  if (ruta === '/api/yo' && request.method === 'GET') {
    const u = await usuarioDeSesion(request, env);
    if (!u) return json({ error: 'Sin sesión' }, 401);
    // Los nombres de la familia, para mostrar quién registró cada movimiento
    const { results } = await env.DB.prepare('SELECT email, nombre FROM usuarios ORDER BY creado_en').all();
    const permitidos = emailsPermitidos(env);
    const miembros = results.filter(m => permitidos.includes(m.email));
    const res = json({ email: u.email, nombre: u.nombre, miembros });
    if (u.setCookie) res.headers.append('Set-Cookie', u.setCookie);
    return res;
  }

  if (request.method !== 'POST') return null;

  if (ruta === '/api/logout') {
    const token = tokenDeCookie(request);
    if (token) await env.DB.prepare('DELETE FROM sesiones WHERE token_hash = ?').bind(await sha256(token)).run();
    const res = json({ ok: true });
    res.headers.append('Set-Cookie', cookieBorrada());
    return res;
  }

  if (ruta === '/api/cambiar-clave') return cambiarClave(request, env, json);

  if (ruta !== '/api/login' && ruta !== '/api/registro') return null;

  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  const email = normalizarEmail(body && body.email);
  const password = body && typeof body.password === 'string' ? body.password : '';
  const claves = ['ip:' + ipDe(request), ...(email ? ['email:' + email] : [])];

  if (await bloqueado(env, claves)) {
    return json({ error: `Demasiados intentos. Espera ${VENTANA_MIN} minutos.` }, 429);
  }

  if (ruta === '/api/registro') return registro(env, body, email, password, claves, json);
  return login(env, email, password, claves, json);
}

async function registro(env, body, email, password, claves, json) {
  const codigo = body && typeof body.codigo === 'string' ? body.codigo.trim() : '';
  const nombre = body && typeof body.nombre === 'string' ? body.nombre.trim().slice(0, 40) : '';
  const esperado = env.CODIGO_INVITACION;

  if (typeof esperado !== 'string' || esperado.length < 16 || !igualSeguro(codigo, esperado)) {
    await anotarFallo(env, claves);
    return json({ error: 'Código de invitación incorrecto' }, 403);
  }
  if (!emailsPermitidos(env).includes(email)) {
    await anotarFallo(env, claves);
    return json({ error: 'Este correo no está autorizado' }, 403);
  }
  if (!nombre) return json({ error: 'Escribe tu nombre' }, 400);
  if (password.length < MIN_PASSWORD || password.length > 200) {
    return json({ error: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres` }, 400);
  }

  const sal = crypto.getRandomValues(new Uint8Array(16));
  const hash = b64(await pbkdf2(password, sal, ITERACIONES));
  const t = iso(ahora());
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO usuarios (email, nombre, hash, sal, iteraciones, creado_en, cambiado_en)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT(email) DO UPDATE SET nombre = excluded.nombre, hash = excluded.hash,
         sal = excluded.sal, iteraciones = excluded.iteraciones, cambiado_en = excluded.cambiado_en`
    ).bind(email, nombre, hash, b64(sal), ITERACIONES, t),
    // Cambiar la contraseña cierra las sesiones abiertas en otros teléfonos
    env.DB.prepare('DELETE FROM sesiones WHERE email = ?').bind(email),
  ]);
  await limpiarFallos(env, claves);

  const { token, expira } = await crearSesion(env, email);
  const res = json({ email, nombre });
  res.headers.append('Set-Cookie', cookieSesion(token, expira));
  return res;
}

// Hash de relleno: si el correo no existe, igual se calcula un PBKDF2
// para que el tiempo de respuesta no revele qué correos tienen cuenta.
const SAL_RELLENO = new Uint8Array(16);

async function login(env, email, password, claves, json) {
  const u = email
    ? await env.DB.prepare('SELECT email, nombre, hash, sal, iteraciones FROM usuarios WHERE email = ?').bind(email).first()
    : null;

  const calculado = b64(await pbkdf2(password, u ? deB64(u.sal) : SAL_RELLENO, u ? u.iteraciones : ITERACIONES));
  const ok = !!u && igualSeguro(calculado, u.hash) && emailsPermitidos(env).includes(email);

  if (!ok) {
    await anotarFallo(env, claves);
    return json({ error: 'Correo o contraseña incorrectos' }, 401);
  }
  await limpiarFallos(env, claves);

  const { token, expira } = await crearSesion(env, u.email);
  const res = json({ email: u.email, nombre: u.nombre });
  res.headers.append('Set-Cookie', cookieSesion(token, expira));
  return res;
}

/**
 * Cambia la contraseña de quien tiene la sesión abierta.
 * Pide la actual (una sesión robada no basta) y cierra las sesiones de
 * los otros equipos; la de este equipo sigue abierta.
 * La contraseña equivocada responde 403, no 401, para no cerrar la sesión.
 */
async function cambiarClave(request, env, json) {
  const u = await usuarioDeSesion(request, env);
  if (!u) return json({ error: 'Sin sesión' }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON inválido' }, 400); }
  const actual = body && typeof body.actual === 'string' ? body.actual : '';
  const nueva = body && typeof body.nueva === 'string' ? body.nueva : '';
  const claves = ['ip:' + ipDe(request), 'email:' + u.email];

  if (await bloqueado(env, claves)) {
    return json({ error: `Demasiados intentos. Espera ${VENTANA_MIN} minutos.` }, 429);
  }
  if (nueva.length < MIN_PASSWORD || nueva.length > 200) {
    return json({ error: `La contraseña nueva debe tener al menos ${MIN_PASSWORD} caracteres` }, 400);
  }

  const fila = await env.DB.prepare('SELECT hash, sal, iteraciones FROM usuarios WHERE email = ?').bind(u.email).first();
  const calculado = b64(await pbkdf2(actual, deB64(fila.sal), fila.iteraciones));
  if (!igualSeguro(calculado, fila.hash)) {
    await anotarFallo(env, claves);
    return json({ error: 'La contraseña actual no es correcta' }, 403);
  }
  if (actual === nueva) return json({ error: 'La contraseña nueva debe ser distinta de la actual' }, 400);

  const sal = crypto.getRandomValues(new Uint8Array(16));
  const hash = b64(await pbkdf2(nueva, sal, ITERACIONES));
  const esta = await sha256(tokenDeCookie(request));
  await env.DB.batch([
    env.DB.prepare('UPDATE usuarios SET hash = ?, sal = ?, iteraciones = ?, cambiado_en = ? WHERE email = ?')
      .bind(hash, b64(sal), ITERACIONES, iso(ahora()), u.email),
    env.DB.prepare('DELETE FROM sesiones WHERE email = ? AND token_hash != ?').bind(u.email, esta),
  ]);
  await limpiarFallos(env, claves);
  const res = json({ ok: true });
  if (u.setCookie) res.headers.append('Set-Cookie', u.setCookie);
  return res;
}
