/* ============================================================
   Pagos por revisar: los avisos de esta persona que todavía no se
   decidieron (sin pantalla). Nada se anota solo.

   Solo cuentan los avisos que llegaron después de agregar la primera
   cuenta: lo anterior ya está en el saldo que se escribió.
   ============================================================ */

import { api } from './api.js';
import { estado, avisar, guardarJuntos } from './estado.js';
import { APPS, leerAviso, emparejar } from './avisos-pago.js';
import { cuentaDeApp, fechaDeAviso, CON_PLIN } from './cuentas.js';
import { esMiNombre, operacionDe } from './constancia.js';
import { normalizar } from './formato.js';
import { diasEntre } from './tarjeta.js';

const CLAVE = 'revisar-separados';   // avisos que la persona dijo que son pagos distintos
const separados = () => { try { return new Set(JSON.parse(localStorage.getItem(CLAVE)) || []); } catch { return new Set(); } };
export function separar(ids) {
  try { localStorage.setItem(CLAVE, JSON.stringify([...new Set([...separados(), ...ids])].slice(-200))); } catch { /* sin almacenamiento */ }
  avisar();
}

export const misCuentas = () => estado.cuentas.filter(c => !c.archivado && c.creado_por === estado.usuario?.email);

/** Trae los avisos del servidor. Solo repinta si llegó algo nuevo. */
export async function traerAvisos() {
  if (!estado.usuario || !navigator.onLine) return;
  try {
    const { avisos = [] } = await api('/api/avisos?limite=300');
    const iguales = avisos.length === estado.avisos.length && avisos.every((a, i) => a.id === estado.avisos[i].id);
    if (!iguales) { estado.avisos = avisos; avisar(); }
  } catch (e) {
    console.warn('Avisos:', e);
  }
}

/** Lo que dice un aviso y qué cuenta o tarjeta movió (null si no es un pago). */
function interpretar(aviso, mias) {
  const pago = leerAviso(aviso);
  if (!pago) return null;
  const app = APPS[aviso.app] || '';
  const tarjeta = pago.credito && pago.sentido === 'salio'
    ? estado.tarjetas.find(t => !t.archivado && t.banco === app) || estado.tarjetas.find(t => !t.archivado) || null : null;
  return { aviso, pago, app, tarjeta, cuenta: tarjeta ? null : cuentaDeApp(app, mias), fecha: fechaDeAviso(aviso.recibido_en) };
}
const desdeCuando = mias => mias.reduce((m, c) => c.abierta_en < m ? c.abierta_en : m, mias[0].abierta_en);

/** Pagos avisados que todavía no se ven en la cuenta ("Todavía no la veo"). */
export function enEspera() {
  const espera = new Set(estado.avisos_vistos.filter(v => v.resultado === 'espera').map(v => v.id)), mias = misCuentas();
  return estado.avisos.filter(a => espera.has(a.id)).map(a => interpretar(a, mias)).filter(Boolean).map(x => ({ ...x, tipo: 'pago', espera: true }));
}

export function porRevisar() {
  const mias = misCuentas();
  if (!mias.length || !estado.avisos.length) return [];
  const desde = desdeCuando(mias);
  const vistos = new Set(estado.avisos_vistos.map(v => v.id)), aparte = separados();
  const deConstancias = new Set(estado.constancias.flatMap(l => entender(l).juntos.map(a => a.id)));   // ya están en su constancia
  const lista = [], sueltos = [];
  for (const aviso of estado.avisos) {
    if (aviso.recibido_en < desde || vistos.has(aviso.id) || deConstancias.has(aviso.id)) continue;
    const x = interpretar(aviso, mias);
    if (x) (aparte.has(aviso.id) ? sueltos : lista).push(x);
  }
  const todos = [...emparejar(lista), ...sueltos.map(x => ({ tipo: 'pago', ...x }))];
  const cuando = x => (x.tipo === 'traspaso' ? x.de : x).aviso.recibido_en;
  todos.sort((a, b) => cuando(b).localeCompare(cuando(a)));
  for (const x of todos) if (x.tipo === 'pago' && !aparte.has(x.aviso.id)) x.repetido = yaAnotados(x)[0] || null;
  return todos;
}

/** Movimientos que podrían ser este mismo pago: igual monto y tipo, cerca de la fecha. */
export function yaAnotados(x, dias = 0, conUsados = false) {
  const tipo = x.pago.sentido === 'salio' ? 'Gasto' : 'Ingreso';
  // conUsados: también los que ya se unieron a un aviso (una constancia del mismo pago)
  const usados = new Set(conUsados ? [] : estado.avisos_vistos.map(v => v.ref_id).filter(Boolean));
  return estado.transacciones.filter(t => t.tipo === tipo && !usados.has(t.id) && t.creado_por === estado.usuario?.email
    && (x.pago.usd ? t.usd_cent === x.pago.cent : t.monto_cent === x.pago.cent)
    && Math.abs(diasEntre(t.fecha, x.fecha)) <= dias
    && (!t.cuenta_id || !x.cuenta || t.cuenta_id === x.cuenta.id))
    .sort((a, b) => Math.abs(diasEntre(a.fecha, x.fecha)) - Math.abs(diasEntre(b.fecha, x.fecha)));
}

