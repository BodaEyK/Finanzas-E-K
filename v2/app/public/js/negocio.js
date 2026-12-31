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
    inventario: de('neg_inventario'),
    prestamos: de('neg_prestamos'),
    caja: de('neg_caja'),
    // Movimientos de la casa con este negocio (A la casa, aportes, gastos de compras)
    casa: de('transacciones'),
  };
}

/* ---------- Un gasto de la casa pagado con la caja del negocio ----------
   El gasto y su "A la casa" van juntos: el segundo lleva el id del primero. */
export const idCaja = gastoId => `${gastoId}-caja`;
/** El "A la casa" de un gasto (null si no se pagó con la plata de un negocio). */
export const cajaDe = (t, transacciones) => t.tipo === 'Gasto' && transacciones.find(x => x.id === idCaja(t.id)) || null;
/** El gasto al que acompaña un "A la casa" (null si se pasó la plata sin más). */
export const gastoDeCaja = (t, transacciones) => t.tipo === 'Ingreso' && t.id.endsWith('-caja') && transacciones.find(x => x.id === t.id.slice(0, -5)) || null;
/** "la Tiendita" si el nombre empieza así; si no, el nombre completo. */
export function nombreCortoNegocio(n, conArticulo = true) {
  const tienda = /^(tiendita|tienda|bodeguita|bodega)\b/i.exec(n?.nombre || '')?.[0];
  return tienda ? `${conArticulo ? 'la ' : ''}${tienda}` : n?.nombre || 'negocio';
}

/** La cuenta a la que entra hoy el Yape del negocio ('' = no se eligió). */
export const yapeActual = n => n?.yape_cuentas?.at(-1)?.cuenta_id || '';
/** Lo que movió el Yape del negocio en esta cuenta: [{ fila, texto, monto, negocio }]
    Solo lo anotado después de elegirla: lo anterior ya estaba en el saldo que se escribió. */
export function yapeEnCuenta(c, datos) {
  const xs = [];
  for (const n of datos.negocios || []) {
    if (!n.yape_cuentas?.some(y => y.cuenta_id === c.id)) continue;
    const d = datosNegocio(datos, n.id), nombres = Object.fromEntries(d.clientes.map(x => [x.id, x.nombre]));
    for (const p of d.productos) nombres[p.id] = p.nombre;
    // Un pago que ya entró a otra cuenta (se confirmó desde su aviso) no se cuenta aquí
    const aparte = new Set((datos.cuenta_movs || []).filter(m => m.id.endsWith('-cta')).map(m => m.id.slice(0, -4)));
    for (const m of movimientosCaja(d, nombres)) {
      const anotado = m.ref.creado_en || m.ref.actualizado_en || '';
      if (m.medio !== 'yape' || aparte.has(m.ref.id) || anotado < c.abierta_en) continue;
      if (n.yape_cuentas.findLast(y => y.desde <= anotado)?.cuenta_id !== c.id) continue;
      xs.push({ fila: m.ref, texto: textoCaja(m, nombres), monto: m.monto, negocio: n });
    }
  }
  return xs;
}
function textoCaja(m, nombres) {
  if (m.tipo === 'venta') return `Venta: ${m.ref.items.map(it => `${it.cantidad} ${it.nombre}`).join(', ')}`;
  if (m.tipo === 'a_casa') return `A la casa${m.ref.notas ? `: ${m.ref.notas}` : ''}`;
  return m.texto;
}

/** "Pagó con S/ 5.00 · vuelto S/ 3.50" ('' si pagó exacto o no se anotó) */
export const textoVuelto = (f, soles) => f.con_cent ? `Pagó con ${soles(f.con_cent)}${f.vuelto_cent ? ` · vuelto ${soles(f.vuelto_cent)}` : ''}` : '';

const enMes = (fecha, mes) => !mes || fecha.slice(0, 7) === mes;

/** Por producto: comprado, vendido, ajustado (pérdidas y conteos), stock,
    costo promedio (céntimos, con decimales) e invertido. */
