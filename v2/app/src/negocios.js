/* ============================================================
   FINANZAS E&K v2 — Tablas de Negocios (validación y guardado)

   Cada tabla se describe con sus columnas y cómo se valida cada una;
   de esa descripción salen el SELECT para /api/cambios y el UPSERT.
   El servidor no confía en el teléfono: revisa tipos, largos, montos
   y que las cuentas de cada venta cuadren.
   ============================================================ */

const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const FECHA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ICONO_RE = /^[a-z]{0,20}$/;
const MAX_CENT = 1_000_000_000;
const MAX_ITEMS = 50;
const MEDIOS = ['yape', 'efectivo', ''];
const TIPOS_AJUSTE = ['abono', 'le_debo', 'le_devolvi'];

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
const bool = v => (v === 0 || v === 1 || v === true || v === false) ? (v ? 1 : 0) : FALLA;
const entero = (min, max) => v => Number.isInteger(v) && v >= min && v <= max ? v : FALLA;
const cent = (min = 0) => entero(min, MAX_CENT);
const fecha = v => {
  if (typeof v !== 'string' || !FECHA_RE.test(v)) return FALLA;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : FALLA;
};
const opcion = lista => v => lista.includes(v ?? '') ? (v ?? '') : FALLA;
const icono = v => (v === undefined || v === null) ? '' : (typeof v === 'string' && ICONO_RE.test(v) ? v : FALLA);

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
    campos: {
      nombre: texto(60, true), icono, usa_stock: bool, permite_fiado: bool, archivado: bool,
    },
  },
  neg_productos: {
    campos: {
      negocio_id: idRef(), nombre: texto(60, true), icono, precio_cent: cent(0),
      stock_minimo: entero(0, 10000), archivado: bool,
    },
  },
  neg_clientes: {
    campos: { negocio_id: idRef(), nombre: texto(60, true), notas: texto(200), archivado: bool },
  },
  neg_ventas: {
    json: ['items'],
    campos: {
      negocio_id: idRef(), fecha, cliente_id: idRef(false), items,
      total_cent: cent(0), pagado_cent: cent(0), medio: opcion(MEDIOS),
      fiado_cent: cent(0), saldo_cent: cent(0), notas: texto(200),
    },
    revisar: f => {
      const suma = f.items.reduce((s, it) => s + it.cantidad * it.precio_cent, 0);
      if (suma !== f.total_cent) return 'el total no coincide con los productos';
      if (f.pagado_cent + f.fiado_cent + f.saldo_cent !== f.total_cent) return 'los pagos no suman el total';
      if ((f.fiado_cent || f.saldo_cent) && !f.cliente_id) return 'fiado o saldo sin cliente';
      if (f.pagado_cent > 0 && !f.medio) return 'falta el medio de pago';
      if (f.pagado_cent === 0 && f.medio) return 'medio de pago sin monto';
      return null;
    },
  },
  neg_compras: {
    campos: {
      negocio_id: idRef(), fecha, producto_id: idRef(), paquetes: entero(0, 10000),
      unidades: entero(1, 100000), costo_cent: cent(0), notas: texto(200),
    },
  },
  neg_ajustes: {
    campos: {
      negocio_id: idRef(), cliente_id: idRef(), fecha, tipo: opcion(TIPOS_AJUSTE),
      monto_cent: cent(1), medio: opcion(MEDIOS), notas: texto(200),
    },
    revisar: f => f.tipo === '' ? 'tipo inválido' : null,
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
    const problema = revisar ? revisar(fila) : null;
    if (problema)                                        return { error: problema };
    return { fila };
  };
}

const REV = '(SELECT valor FROM secuencia WHERE id = 1)';

function escritor(tabla) {
  const { campos, json = [] } = DEF[tabla];
  const cols = Object.keys(campos);
  // ?1 id · ?2..?n columnas · luego borrado, creado_por, creado_en, actualizado_en
  const n = cols.length;
  const pB = n + 2, pPor = n + 3, pEn = n + 4, pAct = n + 5;
  const sql =
    `INSERT INTO ${tabla} (id, ${cols.join(', ')}, borrado, creado_por, creado_en, actualizado_en, modificado_por, rev)
     VALUES (?1, ${cols.map((_, i) => `?${i + 2}`).join(', ')}, ?${pB}, ?${pPor}, ?${pEn}, ?${pAct}, ?${pPor}, ${REV})
     ON CONFLICT(id) DO UPDATE SET
       ${cols.map(c => `${c} = excluded.${c}`).join(', ')},
       borrado = excluded.borrado, actualizado_en = excluded.actualizado_en,
       modificado_por = excluded.modificado_por, rev = excluded.rev`;
  return (env, f, email, ahora) => env.DB.prepare(sql).bind(
    f.id, ...cols.map(c => json.includes(c) ? JSON.stringify(f[c]) : f[c]),
    f.borrado, email, ahora, f.actualizado_en);
}

export const TABLAS_NEGOCIO = Object.fromEntries(Object.keys(DEF).map(t => [t, { limpiar: limpiador(t), sql: escritor(t) }]));

/* Lo que lee /api/cambios de cada tabla (sync.js agrega el filtro de rev) */
export const SELECTS_NEGOCIOS = Object.entries(DEF).map(([tabla, { campos, json = [] }]) => {
  const pares = ['id', ...Object.keys(campos), 'borrado', 'creado_por', 'creado_en', 'actualizado_en', 'modificado_por', 'rev']
    .map(c => `'${c}', ${json.includes(c) ? `json(${c})` : c}`).join(', ');
  return `SELECT '${tabla}' AS tabla, rev, json_object(${pares}) AS fila FROM ${tabla} WHERE 1`;
});

export const NOMBRES_TABLAS_NEGOCIO = Object.keys(DEF);