/** La categoría usada la última vez con ese nombre ('' si no hay). */
export function categoriaHabitual(quien, tipo) {
  const q = normalizar(quien).replace(/\s+/g, ' ');
  if (!q) return '';
  let mejor = null;
  for (const t of estado.transacciones) {
    if (t.tipo !== tipo || normalizar(t.descripcion).replace(/\s+/g, ' ') !== q) continue;
    if (!mejor || t.fecha > mejor.fecha || (t.fecha === mejor.fecha && t.actualizado_en > mejor.actualizado_en)) mejor = t;
  }
  return mejor?.categoria || '';
}

/** Guarda lo decidido junto con su movimiento. extra: filas para guardarJuntos. */
export const decidir = (avisos, resultado, ref_id = '', extra = []) => guardarJuntos([
  ...extra, ...avisos.map(a => ({ tabla: 'avisos_vistos', datos: { id: a.id, resultado, ref_id } })),
]);
/** Vuelve a dejar los avisos por revisar y borra lo que se creó con ellos. */
export const deshacer = (avisos, creados = []) => guardarJuntos([
  ...creados.filter(c => estado[c.tabla].some(x => x.id === c.id)).map(c => ({ tabla: c.tabla, datos: { id: c.id }, borrar: true })),
  ...avisos.filter(a => estado.avisos_vistos.some(v => v.id === a.id)).map(a => ({ tabla: 'avisos_vistos', datos: { id: a.id }, borrar: true })),
]);

/* ---------- Constancias compartidas ---------- */
const CERCA = 3 * 60_000;   // entre la hora de la constancia (sin segundos) y la del aviso

/**
 * Qué es una constancia para esta persona (l: lo que devuelve constancia.js).
 * { propio, cuenta, entra, quienPago, juntos, guardado, repetido, movRepetido }
 * propio: el dinero va a su nombre · cuenta / entra: cuentas propias de donde salió y a donde llegó
 * quienPago: nombre de quien pagó, si otro aviso lo aclara ('' = no se sabe; null = fue entre sus cuentas)
 * juntos: avisos de este mismo pago, que quedan decididos con él
 * guardado: { tabla, fila } que ya tiene ese número de operación
 */
export function entender(l) {
  const mias = misCuentas(), vistos = new Set(estado.avisos_vistos.map(v => v.id));
  const cuentaEn = app => app === 'plin' ? mias.find(c => CON_PLIN.includes(c.banco) || (c.tarjeta && CON_PLIN.includes(c.tarjeta_banco))) || null : app ? cuentaDeApp(app, mias) : null;
  const propio = l.tipo === 'pago' && l.sentido === 'salio' && esMiNombre(l.quien, estado.usuario?.nombre);
  const minuto = l.hora ? new Date(`${l.fecha}T${l.hora}:00`).getTime() : NaN;
  const cerca = (cuenta, sentido) => {
    if (!cuenta || Number.isNaN(minuto)) return null;
    let mejor = null;
    for (const a of estado.avisos) {
      const t = Date.parse(a.recibido_en), lejos = Math.max(0, minuto - t, t - minuto - 60_000);
      if (lejos > CERCA || vistos.has(a.id) || (mejor && mejor.lejos <= lejos)) continue;
      const x = interpretar(a, mias);
      if (x && x.cuenta?.id === cuenta.id && x.pago.sentido === sentido && x.pago.cent === l.cent && x.pago.usd === l.usd) mejor = { ...x, lejos };
    }
    return mejor;
  };
  const cuenta = l.sentido === 'entro' ? null : cuentaEn(l.app);
  const entra = l.sentido === 'entro' ? cuentaEn(l.app) : propio ? cuentaEn(l.destino) : null;
  const salio = cerca(cuenta, 'salio'), entro = cerca(entra, 'entro');
  const ajeno = propio && !!entro?.pago.quien && !esMiNombre(entro.pago.quien, estado.usuario?.nombre);
  const quienPago = !propio ? '' : ajeno ? entro.pago.quien : salio || entro?.pago.quien ? null : '';
  const juntos = (ajeno ? [entro] : [salio, entro]).filter(Boolean).map(x => x.aviso);

  const conOperacion = (tabla, es) => l.operacion ? estado[tabla].find(f => es(f) && operacionDe(f.notas) === l.operacion) : null;
  const tx = conOperacion('transacciones', t => (l.usd ? t.usd_cent === l.cent : t.monto_cent === l.cent));
  const mov = tx ? null : conOperacion('cuenta_movs', m => m.monto_cent === l.cent);
  // Lo mismo ya anotado sin número de operación: se pregunta
  const pago = { sentido: l.sentido, cent: l.cent, usd: l.usd };
  const repetido = propio || l.tipo !== 'pago' ? null : yaAnotados({ pago, cuenta: cuenta || entra, fecha: l.fecha }, 0, !juntos.length).find(t => !operacionDe(t.notas)) || null;
  const movRepetido = propio && !juntos.length && cuenta && entra
    ? estado.cuenta_movs.find(m => m.tipo === 'traspaso' && m.monto_cent === l.cent && m.fecha === l.fecha && m.de_id === cuenta.id && m.a_id === entra.id && !operacionDe(m.notas)) || null : null;
  return { propio, cuenta, entra, quienPago, juntos, repetido, movRepetido,
    guardado: tx ? { tabla: 'transacciones', fila: tx } : mov ? { tabla: 'cuenta_movs', fila: mov } : null };
}
