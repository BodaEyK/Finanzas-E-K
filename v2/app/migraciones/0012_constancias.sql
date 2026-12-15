-- Leer constancias de pago compartidas desde otra app.
-- tipo: separa el límite diario de boletas y el de constancias.
ALTER TABLE escaneos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'boleta';
