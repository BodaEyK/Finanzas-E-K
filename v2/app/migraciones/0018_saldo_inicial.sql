-- ============================================================
-- El saldo de Inicio sale de las cuentas y se compara con lo anotado
--
-- cuentas.inicial_ok : 1 = su dueño aceptó el saldo con que la abrió como
--                      punto de partida ("Ajuste de saldo inicial"). El monto
--                      del ajuste no se guarda: se calcula (public/js/cuadre.js)
-- ============================================================

ALTER TABLE cuentas ADD COLUMN inicial_ok INTEGER NOT NULL DEFAULT 0 CHECK (inicial_ok IN (0, 1));
