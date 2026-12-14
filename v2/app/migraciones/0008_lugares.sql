-- ============================================================
-- Mapa de gastos: lugares y ubicación de cada gasto
--
-- lugares            : sitios con nombre que la familia guarda
--                      ("Plaza Vea", "Mercado Central"), con un ícono.
-- transacciones.lat/lng : dónde se hizo el gasto (NULL = sin lugar)
-- transacciones.lugar_id: el lugar guardado más cercano ('' = ninguno)
-- ============================================================

CREATE TABLE IF NOT EXISTS lugares (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  icono           TEXT NOT NULL DEFAULT '',
  lat             REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng             REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  direccion       TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lugares_rev ON lugares (rev);

ALTER TABLE transacciones ADD COLUMN lat REAL;
ALTER TABLE transacciones ADD COLUMN lng REAL;
ALTER TABLE transacciones ADD COLUMN lugar_id TEXT NOT NULL DEFAULT '';
