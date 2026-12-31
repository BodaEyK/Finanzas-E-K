/* ============================================================
   FINANZAS E&K v2 — Tablas de Negocios (validación y guardado)

   Cada tabla se describe con sus columnas y cómo se valida cada una;
   de esa descripción salen el SELECT para /api/cambios y el UPSERT.
   El servidor no confía en el teléfono: revisa tipos, largos, montos
   y que las cuentas de cada venta cuadren.
   ============================================================ */

import { CATEGORIAS_GASTO } from '../public/js/categorias.js';
import { MEDIOS as MEDIOS_VIAJE, MAX_PUNTOS } from '../public/js/rutas.js';

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const FECHA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ICONO_RE = /^[a-z]{0,20}$/;
const MAX_CENT = 1_000_000_000;
const MAX_ITEMS = 50;
const MEDIOS = ['yape', 'efectivo', ''];
const TIPOS_AJUSTE = ['abono', 'le_debo', 'le_devolvi'];
const PAGOS_COMPRA = ['', 'efectivo', 'yape', 'casa', 'prestamo'];
const TIPOS_INVENTARIO = ['perdida', 'consumo', 'conteo'];
const TIPOS_CAJA = ['conteo', 'traspaso', 'pago_prestamo'];

/* ---------- Validadores de un campo: devuelven el valor limpio o FALLA ---------- */
const FALLA = Symbol('falla');

const texto = (max, obligatorio = false) => v => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') return FALLA;
  const t = v.trim().replace(/\s+/g, ' ');
  if (obligatorio && !t) return FALLA;
  return t.length <= max ? t : FALLA;
};
const idRef = (obligatorio = true) => v => {
  if ((v === undefined || v === null || v === '') && !obligatorio) return '';
  return typeof v === 'string' && ID_RE.test(v) ? v : FALLA;
};
const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const mes = v => typeof v === 'string' && MES_RE.test(v) ? v : FALLA;
const categoriaGasto = v => CATEGORIAS_GASTO.includes(v) ? v : FALLA;
const bool = v => (v === 0 || v === 1 || v === true || v === false) ? (v ? 1 : 0) : FALLA;
const entero = (min, max) => v => Number.isInteger(v) && v >= min && v <= max ? v : FALLA;
const cent = (min = 0) => entero(min, MAX_CENT);
const fecha = v => {
  if (typeof v !== 'string' || !FECHA_RE.test(v)) return FALLA;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : FALLA;
};
const opcion = lista => v => lista.includes(v ?? '') ? (v ?? '') : FALLA;
/* Columna agregada después: si un teléfono con la versión anterior no la
   envía (null), el servidor conserva lo guardado (ver `conservar`). */
const opcional = validar => v => (v === undefined || v === null) ? null : validar(v);
/* Celular de Perú: 9 dígitos que empiezan con 9, o vacío */
const celular = v => (typeof v === 'string' && /^(9\d{8})?$/.test(v)) ? v : FALLA;
/* 'HH:MM' o vacío */
const hora = v => (typeof v === 'string' && /^(([01]\d|2[0-3]):[0-5]\d)?$/.test(v)) ? v : FALLA;
const icono = v => (v === undefined || v === null) ? '' : (typeof v === 'string' && ICONO_RE.test(v) ? v : FALLA);
/* Un emoji (con sus modificadores) o vacío */
const EMOJI_RE = /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f){1,8}$/u;
const emoji = v => (v === undefined || v === null || v === '') ? '' : (typeof v === 'string' && v.length <= 16 && EMOJI_RE.test(v) ? v : FALLA);
/* Últimos 4 números de una tarjeta, o vacío: nunca el número completo */
const cuatro = v => (typeof v === 'string' && /^(\d{4})?$/.test(v)) ? v : FALLA;
const instante = v => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v))) ? v : FALLA;
const DISENOS = ['', 'azul', 'blanco', 'verde', 'terracota', 'noche', 'grafito'];
const BANCOS = ['', 'interbank', 'bcp', 'bbva', 'scotiabank', 'otro'];
const coord = max => v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? Math.round(v * 1e6) / 1e6 : FALLA;

