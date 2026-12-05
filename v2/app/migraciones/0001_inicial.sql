-- ============================================================
-- Finanzas E&K v2 — esquema inicial (Cloudflare D1 / SQLite)
--
-- Reglas comunes de las tablas que se sincronizan:
--   · id lo genera el teléfono (así se puede crear sin señal)
--   · borrado = 1 en vez de borrar la fila (el otro teléfono se entera)
--   · rev = versión global que asigna el servidor (tabla secuencia)
--   · montos en céntimos enteros (S/ 12.50 = 1250): sin errores de redondeo
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- Cuentas y sesiones ----------
CREATE TABLE IF NOT EXISTS usuarios (
  email        TEXT PRIMARY KEY,                 -- en minúsculas
  nombre       TEXT NOT NULL,
  hash         TEXT NOT NULL,                    -- PBKDF2-SHA256, base64
  sal          TEXT NOT NULL,
  iteraciones  INTEGER NOT NULL,
  creado_en    TEXT NOT NULL,
  cambiado_en  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sesiones (
  token_hash   TEXT PRIMARY KEY,                 -- nunca el token en claro
  email        TEXT NOT NULL REFERENCES usuarios(email) ON DELETE CASCADE,
  creada_en    TEXT NOT NULL,
  expira_en    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sesiones_email ON sesiones (email);

CREATE TABLE IF NOT EXISTS intentos_fallidos (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  clave  TEXT NOT NULL,                          -- 'email:…' o 'ip:…'
  en     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intentos_clave_en ON intentos_fallidos (clave, en);

-- ---------- Versión global para sincronizar ----------
CREATE TABLE IF NOT EXISTS secuencia (
  id     INTEGER PRIMARY KEY CHECK (id = 1),
  valor  INTEGER NOT NULL
);
INSERT OR IGNORE INTO secuencia (id, valor) VALUES (1, 0);

-- ---------- Movimientos ----------
CREATE TABLE IF NOT EXISTS transacciones (
  id              TEXT PRIMARY KEY,
  fecha           TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  descripcion     TEXT NOT NULL,
  categoria       TEXT NOT NULL,
  tipo            TEXT NOT NULL CHECK (tipo IN ('Ingreso', 'Gasto')),
  monto_cent      INTEGER NOT NULL CHECK (monto_cent > 0),
  notas           TEXT NOT NULL DEFAULT '',
  evento          TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,                          -- lo pone el servidor
  creado_en       TEXT NOT NULL,                 -- lo pone el servidor
  actualizado_en  TEXT NOT NULL,                 -- lo pone el teléfono
  modificado_por  TEXT,                          -- lo pone el servidor
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_rev   ON transacciones (rev);
CREATE INDEX IF NOT EXISTS idx_tx_fecha ON transacciones (fecha);

-- ---------- Presupuesto mensual por categoría ----------
-- id = 'YYYY-MM|Categoría' → una sola fila por mes y categoría
CREATE TABLE IF NOT EXISTS presupuestos (
  id              TEXT PRIMARY KEY,
  mes             TEXT NOT NULL CHECK (mes GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  categoria       TEXT NOT NULL,
  monto_cent      INTEGER NOT NULL CHECK (monto_cent >= 0),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL,
  CHECK (id = mes || '|' || categoria)
);
CREATE INDEX IF NOT EXISTS idx_pres_rev ON presupuestos (rev);
