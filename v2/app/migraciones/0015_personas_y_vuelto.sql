-- ============================================================
-- Anotar por otra persona de la casa, y cobros con vuelto
--
-- personas                  : alguien de la casa que todavía no usa la app.
--                             Quien la crea anota por ella (src/personas.js
--                             le pasa todo cuando tenga su usuario)
-- cuentas.persona_id        : de quién es la cuenta ('' = de creado_por)
-- transacciones.persona_id  : quién pagó o recibió ('' = creado_por)
-- negocios.yape_cuentas     : a qué cuenta entra el Yape del negocio y desde
--                             cuándo: [{ cuenta_id, desde }], la última vale
-- con_cent                  : con cuánto pagó el cliente (0 = exacto)
-- vuelto_cent, vuelto_medio : el vuelto que se le dio y por dónde salió
--
-- Un gasto pagado con la caja de un negocio lleva al lado su "A la casa":
-- otra transacción con id "<gasto>-caja".
-- ============================================================

CREATE TABLE IF NOT EXISTS personas (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_personas_rev ON personas (rev);

ALTER TABLE cuentas ADD COLUMN persona_id TEXT NOT NULL DEFAULT '';
ALTER TABLE transacciones ADD COLUMN persona_id TEXT NOT NULL DEFAULT '';
ALTER TABLE negocios ADD COLUMN yape_cuentas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE neg_ventas ADD COLUMN con_cent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE neg_ventas ADD COLUMN vuelto_cent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE neg_ventas ADD COLUMN vuelto_medio TEXT NOT NULL DEFAULT '';
ALTER TABLE neg_ajustes ADD COLUMN con_cent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE neg_ajustes ADD COLUMN vuelto_cent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE neg_ajustes ADD COLUMN vuelto_medio TEXT NOT NULL DEFAULT '';
