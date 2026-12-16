-- ============================================================
-- Hora del pago, Débito o Plin, y cuentas dentro de una tarjeta
--
-- transacciones.hora   : hora del pago "HH:MM" en la hora del celular
--                        ('' = no se sabe: se usa la hora en que se anotó)
-- transacciones.canal  : cómo salió de la cuenta: 'debito' · 'plin' · ''
-- cuentas.tarjeta_de   : id de la cuenta cuya tarjeta de débito también
--                        tiene a esta ('' = ninguna)
-- ============================================================

ALTER TABLE transacciones ADD COLUMN hora TEXT NOT NULL DEFAULT '';
ALTER TABLE transacciones ADD COLUMN canal TEXT NOT NULL DEFAULT '';
ALTER TABLE cuentas ADD COLUMN tarjeta_de TEXT NOT NULL DEFAULT '';

-- Lo ya anotado desde un aviso: la hora del aviso (Perú, UTC-5), si es del mismo día
UPDATE transacciones SET hora = COALESCE((
    SELECT strftime('%H:%M', a.recibido_en, '-5 hours')
      FROM avisos_vistos v JOIN avisos a ON a.id = v.id
     WHERE v.ref_id = transacciones.id AND v.borrado = 0
       AND strftime('%Y-%m-%d', a.recibido_en, '-5 hours') = transacciones.fecha
     ORDER BY a.recibido_en LIMIT 1), '');
-- Lo que ya decía "Plin" en sus notas
UPDATE transacciones SET canal = 'plin' WHERE cuenta_id <> '' AND lower(notas) LIKE 'plin%';

-- Cada fila cambiada toma su propio número, para que llegue a los celulares
UPDATE transacciones SET rev = (SELECT valor FROM secuencia WHERE id = 1)
    + (SELECT COUNT(*) FROM transacciones t WHERE (t.hora <> '' OR t.canal <> '') AND t.id <= transacciones.id)
 WHERE hora <> '' OR canal <> '';
UPDATE secuencia SET valor = valor + (SELECT COUNT(*) FROM transacciones WHERE hora <> '' OR canal <> '') WHERE id = 1;
