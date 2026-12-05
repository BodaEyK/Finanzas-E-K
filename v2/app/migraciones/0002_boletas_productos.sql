-- ============================================================
-- Fase 2: boletas escaneadas y catálogo de productos
--
-- · boletas: una fila por boleta; sus productos van en `items` (JSON)
--   [{ texto, producto_id, nombre, cantidad, unidad, precio_cent,
--      total_cent, categoria }]
--   Las fotos NO se guardan: solo lo leído y confirmado.
-- · productos: nombre limpio + los nombres con que aparece en las
--   boletas (`alias`, JSON ["LCH EVAP AZUL 400G", …]).
-- · transacciones.boleta_id: los gastos que salieron de una boleta
--   (uno por categoría).
-- · escaneos: registro de uso del escáner (límite diario y costos).
-- Todas sincronizan con la misma `rev` global que las demás tablas.
-- ============================================================

ALTER TABLE transacciones ADD COLUMN boleta_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_tx_boleta ON transacciones (boleta_id) WHERE boleta_id <> '';

CREATE TABLE IF NOT EXISTS boletas (
  id              TEXT PRIMARY KEY,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  tienda          TEXT NOT NULL,
  ruc             TEXT NOT NULL DEFAULT '',
  comprobante     TEXT NOT NULL DEFAULT '',
  total_cent      INTEGER NOT NULL CHECK (total_cent >= 0),
  qr_ok           INTEGER NOT NULL DEFAULT 0 CHECK (qr_ok IN (0, 1)),
  items           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bol_rev ON boletas (rev);

CREATE TABLE IF NOT EXISTS productos (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  categoria       TEXT NOT NULL,
  alias           TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(alias)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_prod_rev ON productos (rev);

CREATE TABLE IF NOT EXISTS escaneos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  email           TEXT NOT NULL,
  creado_en       TEXT NOT NULL,
  ok              INTEGER NOT NULL DEFAULT 0,
  tokens_entrada  INTEGER NOT NULL DEFAULT 0,
  tokens_salida   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_esc_email ON escaneos (email, creado_en);
