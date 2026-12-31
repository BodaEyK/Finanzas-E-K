/* ============================================================
   ¿Lo anotado cuadra con la plata de las cuentas? (sin pantalla)

   en cuentas = lo anotado (ingresos − gastos)
              + ajuste inicial      lo que no cuadraba al poner los saldos
              + tarjeta por pagar   ya es gasto, pero aún no sale de la cuenta
              + plata del negocio   entró a una cuenta y no es un ingreso
              + pendientes          lo que falta explicar

   Es de la casa entera: suma las cuentas de todos.
   ============================================================ */

import { movimientosCuenta } from './cuentas.js';
import { hoyISO } from './formato.js';

const signo = t => t.tipo === 'Ingreso' ? t.monto_cent : -t.monto_cent;

/**
 * null si nadie tiene cuentas. Si no:
 * { enCuentas, anotado, tarjeta, negocio, inicial, hecho, desde, saldoInicial, pendientes, falta }
 * hecho     : ya se aceptó el ajuste inicial
 * pendientes: [{ clase, cent, fila }] cuánto mueve cada cosa la diferencia. clase:
 *             'tx' (gasto o ingreso sin cuenta) · 'pago' (de la tarjeta, sin cuenta) ·
 *             'saldo' (se corrigió un saldo) · 'nueva' (cuenta abierta después) · 'cerrada' (ya no se usa y tenía plata)
 * falta     : lo que no se explica (0 = cuadra); si no se hizo el ajuste, lo incluye
 */
export function cuadrar(datos, hoy = hoyISO()) {
  const { cuentas = [], transacciones = [], tarjeta_pagos = [] } = datos;
  const activas = cuentas.filter(c => !c.archivado);
  if (!activas.length) return null;
  const pendientes = [], contadas = new Set();
  let enCuentas = 0, negocio = 0;
  for (const c of cuentas) {
    let saldo = c.saldo_cent;
    for (const m of movimientosCuenta(c, datos)) {
      saldo += m.cent;
      if (m.clase === 'tx') contadas.add(m.fila.id);
      else if (m.clase === 'caja' || m.clase === 'negocio') negocio += m.cent;
      // Con nota = ya se aceptó esa diferencia
      else if (m.clase === 'ajuste' && !m.fila.notas) pendientes.push({ clase: 'saldo', cent: m.cent, fila: m.fila });
    }
    if (!c.archivado) enCuentas += saldo;
    // Archivada antes del ajuste (o ya aceptada): es parte del punto de partida
    else if (saldo && c.inicial_ok) pendientes.push({ clase: 'cerrada', cent: -saldo, fila: c });
  }

  // Desde que se abrió la primera cuenta, cada movimiento debería decir de dónde salió
  const primera = cuentas.reduce((a, c) => c.abierta_en < a.abierta_en ? c : a), desde = primera.desde;
  const despues = f => f.fecha > desde || (f.fecha === desde && (f.creado_en || '') >= primera.abierta_en);
  const deTarjeta = new Set(tarjeta_pagos.map(p => p.ajuste_id).filter(Boolean));
  const ids = new Set(transacciones.map(t => t.id));
  // Un gasto pagado con la caja del negocio y su "A la casa" se anulan entre sí
  const conCaja = t => t.id.endsWith('-caja') ? ids.has(t.id.slice(0, -5)) : ids.has(`${t.id}-caja`);
  let anotado = 0, tarjeta = 0;
  for (const t of transacciones) {
    if (t.fecha > hoy) continue;
    anotado += signo(t);
    if (contadas.has(t.id)) continue;
    if (t.tarjeta_id || deTarjeta.has(t.id)) tarjeta -= signo(t);
    else if (!t.cuenta_id && despues(t) && !conCaja(t)) pendientes.push({ clase: 'tx', cent: -signo(t), fila: t });
  }
  for (const p of tarjeta_pagos) {
    if (p.fecha > hoy) continue;
    const cent = p.soles_cent + p.dolares_cent;
    tarjeta -= cent;
    if (!p.cuenta_id && despues(p)) pendientes.push({ clase: 'pago', cent, fila: p });
  }

  const hecho = activas.some(c => c.inicial_ok);
  if (hecho) for (const c of activas) if (!c.inicial_ok && c.saldo_cent) pendientes.push({ clase: 'nueva', cent: c.saldo_cent, fila: c });
  const suma = pendientes.reduce((s, p) => s + p.cent, 0);
  const inicial = enCuentas - anotado - tarjeta - negocio - suma;
  return { enCuentas, anotado, tarjeta, negocio, inicial, hecho, desde, pendientes,
    saldoInicial: cuentas.reduce((s, c) => s + c.saldo_cent, 0), falta: suma + (hecho ? 0 : inicial) };
}
