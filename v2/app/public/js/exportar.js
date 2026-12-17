/* Exportar a Excel: el mes que se está viendo o todo el historial */

import { estado, nombreDe } from './estado.js';
import { delMes, resumenMes, filasPresupuesto, compras } from './calculos.js';
import { nombreMes } from './formato.js';
import { crearXlsx, descargar } from './excel.js';
import { dueno } from './personas.js';
import { cajaDe, nombreCortoNegocio } from './negocio.js';
import { viajeDe, nombreRuta, MEDIOS } from './rutas.js';

const COL_MOV = [
  { titulo: 'Fecha', ancho: 12, tipo: 'fecha' },
  { titulo: 'Tipo', ancho: 10 },
  { titulo: 'Categoría', ancho: 22 },
  { titulo: 'Descripción', ancho: 34 },
  { titulo: 'Monto', ancho: 14, tipo: 'soles' },
  { titulo: 'Evento', ancho: 20 },
  { titulo: 'Notas', ancho: 34 },
  { titulo: 'Registró', ancho: 12 },
  { titulo: 'Pagado con', ancho: 14 },
  { titulo: 'Dólares', ancho: 10, tipo: 'numero' },
  { titulo: 'Ruta', ancho: 30 },
  { titulo: 'Viajó en', ancho: 12 },
  { titulo: 'De quién', ancho: 12 },
];
const conCaja = t => { const c = cajaDe(t, estado.transacciones); return c ? `Plata de ${nombreCortoNegocio(estado.negocios.find(n => n.id === c.negocio_id))}` : ''; };
const filaMov = t => [t.fecha, t.tipo, t.categoria, t.descripcion, t.monto_cent, t.evento, t.notas, nombreDe(t.creado_por),
  t.tarjeta_id ? 'Crédito' : conCaja(t) || estado.cuentas.find(c => c.id === t.cuenta_id)?.nombre || (t.tipo === 'Gasto' ? 'Efectivo o cuenta' : ''), t.usd_cent ? t.usd_cent / 100 : null, ...columnasViaje(t), dueno(t)];
function columnasViaje(t) {
  const v = viajeDe(t);
  return v ? [nombreRuta(v.puntos, estado.lugares), MEDIOS[v.medio].nombre] : ['', ''];
}
const ordenar = txs => [...txs].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || ''));

const COL_PROD = [
  { titulo: 'Fecha', ancho: 12, tipo: 'fecha' },
  { titulo: 'Tienda', ancho: 22 },
  { titulo: 'Producto', ancho: 32 },
  { titulo: 'Cantidad', ancho: 10, tipo: 'numero' },
  { titulo: 'Unidad', ancho: 8 },
  { titulo: 'Precio unitario', ancho: 15, tipo: 'soles' },
  { titulo: 'Total', ancho: 13, tipo: 'soles' },
  { titulo: 'Categoría', ancho: 20 },
  { titulo: 'Texto en la boleta', ancho: 28 },
];
const filaProd = c => [c.fecha, c.tienda || 'Sin boleta', c.nombre, c.cantidad, c.unidad, c.unitario, c.total_cent, c.categoria, c.texto];

export function exportarMes(mes = estado.mes) {
  const hojas = [{ nombre: 'Movimientos', columnas: COL_MOV, filas: ordenar(delMes(estado.transacciones, mes)).map(filaMov) }];

  const p = filasPresupuesto(estado.transacciones, estado.presupuestos, mes);
  if (p.hayPresupuesto) {
    hojas.push({
      nombre: 'Presupuesto',
      columnas: [
        { titulo: 'Categoría', ancho: 22 }, { titulo: 'Presupuesto', ancho: 14, tipo: 'soles' },
        { titulo: 'Gastado', ancho: 14, tipo: 'soles' }, { titulo: 'Diferencia', ancho: 14, tipo: 'soles' },
      ],
      filas: p.filas.map(f => [f.categoria, f.presupuesto, f.gastado, f.presupuesto - f.gastado]),
    });
  }
  const cs = compras(estado.boletas, estado.transacciones, estado.productos).filter(c => c.mes === mes);
  if (cs.length) hojas.push({ nombre: 'Productos', columnas: COL_PROD, filas: cs.map(filaProd) });

  descargar(crearXlsx(hojas), `Finanzas E&K - ${nombreMes(mes)}.xlsx`);
}

export function exportarHistorial() {
  const txs = ordenar(estado.transacciones);
  const meses = [...new Set(txs.map(t => t.fecha.slice(0, 7)))].sort();
  const resumen = meses.map(m => {
    const r = resumenMes(estado.transacciones, m);
    return [nombreMes(m), r.ingresos, r.gastos, r.ahorro, r.balance, r.saldo];
  });
  const hojas = [
    { nombre: 'Movimientos', columnas: COL_MOV, filas: txs.map(filaMov) },
    {
      nombre: 'Resumen por mes',
      columnas: [
        { titulo: 'Mes', ancho: 16 }, { titulo: 'Ingresos', ancho: 14, tipo: 'soles' },
        { titulo: 'Gastos', ancho: 14, tipo: 'soles' }, { titulo: 'Ahorro/Inversión', ancho: 16, tipo: 'soles' },
        { titulo: 'Balance', ancho: 14, tipo: 'soles' }, { titulo: 'Saldo acumulado', ancho: 16, tipo: 'soles' },
      ],
      filas: resumen,
    },
  ];
  const cs = compras(estado.boletas, estado.transacciones, estado.productos);
  if (cs.length) hojas.push({ nombre: 'Productos', columnas: COL_PROD, filas: cs.map(filaProd) });

  const hoy = new Date().toISOString().slice(0, 10);
  descargar(crearXlsx(hojas), `Finanzas E&K - historial ${hoy}.xlsx`);
}
