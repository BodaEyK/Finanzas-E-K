-- ============================================================
-- Alcancía dentro de una cuenta, y boletas que se adjuntan a un gasto
--
-- cuentas.alcancia     : 1 = guarda ahorro y no paga directo: la plata pasa
--                        primero a la cuenta `tarjeta_de` y sale desde ahí
-- cuenta_movs.hora     : hora del paso "HH:MM" ('' = la hora en que se anotó).
--                        El paso que se anotó con un pago tiene como id
--                        "<gasto o boleta>-alc" (public/js/cuentas.js)
-- boletas.hora         : hora impresa en la boleta ('' = no se sabe)
-- transacciones.canal  : ahora también 'transferencia' (no cambia la tabla)
-- ============================================================

ALTER TABLE cuentas ADD COLUMN alcancia INTEGER NOT NULL DEFAULT 0 CHECK (alcancia IN (0, 1));
ALTER TABLE cuenta_movs ADD COLUMN hora TEXT NOT NULL DEFAULT '';
ALTER TABLE boletas ADD COLUMN hora TEXT NOT NULL DEFAULT '';
