-- ============================================================
-- Tarjeta de crédito: lo que ya se debía antes de empezar a anotar
--
-- tarjetas.previo_cent : lo consumido antes de `desde`, en un solo monto.
--                        Baja lo disponible y no es gasto. Su pago sí lo es:
--                        un Gasto con id "<tarjeta>-previo-…" (public/js/tarjeta.js)
-- ============================================================

ALTER TABLE tarjetas ADD COLUMN previo_cent INTEGER NOT NULL DEFAULT 0 CHECK (previo_cent >= 0);
