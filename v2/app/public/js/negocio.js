/* ============================================================
   Cálculos de un negocio (funciones puras, sin pantalla)

   Nada de esto se guarda: se calcula sumando los hechos (ventas,
   compras y ajustes). Ver migraciones/0004_negocios.sql.

   Saldo de un cliente (positivo = te debe, negativo = tiene a favor):
     consumido = total de sus ventas
     pagado    = lo pagado en sus ventas + abonos + "le debo" − "le devolví"
     saldo     = consumido − pagado
   (Una venta pagada "con su saldo" suma a consumido pero no a pagado:
    así consume lo que tenía a favor.)
   ============================================================ */

/** Las filas de un negocio, sacadas del estado de la app. */
export function datosNegocio(fuente, negocioId) {
  const de = t => (fuente[t] || []).filter(x => x.negocio_id === negocioId);
  return {
    negocio: (fuente.negocios || []).find(n => n.id === negocioId) || null,
    productos: de('neg_productos'),
    clientes: de('neg_clientes'),
    ventas: de('neg_ventas'),
    compras: de('neg_compras'),
    ajustes: de('neg_ajustes'),
  };
}

const enMes = (fecha, mes) => !mes || fecha.slice(0, 7) === mes;

/** Por producto: comprado, vendido, stock, costo promedio (céntimos, con decimales) e invertido. */
export function stockPorProducto(d) {
  const m = new Map(d.productos.map(p => [p.id, { producto: p, comprado: 0, vendido: 0, invertido: 0, stock: 0, costo: 0 }]));
  const fila = id => {
    if (!m.has(id)) m.set(id, { producto: null, comprado: 0, vendido: 0, invertido: 0, stock: 0, costo: 0 });
    return m.get(id);
  };
  for (const c of d.compras) {
    const f = fila(c.producto_id);
    f.comprado += c.unidades;
    f.invertido += c.costo_cent;
  }
  for (const v of d.ventas) for (const it of v.items) fila(it.producto_id).vendido += it.cantidad;
  for (const f of m.values()) {
    f.stock = f.comprado - f.vendido;
    // Costo promedio de todo lo comprado (si se compró a distintos precios)
    f.costo = f.comprado ? f.invertido / f.comprado : 0;
  }
  return m;
}

/** Por cliente: { consumido, pagado, saldo } en céntimos. */
export function saldosClientes(d) {
  const m = new Map(d.clientes.map(c => [c.id, { cliente: c, consumido: 0, pagado: 0, saldo: 0 }]));
  const fila = id => {
    if (!m.has(id)) m.set(id, { cliente: null, consumido: 0, pagado: 0, saldo: 0 });
    return m.get(id);
  };
  for (const v of d.ventas) {
    if (!v.cliente_id) continue;
    const f = fila(v.cliente_id);
    f.consumido += v.total_cent;
    f.pagado += v.pagado_cent;
  }
  for (const a of d.ajustes) {
    const f = fila(a.cliente_id);
    f.pagado += a.tipo === 'le_devolvi' ? -a.monto_cent : a.monto_cent;
  }
  for (const f of m.values()) f.saldo = f.consumido - f.pagado;
  return m;
}

/** Plata que entró: lo pagado en ventas + abonos + adelantos/vueltos recibidos − lo devuelto. */
function cobradoDe(ventas, ajustes) {
  let s = 0;
  for (const v of ventas) s += v.pagado_cent;
  for (const a of ajustes) s += a.tipo === 'le_devolvi' ? -a.monto_cent : a.monto_cent;
  return s;
}

/**
 * Resumen del negocio. Con `mes` ('AAAA-MM') las ventas, el cobro, la
 * ganancia y las compras son solo de ese mes; lo que te deben y lo que
 * debes a clientes es siempre a hoy.
 */
export function resumenNegocio(d, { mes } = {}) {
  const ventas = d.ventas.filter(v => enMes(v.fecha, mes));
  const ajustes = d.ajustes.filter(a => enMes(a.fecha, mes));
  const compras = d.compras.filter(c => enMes(c.fecha, mes));
  const stock = stockPorProducto(d);

  let vendido = 0, ganancia = 0, unidades = 0;
  for (const v of ventas) {
    vendido += v.total_cent;
    for (const it of v.items) {
      unidades += it.cantidad;
      ganancia += it.cantidad * (it.precio_cent - (stock.get(it.producto_id)?.costo || 0));
    }
  }

  let porCobrar = 0, aFavor = 0, deudores = 0;
  for (const f of saldosClientes(d).values()) {
    if (f.saldo > 0) { porCobrar += f.saldo; deudores++; }
    else if (f.saldo < 0) aFavor -= f.saldo;
  }

  const stockBajo = [];
  for (const f of stock.values()) {
    const p = f.producto;
    if (p && !p.archivado && f.stock <= (p.stock_minimo ?? 3)) stockBajo.push(f);
  }
  stockBajo.sort((a, b) => a.stock - b.stock);

  return {
    vendido,
    cobrado: cobradoDe(ventas, ajustes),
    porCobrar, aFavor, deudores,
    invertido: compras.reduce((s, c) => s + c.costo_cent, 0),
    ganancia: Math.round(ganancia),
    unidades,
    stockBajo,
  };
}

/** Lo vendido un día y lo que quedó fiado ese día. */
export function resumenDia(d, fecha) {
  const ventas = d.ventas.filter(v => v.fecha === fecha);
  return {
    vendido: ventas.reduce((s, v) => s + v.total_cent, 0),
    fiado: ventas.reduce((s, v) => s + v.fiado_cent, 0),
    ventas: ventas.length,
  };
}

