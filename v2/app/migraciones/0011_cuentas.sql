-- ============================================================
-- Cuentas (débito, Yape, Sip, efectivo) y pagos por revisar
--
-- El saldo NO se guarda: es saldo_cent (lo que el dueño escribió) más lo
-- que entró y menos lo que salió desde `desde`. Los bancos no dejan leerlo.
-- El dueño de una cuenta es creado_por: solo esa persona la cambia.
--
-- cuentas.tarjeta        : 1 = tiene tarjeta de débito (tarjeta_nombre, termina…)
-- cuenta_movs            : lo que mueve un saldo sin ser gasto ni ingreso
--   traspaso (de_id → a_id) · ajuste (a_id, con signo: corrige el saldo)
--   negocio (a_id: entró el pago de un cliente de un negocio)
-- transacciones.cuenta_id: de qué cuenta salió o a cuál entró ('' = no se indicó)
-- avisos_vistos          : qué se decidió con cada aviso (id = el del aviso)
-- tarjetas.diseno        : aspecto de la tarjeta ('' = el de `color`)
-- ============================================================

CREATE TABLE IF NOT EXISTS cuentas (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  clase           TEXT NOT NULL CHECK (clase IN ('banco', 'billetera', 'efectivo')),
  banco           TEXT NOT NULL DEFAULT '',
  saldo_cent      INTEGER NOT NULL,
  desde           TEXT NOT NULL,
  abierta_en      TEXT NOT NULL,
  comprobado_en   TEXT NOT NULL,
  tarjeta         INTEGER NOT NULL DEFAULT 0 CHECK (tarjeta IN (0, 1)),
  tarjeta_nombre  TEXT NOT NULL DEFAULT '',
  tarjeta_banco   TEXT NOT NULL DEFAULT '',
  termina         TEXT NOT NULL DEFAULT '',
  diseno          TEXT NOT NULL DEFAULT '',
  archivado       INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0, 1)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cuentas_rev ON cuentas (rev);

CREATE TABLE IF NOT EXISTS cuenta_movs (
  id              TEXT PRIMARY KEY,
  tipo            TEXT NOT NULL CHECK (tipo IN ('traspaso', 'ajuste', 'negocio')),
  fecha           TEXT NOT NULL,
  monto_cent      INTEGER NOT NULL,
  de_id           TEXT NOT NULL DEFAULT '',
  a_id            TEXT NOT NULL DEFAULT '',
  notas           TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cuenta_movs_rev ON cuenta_movs (rev);

CREATE TABLE IF NOT EXISTS avisos_vistos (
  id              TEXT PRIMARY KEY,
  resultado       TEXT NOT NULL,
  ref_id          TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_avisos_vistos_rev ON avisos_vistos (rev);

ALTER TABLE transacciones ADD COLUMN cuenta_id TEXT NOT NULL DEFAULT '';
ALTER TABLE tarjeta_pagos ADD COLUMN cuenta_id TEXT NOT NULL DEFAULT '';
ALTER TABLE tarjetas ADD COLUMN banco TEXT NOT NULL DEFAULT '';
ALTER TABLE tarjetas ADD COLUMN termina TEXT NOT NULL DEFAULT '';
ALTER TABLE tarjetas ADD COLUMN diseno TEXT NOT NULL DEFAULT '';

-- El código de seguridad que trae el aviso de Yape no debe quedar guardado
UPDATE avisos SET texto = trim(substr(texto, 1, instr(texto, 'El cód. de seguridad') - 1))
 WHERE instr(texto, 'El cód. de seguridad') > 0;