/* Lugares de una ruta, en orden: de 2 a MAX_PUNTOS y sin repetir dos seguidos */
const puntosDeRuta = v => Array.isArray(v) && v.length >= 2 && v.length <= MAX_PUNTOS
  && v.every((p, i) => typeof p === 'string' && ID_RE.test(p) && p !== v[i - 1]) ? [...v] : FALLA;

/* A qué cuenta entra el Yape de un negocio y desde cuándo (la última vale) */
const yapeCuentas = v => Array.isArray(v) && v.length <= 50 && v.every(x => x && typeof x === 'object'
  && typeof x.cuenta_id === 'string' && (x.cuenta_id === '' || ID_RE.test(x.cuenta_id)) && instante(x.desde) !== FALLA)
  ? v.map(x => ({ cuenta_id: x.cuenta_id, desde: x.desde })) : FALLA;

/* El vuelto no puede ser más de lo que dio de más */
const vueltoMal = (f, pagado) => {
  if (!f.vuelto_cent) return null;
  if (!f.vuelto_medio) return 'falta por dónde se dio el vuelto';
  return f.con_cent === pagado + f.vuelto_cent ? null : 'el vuelto no cuadra';
};

function items(v) {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_ITEMS) return FALLA;
  const lista = [];
  for (const it of v) {
    if (!it || typeof it !== 'object') return FALLA;
    const producto_id = idRef(true)(it.producto_id);
    const nombre = texto(60, true)(it.nombre);
    const cantidad = entero(1, 10000)(it.cantidad);
    const precio_cent = cent(0)(it.precio_cent);
    if ([producto_id, nombre, cantidad, precio_cent].includes(FALLA)) return FALLA;
    lista.push({ producto_id, nombre, cantidad, precio_cent });
  }
  return lista;
}

