/* ============================================================
   Mensaje para cobrar un fiado por WhatsApp (sin pantalla).

   El detalle son las ventas fiadas que todavía no se pagan (las más
   antiguas se cubren primero, como en pendientePorVenta), con su monto
   fiado completo; lo que ya abonó sobre ellas va en "Abonaste".
   La app no envía nada: arma el texto y el enlace wa.me.
   ============================================================ */

import { pendientePorVenta, saldosClientes } from './negocio.js';
import { soles } from './formato.js';

const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

/** '2026-12-10' → "Mié 10" */
export function diaCorto(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return `${DIAS_CORTOS[new Date(a, m - 1, d).getDay()]} ${d}`;
}

/** "912345678" → "912 345 678" */
export const celularTexto = n => (n || '').replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');

/** Lo que debe un cliente y de qué: { debe, lineas: [{ fecha, texto, monto }], abonado } */
export function deudaCliente(d, clienteId) {
  const debe = Math.max(0, saldosClientes(d).get(clienteId)?.saldo || 0);
  const pendiente = pendientePorVenta(d);
  const ventas = d.ventas
    .filter(v => v.cliente_id === clienteId && v.fiado_cent > 0 && pendiente.get(v.id) > 0)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || ''));
  const lineas = ventas.map(v => ({
    fecha: v.fecha,
    texto: v.items.map(it => `${it.nombre} ×${it.cantidad}`).join(', '),
    monto: v.fiado_cent,
  }));
  const fiado = lineas.reduce((s, l) => s + l.monto, 0);
  return { debe, lineas, abonado: Math.max(0, fiado - debe) };
}

/**
 * Texto del mensaje.
 * tono: 'amable' | 'recordatorio' | 'monto' · detalle: incluir las líneas
 */
export function mensajeCobro({ cliente, negocio, deuda, tono = 'amable', detalle = true }) {
  const nombre = cliente.nombre.split(' ')[0];
  const monto = soles(deuda.debe);
  const lista = detalle && tono !== 'monto' && deuda.lineas.length
    ? '\n' + [
      ...deuda.lineas.map(l => `• ${diaCorto(l.fecha)} : ${l.texto} » ${soles(l.monto)}`),
      ...(deuda.abonado ? [`• Abonaste » ${soles(deuda.abonado)}`] : []),
    ].join('\n')
    : '';
  const yape = negocio.yape_numero
    ? `\n📲 Yape: ${celularTexto(negocio.yape_numero)}${negocio.yape_nombre ? ` a nombre de ${negocio.yape_nombre}` : ''} y adjunta tu captura aquí.`
    : '';
  if (tono === 'recordatorio') {
    return `Hola ${nombre}, te recordamos que tienes una cuenta pendiente de *${monto}* en *${negocio.nombre}*${lista ? ':' + lista : '.'}\n\nPor favor, cancélala cuando puedas. ¡Gracias!${yape}`;
  }
  if (tono === 'monto') {
    return `Hola ${nombre}, tienes pendiente *${monto}* en *${negocio.nombre}*. ¡Gracias! 😊${yape}`;
  }
  return `Hola ${nombre} 👋, te escribimos de *${negocio.nombre}*.\n\nTienes pendiente *${monto}*${lista ? ':' + lista : '.'}\n\nPuedes pagar por Yape o en efectivo. ¡Gracias! 😊${yape}`;
}

/** Enlace de WhatsApp: al chat del cliente (con +51) o, sin número, para elegir el chat. */
export function enlaceWhatsApp(telefono, texto) {
  const t = encodeURIComponent(texto);
  return /^9\d{8}$/.test(telefono || '') ? `https://wa.me/51${telefono}?text=${t}` : `https://wa.me/?text=${t}`;
}