/** Ícono sugerido para un producto de un negocio, por su nombre. */
const ICONOS_SNACK = [
  [/chif|piqueo|papa|chizito|tortee|doritos|cheetos|snack|canchita/, 'snack'],
  [/dona|donut/, 'dona'],
  [/choc|sublime|princesa|triangulo|cua cua|morocha|vizzio/, 'chocolate'],
  [/marsh|malvavisco|gomita|caramelo|chupetin/, 'caramelo'],
  [/gaseosa|agua|jugo|refresco|cifrut|frugos|coca|inca/, 'botella'],
  [/galleta|ritz|duo|rellenita|tentacion|obsesion|soda|oreo|casino|vainilla/, 'galleta'],
];
export function iconoSnack(nombre) {
  const t = String(nombre || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const [re, ico] of ICONOS_SNACK) if (re.test(t)) return ico;
  return 'galleta';
}

/**
 * Cómo se reparte el total de una venta según cómo pagó.
 *   pago:  'yape' | 'efectivo' | 'fiado' | 'saldo'
 *   con:   con cuánto pagó en efectivo (céntimos; 0 = exacto)
 *   deboVuelto: el vuelto queda pendiente (a favor del cliente)
 *   favor: saldo a favor que tiene el cliente (céntimos, positivo)
 *   resto: con qué paga lo que no cubre su saldo: 'yape' | 'efectivo' | 'fiado'
 * Devuelve los campos de la venta + el vuelto (y cuánto queda debiéndole).
 */
export function cobroDeVenta(total, { pago, con = 0, deboVuelto = false, favor = 0, resto = 'yape' } = {}) {
  const r = { pagado_cent: 0, medio: '', fiado_cent: 0, saldo_cent: 0, vuelto: 0, vueltoDebido: 0 };
  if (pago === 'fiado') r.fiado_cent = total;
  else if (pago === 'saldo') {
    r.saldo_cent = Math.min(Math.max(favor, 0), total);
    const falta = total - r.saldo_cent;
    if (falta > 0) {
      if (resto === 'fiado') r.fiado_cent = falta;
      else { r.pagado_cent = falta; r.medio = resto === 'efectivo' ? 'efectivo' : 'yape'; }
    }
  } else {
    r.pagado_cent = total;
    r.medio = pago === 'efectivo' ? 'efectivo' : 'yape';
    if (pago === 'efectivo' && con > total) {
      r.vuelto = con - total;
      if (deboVuelto) r.vueltoDebido = r.vuelto;
    }
  }
  if (r.pagado_cent === 0) r.medio = '';
  return r;
}

/** Clientes ordenados por quién compró más recientemente (los nuevos sin compras, al final por nombre). */
export function clientesRecientes(d) {
  const ultima = new Map();
  for (const v of d.ventas) if (v.cliente_id) {
    const k = v.fecha + (v.actualizado_en || '');
    if (!ultima.has(v.cliente_id) || ultima.get(v.cliente_id) < k) ultima.set(v.cliente_id, k);
  }
  return d.clientes.filter(c => !c.archivado).sort((a, b) =>
    (ultima.get(b.id) || '').localeCompare(ultima.get(a.id) || '') || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Productos ordenados por los más vendidos. */
export function productosPorVenta(d) {
  const st = stockPorProducto(d);
  return d.productos.filter(p => !p.archivado)
    .sort((a, b) => (st.get(b.id)?.vendido || 0) - (st.get(a.id)?.vendido || 0) || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Lo que vale el stock: a precio de costo y lo que ganarías si vendes todo (céntimos). */
export function valorStock(d) {
  const st = stockPorProducto(d);
  let costo = 0, ganancia = 0;
  for (const f of st.values()) {
    const p = f.producto;
    if (!p || p.archivado || f.stock <= 0) continue;
    costo += f.stock * f.costo;
    ganancia += f.stock * (p.precio_cent - f.costo);
  }
  return { costo: Math.round(costo), ganancia: Math.round(ganancia) };
}

/** Lo que pasó con un cliente, de lo más nuevo a lo más viejo: ventas y ajustes. */
export function historialCliente(d, clienteId) {
  const h = [
    ...d.ventas.filter(v => v.cliente_id === clienteId).map(v => ({ tipo: 'venta', fecha: v.fecha, fila: v })),
    ...d.ajustes.filter(a => a.cliente_id === clienteId).map(a => ({ tipo: a.tipo, fecha: a.fecha, fila: a })),
  ];
  return h.sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.fila.actualizado_en || '').localeCompare(a.fila.actualizado_en || ''));
}

/** Efecto de un ajuste en lo que debe el cliente (positivo = debe más). */
export const efectoAjuste = (tipo, monto) => tipo === 'le_devolvi' ? monto : -monto;

/** Cuánto falta pagar de cada venta fiada (Map ventaId → céntimos; 0 = ya pagada).
    Lo pagado cubre primero lo fiado más antiguo: lo que el cliente debe hoy
    corresponde a sus fiados más recientes. */
export function pendientePorVenta(d) {
  const saldos = saldosClientes(d);
  const porCliente = new Map();
  for (const v of d.ventas) {
    if (!v.fiado_cent || !v.cliente_id) continue;
    if (!porCliente.has(v.cliente_id)) porCliente.set(v.cliente_id, []);
    porCliente.get(v.cliente_id).push(v);
  }
  const res = new Map();
  for (const [cliente, ventas] of porCliente) {
    let queda = Math.max(0, saldos.get(cliente)?.saldo || 0);
    // Mismo orden que la lista de ventas (más nueva primero), así lo pagado cuadra con lo que se ve
    ventas.sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.actualizado_en || '').localeCompare(a.actualizado_en || ''));
    for (const v of ventas) {
      const falta = Math.min(v.fiado_cent, queda);
      res.set(v.id, falta);
      queda -= falta;
    }
  }
  return res;
}