/* ---------- Las tablas ---------- */
// json: columnas guardadas como texto JSON
const DEF = {
  negocios: {
    json: ['yape_cuentas'],
    campos: {
      nombre: texto(60, true), icono, usa_stock: bool, permite_fiado: bool, archivado: bool,
      yape_numero: opcional(celular), yape_nombre: opcional(texto(40)),
      yape_cuentas: opcional(yapeCuentas),
    },
    conservar: { yape_numero: "''", yape_nombre: "''", yape_cuentas: "'[]'" },
  },
  neg_productos: {
    campos: {
      negocio_id: idRef(), nombre: texto(60, true), icono, precio_cent: cent(0),
      stock_minimo: entero(0, 10000), archivado: bool,
    },
  },
  neg_clientes: {
    campos: { negocio_id: idRef(), nombre: texto(60, true), notas: texto(200), archivado: bool, telefono: opcional(celular) },
    conservar: { telefono: "''" },
  },
  neg_ventas: {
    json: ['items'],
    campos: {
      negocio_id: idRef(), fecha, cliente_id: idRef(false), items,
      total_cent: cent(0), pagado_cent: cent(0), medio: opcion(MEDIOS),
      fiado_cent: cent(0), saldo_cent: cent(0), notas: texto(200),
      con_cent: opcional(cent(0)), vuelto_cent: opcional(cent(0)), vuelto_medio: opcional(opcion(MEDIOS)),
    },
    conservar: { con_cent: '0', vuelto_cent: '0', vuelto_medio: "''" },
    revisar: f => {
      const suma = f.items.reduce((s, it) => s + it.cantidad * it.precio_cent, 0);
      if (suma !== f.total_cent) return 'el total no coincide con los productos';
      if (f.pagado_cent + f.fiado_cent + f.saldo_cent !== f.total_cent) return 'los pagos no suman el total';
      if ((f.fiado_cent || f.saldo_cent) && !f.cliente_id) return 'fiado o saldo sin cliente';
      if (f.pagado_cent > 0 && !f.medio) return 'falta el medio de pago';
      if (f.pagado_cent === 0 && f.medio) return 'medio de pago sin monto';
      return vueltoMal(f, f.pagado_cent);
    },
  },
  neg_compras: {
    campos: {
      negocio_id: idRef(), fecha, producto_id: idRef(), paquetes: entero(0, 10000),
      unidades: entero(1, 100000), costo_cent: cent(0), notas: texto(200),
      pago: opcional(opcion(PAGOS_COMPRA)), transaccion_id: opcional(idRef(false)), prestamo_id: opcional(idRef(false)),
      origen_id: opcional(idRef(false)),   // producto de la boleta del que salió
    },
    conservar: { pago: "''", transaccion_id: "''", prestamo_id: "''", origen_id: "''" },
    revisar: f => {
      if (f.pago === 'prestamo' && !f.prestamo_id) return 'falta el préstamo';
      if (f.pago !== null && f.pago !== 'prestamo' && f.prestamo_id) return 'préstamo sin pago prestado';
      if (f.pago !== null && f.pago !== 'casa' && f.transaccion_id) return 'gasto de la casa sin pago de la casa';
      return null;
    },
  },
  neg_inventario: {
    campos: {
      negocio_id: idRef(), producto_id: idRef(), fecha, tipo: opcion(TIPOS_INVENTARIO),
      cantidad: entero(-100000, 100000), costo_cent: cent(0), motivo: texto(40), notas: texto(200),
    },
    revisar: f => {
      if (!f.tipo) return 'tipo inválido';
      if (f.cantidad === 0) return 'cantidad en cero';
      if (f.tipo !== 'conteo' && f.cantidad > 0) return 'una pérdida resta stock';
      return null;
    },
  },
  neg_prestamos: {
    campos: {
      negocio_id: idRef(), fecha, prestamista: texto(60, true), monto_cent: cent(1),
      medio: opcion(MEDIOS), notas: texto(200),
    },
  },
  neg_caja: {
    campos: {
      negocio_id: idRef(), fecha, tipo: opcion(TIPOS_CAJA), monto_cent: cent(0), medio: opcion(MEDIOS),
      prestamo_id: idRef(false), efectivo_cent: cent(0), yape_cent: cent(0),
      esperado_efectivo_cent: entero(-MAX_CENT, MAX_CENT), esperado_yape_cent: entero(-MAX_CENT, MAX_CENT),
      notas: texto(200),
    },
    revisar: f => {
      if (!f.tipo) return 'tipo inválido';
      if (f.tipo !== 'conteo' && (f.monto_cent <= 0 || !f.medio)) return 'falta el monto o el medio';
      if (f.tipo === 'pago_prestamo' && !f.prestamo_id) return 'falta el préstamo';
      if (f.tipo !== 'pago_prestamo' && f.prestamo_id) return 'préstamo de más';
      return null;
    },
  },
  // No es de negocios: lugares del mapa de gastos (usa la misma validación y sincronización)
  lugares: {
    campos: {
      nombre: texto(60, true), icono: emoji, lat: coord(90), lng: coord(180), direccion: texto(120),
      referencia: opcional(texto(120)),
    },
    conservar: { referencia: "''" },
  },
  // No es de negocios: viajes de siempre, de lugar a lugar (ver migraciones/0013_rutas.sql)
  rutas: {
    json: ['puntos'],
    campos: { puntos: puntosDeRuta, medio: v => Object.hasOwn(MEDIOS_VIAJE, v) ? v : FALLA, precio_cent: cent(0) },
  },
  // No es de negocios: eventos creados a mano (pueden estar vacíos)
  eventos: { campos: { nombre: texto(60, true) } },
  // No es de negocios: tarjeta de crédito (la compra es el gasto; el pago solo baja la deuda)
  tarjetas: {
    campos: {
      nombre: texto(40, true), linea_cent: cent(0), dia_cierre: entero(1, 31), dia_pago: entero(1, 31),
      desde: fecha, notas: texto(200), archivado: bool,
      color: opcion(['verde', 'terracota', 'noche', 'grafito']),
      banco: opcional(opcion(BANCOS)), termina: opcional(cuatro), diseno: opcional(opcion(DISENOS)),
      previo_cent: opcional(cent(0)),   // lo que ya se debía antes de `desde`
    },
    conservar: { banco: "''", termina: "''", diseno: "''", previo_cent: '0' },
    revisar: f => f.dia_cierre === f.dia_pago ? 'el cierre y el pago no pueden ser el mismo día' : null,
  },
  tarjeta_pagos: {
    campos: {
      tarjeta_id: idRef(), ciclo: mes, fecha, soles_cent: cent(0), dolares_cent: cent(0), usd_cent: cent(0),
      ajuste_cent: entero(-MAX_CENT, MAX_CENT), ajuste_id: idRef(false), cuenta_id: opcional(idRef(false)),
    },
    conservar: { cuenta_id: "''" },
    revisar: f => {
      if (f.soles_cent + f.dolares_cent <= 0) return 'pago en cero';
      if (f.soles_cent + f.dolares_cent - f.ajuste_cent < 0) return 'ajuste inválido';
      return null;
    },
  },
  recurrentes: {
    campos: {
      tarjeta_id: idRef(), nombre: texto(60, true), categoria: categoriaGasto, dia: entero(1, 31),
      monto_cent: cent(0), usd_cent: cent(0), varia: bool, desde: fecha, archivado: bool,
    },
  },
  // No es de negocios: cuentas de cada persona (ver migraciones/0011_cuentas.sql)
  cuentas: {
    soloDueno: true,
    campos: {
      nombre: texto(40, true), clase: opcion(['banco', 'billetera', 'efectivo']), banco: opcion([...BANCOS, 'yape', 'sip']),
      saldo_cent: entero(-MAX_CENT, MAX_CENT), desde: fecha, abierta_en: instante, comprobado_en: instante,
      tarjeta: bool, tarjeta_nombre: texto(40), tarjeta_banco: opcion(BANCOS), termina: cuatro, diseno: opcion(DISENOS), archivado: bool,
      tarjeta_de: opcional(idRef(false)),   // otra cuenta suya: la dueña de la tarjeta de débito
      persona_id: opcional(idRef(false)),   // de quién es, si no es de quien la creó
      alcancia: opcional(bool),             // guarda ahorro dentro de `tarjeta_de`: no paga directo
      inicial_ok: opcional(bool),           // su saldo inicial ya se aceptó como punto de partida
    },
    conservar: { tarjeta_de: "''", persona_id: "''", alcancia: '0', inicial_ok: '0' },
    revisar: f => f.tarjeta_de && (f.tarjeta || f.tarjeta_de === f.id) ? 'una cuenta con tarjeta no va dentro de otra' : null,
  },
  // No es de negocios: alguien de la casa que todavía no usa la app
  personas: { soloDueno: true, campos: { nombre: texto(40, true) } },
  cuenta_movs: {
    soloDueno: true,
    campos: {
      tipo: opcion(['traspaso', 'ajuste', 'negocio']), fecha, monto_cent: entero(-MAX_CENT, MAX_CENT),
      de_id: idRef(false), a_id: idRef(false), notas: texto(200), hora: opcional(hora),
    },
    conservar: { hora: "''" },
    revisar: f => {
      if (!f.monto_cent) return 'monto en cero';
      if (f.tipo !== 'ajuste' && f.monto_cent < 0) return 'monto inválido';
      if (!f.a_id) return 'falta la cuenta';
      if (f.tipo === 'traspaso' ? (!f.de_id || f.de_id === f.a_id) : !!f.de_id) return 'cuentas inválidas';
      return null;
    },
  },
  avisos_vistos: {
    soloDueno: true,
    campos: { resultado: opcion(['gasto', 'ingreso', 'traspaso', 'negocio', 'repetido', 'ignorado', 'espera']), ref_id: idRef(false) },
  },
  neg_ajustes: {
    campos: {
      negocio_id: idRef(), cliente_id: idRef(), fecha, tipo: opcion(TIPOS_AJUSTE),
      monto_cent: cent(1), medio: opcion(MEDIOS), notas: texto(200),
      con_cent: opcional(cent(0)), vuelto_cent: opcional(cent(0)), vuelto_medio: opcional(opcion(MEDIOS)),
    },
    conservar: { con_cent: '0', vuelto_cent: '0', vuelto_medio: "''" },
    revisar: f => f.tipo === '' ? 'tipo inválido' : vueltoMal(f, f.monto_cent),
  },
};

