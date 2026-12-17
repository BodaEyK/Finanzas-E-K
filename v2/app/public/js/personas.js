/* ============================================================
   De quién es cada cuenta y cada movimiento (sin pantalla).

   Cada quien anota lo suyo con su usuario (creado_por). Si alguien de la
   casa todavía no usa la app, otra persona anota por ella: la fila lleva
   persona_id y sigue siendo de quien la anotó hasta que se la pase.
   ============================================================ */

import { estado, nombreDe } from './estado.js';
import { normalizar } from './formato.js';

const yo = () => estado.usuario?.email || '';
export const nombrePila = m => String(m?.nombre || '').trim().split(/\s+/)[0];
export const personaDe = id => id ? estado.personas.find(p => p.id === id) || null : null;

export const esMio = f => !f.persona_id && (!f.creado_por || f.creado_por === yo());
/** Nombre de pila de quien es dueño de una cuenta o hizo un movimiento. */
export const dueno = f => f.persona_id ? nombrePila(personaDe(f.persona_id)) || 'otra persona' : nombrePila({ nombre: nombreDe(f.creado_por) });

/** El usuario de una persona anotada a mano, si ya entró a la app. */
export function usuarioDe(p) {
  const otros = estado.miembros.filter(m => m.email !== p.creado_por);
  return otros.find(m => normalizar(nombrePila(m)) === normalizar(nombrePila(p)))
    || (otros.length === 1 && estado.personas.length === 1 ? otros[0] : null);
}
/** Por quiénes anota este usuario. */
export const misPersonas = () => estado.personas.filter(p => p.creado_por === yo());

/** Las demás personas de la casa: [{ id, nombre, persona, email }] */
export function otras() {
  const deMano = estado.personas.map(p => ({ id: p.id, nombre: nombrePila(p), persona: p, email: usuarioDe(p)?.email || '' })).filter(o => o.email !== yo());
  const ya = new Set(deMano.map(o => o.email));
  return [...deMano, ...estado.miembros.filter(m => m.email !== yo() && !ya.has(m.email)).map(m => ({ id: m.email, nombre: nombrePila(m), persona: null, email: m.email }))];
}
/** ¿Esta fila es de esa persona? o: una de otras() */
export const esDe = (f, o) => f.persona_id ? f.persona_id === o.persona?.id : !!o.email && f.creado_por === o.email;

/** Cómo se llama una cuenta para quien mira: "Yape" si es suya, "Yape de Ana" si no. */
export const nombreCuenta = c => esMio(c) ? c.nombre : `${c.nombre} de ${dueno(c)}`;

/** { cuentas, movimientos } anotados a nombre de una persona. */
export const anotadoPor = p => ({
  cuentas: estado.cuentas.filter(c => c.persona_id === p.id).length,
  movimientos: estado.transacciones.filter(t => t.persona_id === p.id).length,
});
