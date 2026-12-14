-- ============================================================
-- Caja del negocio, ajustes de inventario y préstamos
--
-- Igual que en 0004: solo hechos, nunca totales. La caja (cuánto
-- debería haber en efectivo y en Yape), el stock y lo que se debe de
-- cada préstamo se calculan en el teléfono (public/js/negocio.js).
-- ============================================================

-- Con qué se pagó cada compra de mercadería:
--   ''         : no se sabe (compras anteriores a este cambio)
--   'efectivo' / 'yape' : salió de la caja del negocio
--   'casa'     : plata de la casa (transaccion_id = el gasto de la casa)
--   'prestamo' : plata prestada (prestamo_id = el préstamo)
ALTER TABLE neg_compras ADD COLUMN pago TEXT NOT NULL DEFAULT '';
ALTER TABLE neg_compras ADD COLUMN transaccion_id TEXT NOT NULL DEFAULT '';
ALTER TABLE neg_compras ADD COLUMN prestamo_id TEXT NOT NULL DEFAULT '';

-- Movimientos de la casa con un negocio: por dónde entró o salió la plata
-- de la caja del negocio ('' = no toca la caja, ej. gasto de una compra).
ALTER TABLE transacciones ADD COLUMN medio TEXT NOT NULL DEFAULT '';

-- Ajuste de stock sin compra ni venta:
--   perdida : vencido, roto o perdido (cantidad negativa)
--   consumo : lo consumieron o regalaron ellos (cantidad negativa)
--   conteo  : contaron la repisa; cantidad = contado − lo que decía la app
-- costo_cent: lo que valía al costo lo que se perdió (0 si sobró)
CREATE TABLE IF NOT EXISTS neg_inventario (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  producto_id     TEXT NOT NULL,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  tipo            TEXT NOT NULL CHECK (tipo IN ('perdida', 'consumo', 'conteo')),
  cantidad        INTEGER NOT NULL CHECK (cantidad BETWEEN -100000 AND 100000 AND cantidad <> 0),
  costo_cent      INTEGER NOT NULL DEFAULT 0 CHECK (costo_cent >= 0),
  motivo          TEXT NOT NULL DEFAULT '',
  notas           TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_neginv_rev ON neg_inventario (rev);

-- Plata o mercadería prestada al negocio. medio = cómo llegó la plata
-- a la caja ('' = llegó como mercadería, ver neg_compras.prestamo_id).
CREATE TABLE IF NOT EXISTS neg_prestamos (
  id              TEXT PRIMARY KEY,
  negocio_id      TEXT NOT NULL,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  prestamista     TEXT NOT NULL,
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
CREATE INDEX IF NOT EXISTS idx_negpre_rev ON neg_prestamos (rev);

-- Movimientos propios de la caja:
--   conteo        : cierre de caja. efectivo_cent / yape_cent = lo contado;
--                   esperado_* = lo que la app decía en ese momento. La
--                   diferencia queda fija y corrige la caja desde ahí.
--   traspaso      : monto_cent pasó de un medio al otro; medio = destino
--   pago_prestamo : se devolvió monto_cent de prestamo_id, salió por medio
CREATE TABLE IF NOT EXISTS neg_caja (
  id                       TEXT PRIMARY KEY,
  negocio_id               TEXT NOT NULL,
  fecha                    TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  tipo                     TEXT NOT NULL CHECK (tipo IN ('conteo', 'traspaso', 'pago_prestamo')),
  monto_cent               INTEGER NOT NULL DEFAULT 0 CHECK (monto_cent >= 0),
  medio                    TEXT NOT NULL DEFAULT '' CHECK (medio IN ('yape', 'efectivo', '')),
  prestamo_id              TEXT NOT NULL DEFAULT '',
  efectivo_cent            INTEGER NOT NULL DEFAULT 0 CHECK (efectivo_cent >= 0),
  yape_cent                INTEGER NOT NULL DEFAULT 0 CHECK (yape_cent >= 0),
  esperado_efectivo_cent   INTEGER NOT NULL DEFAULT 0,
  esperado_yape_cent       INTEGER NOT NULL DEFAULT 0,
  notas                    TEXT NOT NULL DEFAULT '',
  borrado                  INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por               TEXT,
  creado_en                TEXT NOT NULL,
  actualizado_en           TEXT NOT NULL,
  modificado_por           TEXT,
  rev                      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_negcaja_rev ON neg_caja (rev);
