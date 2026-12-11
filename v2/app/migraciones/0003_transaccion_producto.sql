-- Un gasto sin boleta puede vincularse a un producto del catálogo
-- (ej. "Compra de enterogermina" → Enterogermina x 10), para que cuente
-- en la pestaña Productos igual que las compras escaneadas.
ALTER TABLE transacciones ADD COLUMN producto_id TEXT NOT NULL DEFAULT '';
ALTER TABLE transacciones ADD COLUMN cantidad REAL NOT NULL DEFAULT 0 CHECK (cantidad >= 0 AND cantidad <= 10000);
CREATE INDEX IF NOT EXISTS idx_transacciones_producto ON transacciones (producto_id) WHERE producto_id <> '';
