-- ============================================================
-- Eventos que se crean sin anotar un gasto, y boletas a la Tiendita
--
-- eventos              : nombres de eventos creados a mano. Los movimientos
--                        siguen unidos por transacciones.evento (el nombre);
--                        esta tabla permite que un evento exista vacío.
-- neg_compras.origen_id: producto de la boleta (productos.id) del que salió
--                        la compra. Así la próxima boleta se llena sola.
-- ============================================================

CREATE TABLE IF NOT EXISTS eventos (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_eventos_rev ON eventos (rev);

ALTER TABLE neg_compras ADD COLUMN origen_id TEXT NOT NULL DEFAULT '';
