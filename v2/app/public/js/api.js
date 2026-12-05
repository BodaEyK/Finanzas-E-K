/* Llamadas al servidor. La sesión va en una cookie HttpOnly que el
   navegador envía solo; JavaScript nunca la ve. */

export class SinSesion extends Error {}

let _alPerderSesion = () => {};
export function alPerderSesion(fn) { _alPerderSesion = fn; }

export async function api(ruta, opciones = {}) {
  const res = await fetch(ruta, { ...opciones, cache: 'no-store', credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && ruta !== '/api/login') {
    _alPerderSesion();
    throw new SinSesion(data.error || 'Sin sesión');
  }
  if (!res.ok) throw Object.assign(new Error(data.error || `El servidor respondió ${res.status}`), { status: res.status });
  return data;
}

export const postJSON = (ruta, body, extra = {}) => api(ruta, {
  ...extra,
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
