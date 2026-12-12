-- ============================================================
-- Fase Negocios: emprendimientos de la familia (ej. Tiendita)
--
-- Regla de oro: NO se guardan totales que cambian (stock, deuda de
-- cada cliente, ganancia). Solo hechos que no se pisan entre sí:
-- cada venta, cada compra y cada ajuste es su propia fila. Así, si los
-- dos teléfonos venden a la vez sin señal, no se pierde ninguna venta.
-- Los totales se calculan en el teléfono (public/js/negocio.js).
--
-- Todas sincronizan con la misma `rev` global que las demás tablas.
-- ============================================================

CREATE TABLE IF NOT EXISTS negocios (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  icono           TEXT NOT NULL DEFAULT 'tienda',
  usa_stock       INTEGER NOT NULL DEFAULT 1 CHECK (usa_stock IN (0, 1)),
  permite_fiado   INTEGER NOT NULL DEFAULT 1 CHECK (permite_fiado IN (0, 1)),
  archivado       INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0, 1)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_neg_rev ON negocios (rev);

-- Lo que vende cada negocio (no confundir con `productos` del súper)
CREATE TABLE IF NOT EXISTS neg_productos (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  nombre          TEXT NOT NULL,
  icono           TEXT NOT NULL DEFAULT '',
  precio_cent     INTEGER NOT NULL CHECK (precio_cent >= 0),
  stock_minimo    INTEGER NOT NULL DEFAULT 3 CHECK (stock_minimo BETWEEN 0 AND 10000),
  archivado       INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0, 1)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_negprod_rev ON neg_productos (rev);

CREATE TABLE IF NOT EXISTS neg_clientes (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  nombre          TEXT NOT NULL,
  notas           TEXT NOT NULL DEFAULT '',
  archivado       INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0, 1)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_negcli_rev ON neg_clientes (rev);

-- Una venta: total = pagado + fiado + saldo usado (lo valida el servidor)
--   items: [{ producto_id, nombre, cantidad, precio_cent }]
--   medio: cómo se pagó la parte `pagado_cent` ('yape' | 'efectivo' | '')
CREATE TABLE IF NOT EXISTS neg_ventas (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  cliente_id      TEXT NOT NULL DEFAULT '',
  items           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items)),
  total_cent      INTEGER NOT NULL CHECK (total_cent >= 0),
  pagado_cent     INTEGER NOT NULL DEFAULT 0 CHECK (pagado_cent >= 0),
  medio           TEXT NOT NULL DEFAULT '' CHECK (medio IN ('yape', 'efectivo', '')),
  fiado_cent      INTEGER NOT NULL DEFAULT 0 CHECK (fiado_cent >= 0),
  saldo_cent      INTEGER NOT NULL DEFAULT 0 CHECK (saldo_cent >= 0),
  notas           TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL,
  CHECK (total_cent = pagado_cent + fiado_cent + saldo_cent)
);
CREATE INDEX IF NOT EXISTS idx_negven_rev ON neg_ventas (rev);

-- Compra de mercadería: suma stock y define el costo
CREATE TABLE IF NOT EXISTS neg_compras (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  producto_id     TEXT NOT NULL,
  paquetes        INTEGER NOT NULL DEFAULT 0 CHECK (paquetes BETWEEN 0 AND 10000),
  unidades        INTEGER NOT NULL CHECK (unidades BETWEEN 1 AND 100000),
  costo_cent      INTEGER NOT NULL CHECK (costo_cent >= 0),
  notas           TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_negcom_rev ON neg_compras (rev);

-- Ajustes de la cuenta de un cliente (los de la hoja "Ajustes"):
--   abono      : el cliente paga parte de lo que debe
--   le_debo    : vuelto pendiente o pago adelantado (queda a su favor)
--   le_devolvi : le entregaste un vuelto o saldo que le debías
CREATE TABLE IF NOT EXISTS neg_ajustes (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  cliente_id      TEXT NOT NULL,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  tipo            TEXT NOT NULL CHECK (tipo IN ('abono', 'le_debo', 'le_devolvi')),
  monto_cent      INTEGER NOT NULL CHECK (monto_cent > 0),
  medio           TEXT NOT NULL DEFAULT '' CHECK (medio IN ('yape', 'efectivo', '')),
  notas           TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_negaju_rev ON neg_ajustes (rev);

-- Plata que pasa entre el negocio y la casa:
--   Ingreso con negocio_id = ganancia que se lleva a la casa
--   Gasto   con negocio_id = plata de la casa que se puso en el negocio
ALTER TABLE transacciones ADD COLUMN negocio_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_tx_negocio ON transacciones (negocio_id) WHERE negocio_id <> '';