export function stockPorProducto(d) {
  const nueva = producto => ({ producto, comprado: 0, vendido: 0, ajustado: 0, invertido: 0, stock: 0, costo: 0 });
  const m = new Map(d.productos.map(p => [p.id, nueva(p)]));
  const fila = id => {
    if (!m.has(id)) m.set(id, nueva(null));
    return m.get(id);
  };
  for (const i of d.inventario || []) fila(i.producto_id).ajustado += i.cantidad;
  for (const c of d.compras) {
    const f = fila(c.producto_id);
    f.comprado += c.unidades;
    f.invertido += c.costo_cent;
  }
  for (const v of d.ventas) for (const it of v.items) fila(it.producto_id).vendido += it.cantidad;
  for (const f of m.values()) {
    f.stock = f.comprado - f.vendido + f.ajustado;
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

/**
 * Cómo quedó cada cliente al terminar el día `hasta`, y qué pasó después:
 * Map clienteId → { saldo, queda, cerradoEl, como }
 *   queda    : cuánto de ese saldo sigue sin cerrar hoy (mismo signo; un pago cubre primero lo más antiguo)
 *   cerradoEl: día en que se terminó de cerrar ('' si falta) · como: con qué ('venta' o tipo de ajuste)
 */
export function saldosAl(d, hasta) {
  const res = new Map();
  for (const c of d.clientes) {
    const lineas = cuentaCliente(d, c.id);
    const saldo = lineas.reduce((s, l) => l.fila.fecha <= hasta ? s + l.efecto : s, 0);
    let queda = saldo, cerradoEl = '', como = '';
    for (const l of lineas) {
      if (!queda) break;
      if (l.fila.fecha <= hasta || !l.efecto || (l.efecto > 0) === (saldo > 0)) continue;
      queda = saldo > 0 ? Math.max(0, queda + l.efecto) : Math.min(0, queda + l.efecto);
      if (!queda) { cerradoEl = l.fila.fecha; como = l.tipo; }
    }
    res.set(c.id, { saldo, queda, cerradoEl, como });
  }
  return res;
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

  // Lo perdido (vencido, roto, consumido) se descuenta de la ganancia al costo
  const perdidas = (d.inventario || []).filter(i => enMes(i.fecha, mes) && i.cantidad < 0);
  const perdido = perdidas.reduce((s, i) => s + i.costo_cent, 0);
  ganancia -= perdido;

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
    perdido,
    unidadesPerdidas: perdidas.reduce((s, i) => s - i.cantidad, 0),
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
  // Al fiar, lo que tenía a favor se descuenta primero
  if (pago === 'fiado') { r.saldo_cent = Math.min(Math.max(favor, 0), total); r.fiado_cent = total - r.saldo_cent; }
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

/** Efecto de un ajuste en lo que debe el cliente (positivo = debe más). */
export const efectoAjuste = (tipo, monto) => tipo === 'le_devolvi' ? monto : -monto;

/**
 * La cuenta de un cliente, de lo más viejo a lo más nuevo. Cada línea:
 *   { tipo: 'venta' | tipo de ajuste, fila, efecto, conSaldo, saldo,
 *     sobro, resta, usos: [{ linea, monto }], pagadaEl, cubrio: [{ linea, monto, completa }] }
 *   efecto:   cuánto movió lo que debe (0 = pagó en el momento)
 *   conSaldo: parte de la venta que cubrió lo que tenía a favor
 *   saldo:    cómo quedó después (positivo = debe)
 *   sobro:    en un pago, lo que quedó a favor después de cubrir su deuda
 *   resta:    cuánto de eso sigue a favor hoy · usos: en qué se fue el resto
 *   pagadaEl: en lo fiado, el día en que se terminó de pagar ('' si falta)
 *   cubrio:   en un pago, qué fiados cubrió (primero el más antiguo)
 */
export function cuentaCliente(d, clienteId) {
  const orden = (a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || '');
  const filas = [
    ...d.ventas.filter(v => v.cliente_id === clienteId).map(v => ({ tipo: 'venta', fila: v, efecto: v.total_cent - v.pagado_cent })),
    ...d.ajustes.filter(a => a.cliente_id === clienteId).map(a => ({ tipo: a.tipo, fila: a, efecto: efectoAjuste(a.tipo, a.monto_cent) })),
  ].sort((a, b) => orden(a.fila, b.fila));
  const aFavor = [];   // pagos con algo a favor, el más antiguo primero
  const deudas = [];   // lo fiado que falta pagar, lo más antiguo primero
  let saldo = 0;
  return filas.map(f => {
    const linea = { ...f, conSaldo: 0, sobro: 0, resta: 0, usos: [], pagadaEl: '', cubrio: [] };
    if (f.efecto > 0) {
      let falta = f.efecto;
      while (falta > 0 && aFavor.length) {
        const pago = aFavor[0], monto = Math.min(pago.resta, falta);
        pago.resta -= monto;
        pago.usos.push({ linea, monto });
        linea.conSaldo += monto;
        falta -= monto;
        if (!pago.resta) aFavor.shift();
      }
      if (falta) deudas.push({ linea, falta });
    } else if (f.efecto < 0) {
      linea.sobro = linea.resta = Math.max(0, -f.efecto - Math.max(0, saldo));
      if (linea.resta) aFavor.push(linea);
      let queda = -f.efecto;
      while (queda > 0 && deudas.length) {
        const deuda = deudas[0], monto = Math.min(deuda.falta, queda);
        deuda.falta -= monto;
        queda -= monto;
        linea.cubrio.push({ linea: deuda.linea, monto, completa: !deuda.falta });
        if (!deuda.falta) { deuda.linea.pagadaEl = f.fila.fecha; deudas.shift(); }
      }
    }
    saldo += f.efecto;
    linea.saldo = saldo;
    return linea;
  });
}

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

/** Qué día terminó de pagarse cada venta fiada (Map ventaId → fecha). */
export function pagoPorVenta(d) {
  const res = new Map();
  for (const cliente of new Set(d.ventas.filter(v => v.fiado_cent && v.cliente_id).map(v => v.cliente_id))) {
    for (const l of cuentaCliente(d, cliente)) if (l.tipo === 'venta' && l.pagadaEl) res.set(l.fila.id, l.pagadaEl);
  }
  return res;
}

/** Lo que el cliente ya dio de una venta fiada: { dado, falta, abonos }
    abonos: los que cubren justo eso ([] si no se puede saber cuáles son). */
export function pagadoDeFiada(d, venta) {
  const falta = pendientePorVenta(d).get(venta.id) ?? 0, dado = venta.fiado_cent - falta;
  if (dado <= 0) return { dado: 0, falta, abonos: [] };
  const despues = d.ajustes.filter(a => a.tipo === 'abono' && a.cliente_id === venta.cliente_id && a.fecha >= venta.fecha);
  const justo = despues.find(a => a.monto_cent === dado);
  const suma = despues.reduce((s, a) => s + a.monto_cent, 0);
  return { dado, falta, abonos: justo ? [justo] : suma === dado ? despues : [] };
}

/* ============================================================
   Caja del negocio: cuánta plata debería haber en efectivo y en Yape.

   Entra: lo pagado en ventas, abonos y adelantos de clientes, plata
   que pone la casa y préstamos que llegan en plata.
   Sale: compras pagadas con la caja, vueltos devueltos, lo que se pasa
   a la casa y lo que se devuelve de un préstamo.
   Cada cierre (conteo) guarda lo contado y lo que la app esperaba: esa
   diferencia queda fija y corrige la caja desde ahí. Antes del primer
   conteo la caja no se conoce (empieza = false).
   ============================================================ */
const medioCaja = m => (m === 'yape' ? 'yape' : 'efectivo');

/** Movimientos de la caja: { fecha, orden, medio, monto (± céntimos), tipo, texto, ref }. */
export function movimientosCaja(d, nombres = {}) {
  const mov = [];
  const poner = (fecha, orden, medio, monto, tipo, texto, ref) => {
    if (monto) mov.push({ fecha, orden: orden || '', medio: medioCaja(medio), monto, tipo, texto, ref });
  };
  // El vuelto que salió por otro lado (pagó en efectivo y se le yapeó el vuelto) son dos movimientos
  const conVuelto = (f, tipo, texto, cli) => {
    const aparte = f.vuelto_cent && f.vuelto_medio && medioCaja(f.vuelto_medio) !== medioCaja(f.medio) ? f.vuelto_cent : 0;
    poner(f.fecha, f.actualizado_en, f.medio, (tipo === 'venta' ? f.pagado_cent : f.monto_cent) + aparte, tipo, texto, f);
    poner(f.fecha, f.actualizado_en, f.vuelto_medio, -aparte, 'vuelto', `Vuelto a ${cli}`, f);
  };
  for (const v of d.ventas) if (v.pagado_cent) conVuelto(v, 'venta', 'Venta', nombres[v.cliente_id] || 'cliente');
  for (const a of d.ajustes) {
    const cli = nombres[a.cliente_id] || 'cliente';
    if (a.tipo === 'le_devolvi') poner(a.fecha, a.actualizado_en, a.medio, -a.monto_cent, 'ajuste', `Le devolviste a ${cli}`, a);
    else conVuelto(a, 'ajuste', a.tipo === 'abono' ? `Cobro a ${cli}` : `Adelanto de ${cli}`, cli);
  }
  for (const c of d.compras) if (c.pago === 'efectivo' || c.pago === 'yape')
    poner(c.fecha, c.actualizado_en, c.pago, -c.costo_cent, 'compra', `Compra: ${nombres[c.producto_id] || 'producto'}`, c);
  for (const t of d.casa || []) {
    if (t.tipo === 'Ingreso') poner(t.fecha, t.actualizado_en, t.medio, -t.monto_cent, 'a_casa', 'A la casa', t);
    else if (t.medio) poner(t.fecha, t.actualizado_en, t.medio, t.monto_cent, 'aporte', 'Aporte de la casa', t);
  }
  for (const p of d.prestamos) if (p.medio)
    poner(p.fecha, p.actualizado_en, p.medio, p.monto_cent, 'prestamo', `Préstamo de ${p.prestamista}`, p);
  for (const c of d.caja) {
    if (c.tipo === 'traspaso') {
      const otro = c.medio === 'yape' ? 'efectivo' : 'yape';
      poner(c.fecha, c.actualizado_en, otro, -c.monto_cent, 'traspaso', c.medio === 'yape' ? 'Efectivo » Yape' : 'Yape » Efectivo', c);
      poner(c.fecha, c.actualizado_en, c.medio, c.monto_cent, 'traspaso', c.medio === 'yape' ? 'Efectivo » Yape' : 'Yape » Efectivo', c);
    } else if (c.tipo === 'pago_prestamo') {
      const p = d.prestamos.find(x => x.id === c.prestamo_id);
      poner(c.fecha, c.actualizado_en, c.medio, -c.monto_cent, 'pago_prestamo', `Pago a ${p?.prestamista || 'préstamo'}`, c);
    }
  }
  return mov;
}

/** Diferencia de un cierre: lo contado − lo que la app esperaba (céntimos, por medio). */
export const diferenciaConteo = c => ({
  efectivo: c.efectivo_cent - c.esperado_efectivo_cent,
  yape: c.yape_cent - c.esperado_yape_cent,
});

/** Estado de la caja: { empieza, efectivo, yape, total, ultimo (cierre) }. */
export function cajaNegocio(d, nombres = {}) {
  let efectivo = 0, yape = 0;
  for (const m of movimientosCaja(d, nombres)) { if (m.medio === 'yape') yape += m.monto; else efectivo += m.monto; }
  const conteos = d.caja.filter(c => c.tipo === 'conteo')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.actualizado_en || '').localeCompare(b.actualizado_en || ''));
  for (const c of conteos) { const dif = diferenciaConteo(c); efectivo += dif.efectivo; yape += dif.yape; }
  return { empieza: conteos.length > 0, efectivo, yape, total: efectivo + yape, ultimo: conteos.at(-1) || null };
}

/** Préstamos con lo devuelto y lo que falta: [{ prestamo, devuelto, debe, compras }]. */
export function prestamosNegocio(d) {
  return d.prestamos.map(p => {
    const devuelto = d.caja.filter(c => c.tipo === 'pago_prestamo' && c.prestamo_id === p.id).reduce((s, c) => s + c.monto_cent, 0);
    const compras = d.compras.filter(c => c.prestamo_id === p.id).reduce((s, c) => s + c.costo_cent, 0);
    return { prestamo: p, devuelto, debe: Math.max(0, p.monto_cent - devuelto), compras };
  }).sort((a, b) => (b.debe > 0) - (a.debe > 0) || b.prestamo.fecha.localeCompare(a.prestamo.fecha));
}

/** Lo que puso la casa: compras pagadas con plata de la casa + aportes en plata. */
export function aportesCasa(d) {
  const compras = d.compras.filter(c => c.pago === 'casa').reduce((s, c) => s + c.costo_cent, 0);
  const plata = (d.casa || []).filter(t => t.tipo === 'Gasto' && t.medio).reduce((s, t) => s + t.monto_cent, 0);
  return { compras, plata, total: compras + plata };
}

/** Cuánto de cada gasto de la casa ya está anotado como compra (Map transaccionId → céntimos). */
export function cubiertoPorCompras(compras, excepto = '') {
  const m = new Map();
  for (const c of compras) if (c.transaccion_id && c.id !== excepto) m.set(c.transaccion_id, (m.get(c.transaccion_id) || 0) + c.costo_cent);
  return m;
}

/** Gastos de la casa en categoría Negocio que todavía no se anotaron como compra.
    transacciones: todas las de la casa (un gasto sin negocio también cuenta). */
export function gastosSinCompra(d, transacciones, negocioId) {
  const cubierto = cubiertoPorCompras(d.compras);
  return transacciones
    .filter(t => t.tipo === 'Gasto' && t.categoria === 'Negocio' && !t.medio && (t.negocio_id === negocioId || !t.negocio_id))
    .map(t => ({ gasto: t, falta: t.monto_cent - (cubierto.get(t.id) || 0) }))
    .filter(x => x.falta > 0)
    .sort((a, b) => b.gasto.fecha.localeCompare(a.gasto.fecha));
}