const fechaIsoOk = v => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));

function limpiador(tabla) {
  const { campos, revisar } = DEF[tabla];
  return f => {
    if (!f || typeof f !== 'object')                     return { error: 'fila vacía' };
    if (typeof f.id !== 'string' || !ID_RE.test(f.id))   return { error: 'id inválido' };
    const fila = { id: f.id };
    for (const [col, validar] of Object.entries(campos)) {
      const v = validar(f[col]);
      if (v === FALLA)                                   return { error: `${col} inválido` };
      fila[col] = v;
    }
    const borrado = bool(f.borrado);
    if (borrado === FALLA)                               return { error: 'borrado inválido' };
    if (!fechaIsoOk(f.actualizado_en))                   return { error: 'actualizado_en inválido' };
    fila.borrado = borrado;
    fila.actualizado_en = f.actualizado_en;
    fila.creado_en = f.creado_en;
    const problema = revisar ? revisar(fila) : null;
    if (problema)                                        return { error: problema };
    return { fila };
  };
}

/* Cuándo se anotó, según el teléfono: sin señal, llega al servidor más tarde.
   Solo vale al crear la fila, nunca en el futuro ni de hace más de 60 días. */
const MAX_SIN_SENAL = 60 * 86_400_000;
export function anotadoEn(v, ahora) {
  const t = typeof v === 'string' && v.length <= 40 ? Date.parse(v) : NaN, tope = Date.parse(ahora);
  return t <= tope && t >= tope - MAX_SIN_SENAL ? new Date(t).toISOString() : ahora;
}

