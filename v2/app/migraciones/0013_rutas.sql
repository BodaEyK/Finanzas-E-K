-- ============================================================
-- Rutas: de dónde a dónde, en qué y cuánto
--
-- rutas.puntos         : JSON con los ids de sus lugares, en orden
--                        (origen, paradas y destino)
-- transacciones.viaje  : '' = no es un viaje · '-' = la persona dijo que
--                        se quede sin ruta · JSON { medio, puntos, tramos }
--                        tramos: céntimos de cada tramo. Es copia: cambiar
--                        una ruta no cambia los viajes ya anotados. Un pago
--                        que cubre dos tramos sigue siendo un solo gasto.
-- lugares.referencia   : cómo ubicarlo ("al costado de la botica")
-- ============================================================

CREATE TABLE IF NOT EXISTS rutas (
  id              TEXT PRIMARY KEY,
  puntos          TEXT NOT NULL,
  medio           TEXT NOT NULL CHECK (medio IN ('moto', 'colectivo', 'taxi')),
  precio_cent     INTEGER NOT NULL DEFAULT 0,
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rutas_rev ON rutas (rev);

ALTER TABLE transacciones ADD COLUMN viaje TEXT NOT NULL DEFAULT '';
ALTER TABLE lugares ADD COLUMN referencia TEXT NOT NULL DEFAULT '';
