-- Prueba técnica: una sola tabla con la misma mecánica que tendrán
-- transacciones y presupuesto en la v2 (rev + borrado marcado).
CREATE TABLE IF NOT EXISTS registros (
  id             TEXT PRIMARY KEY,          -- lo genera el teléfono
  texto          TEXT    NOT NULL,
  monto_cent     INTEGER NOT NULL,          -- S/ 12,50 = 1250
  borrado        INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  actualizado_en TEXT    NOT NULL,          -- ISO 8601, lo pone el teléfono
  rev            INTEGER NOT NULL           -- versión que asigna el servidor
);

CREATE INDEX IF NOT EXISTS idx_registros_rev ON registros (rev);