const REV = '(SELECT valor FROM secuencia WHERE id = 1)';

function escritor(tabla) {
  const { campos, json = [], conservar = {}, soloDueno = false } = DEF[tabla];
  const cols = Object.keys(campos);
  // ?1 id · ?2..?n columnas · luego borrado, creado_por, creado_en, actualizado_en
  const n = cols.length;
  const pB = n + 2, pPor = n + 3, pEn = n + 4, pAct = n + 5;
  // Columnas que pueden venir en null (versión anterior): se conserva lo guardado
  const valor = (c, i) => c in conservar ? `COALESCE(?${i + 2}, ${conservar[c]})` : `?${i + 2}`;
  const poner = (c, i) => c in conservar ? `${c} = COALESCE(?${i + 2}, ${tabla}.${c})` : `${c} = excluded.${c}`;
  const sql =
    `INSERT INTO ${tabla} (id, ${cols.join(', ')}, borrado, creado_por, creado_en, actualizado_en, modificado_por, rev)
     VALUES (?1, ${cols.map(valor).join(', ')}, ?${pB}, ?${pPor}, ?${pEn}, ?${pAct}, ?${pPor}, ${REV})
     ON CONFLICT(id) DO UPDATE SET
       ${cols.map(poner).join(', ')},
       borrado = excluded.borrado, actualizado_en = excluded.actualizado_en,
       modificado_por = excluded.modificado_por, rev = excluded.rev
     ${soloDueno ? `WHERE ${tabla}.creado_por = excluded.modificado_por` : ''}`;
  return (env, f, email, ahora) => env.DB.prepare(sql).bind(
    f.id, ...cols.map(c => json.includes(c) && f[c] !== null ? JSON.stringify(f[c]) : f[c]),
    f.borrado, email, anotadoEn(f.creado_en, ahora), f.actualizado_en);
}

export const TABLAS_NEGOCIO = Object.fromEntries(Object.keys(DEF).map(t => [t, { limpiar: limpiador(t), sql: escritor(t) }]));

/* Lo que lee /api/cambios de cada tabla (sync.js agrega el filtro de rev) */
export const SELECTS_NEGOCIOS = Object.entries(DEF).map(([tabla, { campos, json = [] }]) => {
  const pares = ['id', ...Object.keys(campos), 'borrado', 'creado_por', 'creado_en', 'actualizado_en', 'modificado_por', 'rev']
    .map(c => `'${c}', ${json.includes(c) ? `json(${c})` : c}`).join(', ');
  return `SELECT '${tabla}' AS tabla, rev, json_object(${pares}) AS fila FROM ${tabla} WHERE 1`;
});

export const NOMBRES_TABLAS_NEGOCIO = Object.keys(DEF);
