-- ============================================================
-- Tarjeta de crédito como forma de pagar (no como gasto)
--
-- La compra es el gasto, con su categoría (transacciones.tarjeta_id).
-- Pagar la tarjeta solo baja la deuda: va en tarjeta_pagos, NO es un
-- movimiento, así nunca se cuenta dos veces.
--
-- tarjetas.desde        : primera compra que se anota una por una
-- tarjeta_pagos.ciclo   : mes en que se paga (AAAA-MM)
-- tarjeta_pagos.dolares_cent : SOLES pagados por las compras en dólares
-- tarjeta_pagos.ajuste_cent  : lo pagado de más (+) o de menos (−) frente a
--                         lo anotado (tipo de cambio, cargos). ajuste_id es
--                         el movimiento que lo registra.
-- recurrentes           : cobros que se repiten cada mes en la tarjeta
-- transacciones.usd_cent: monto original en dólares (0 = fue en soles)
-- ============================================================

CREATE TABLE IF NOT EXISTS tarjetas (
  id              TEXT PRIMARY KEY,
  nombre          TEXT NOT NULL,
  linea_cent      INTEGER NOT NULL CHECK (linea_cent >= 0),
  dia_cierre      INTEGER NOT NULL CHECK (dia_cierre BETWEEN 1 AND 31),
  dia_pago        INTEGER NOT NULL CHECK (dia_pago BETWEEN 1 AND 31),
  desde           TEXT NOT NULL,
  notas           TEXT NOT NULL DEFAULT '',
  color           TEXT NOT NULL DEFAULT 'verde' CHECK (color IN ('verde', 'terracota', 'noche', 'grafito')),
  archivado       INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0, 1)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tarjetas_rev ON tarjetas (rev);

CREATE TABLE IF NOT EXISTS tarjeta_pagos (
  id              TEXT PRIMARY KEY,
  tarjeta_id      TEXT NOT NULL,
  ciclo           TEXT NOT NULL,
  fecha           TEXT NOT NULL,
  soles_cent      INTEGER NOT NULL CHECK (soles_cent >= 0),
  dolares_cent    INTEGER NOT NULL CHECK (dolares_cent >= 0),
  usd_cent        INTEGER NOT NULL DEFAULT 0 CHECK (usd_cent >= 0),
  ajuste_cent     INTEGER NOT NULL DEFAULT 0,
  ajuste_id       TEXT NOT NULL DEFAULT '',
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tarjeta_pagos_rev ON tarjeta_pagos (rev);

CREATE TABLE IF NOT EXISTS recurrentes (
  id              TEXT PRIMARY KEY,
  tarjeta_id      TEXT NOT NULL,
  nombre          TEXT NOT NULL,
  categoria       TEXT NOT NULL,
  dia             INTEGER NOT NULL CHECK (dia BETWEEN 1 AND 31),
  monto_cent      INTEGER NOT NULL CHECK (monto_cent >= 0),
  usd_cent        INTEGER NOT NULL DEFAULT 0 CHECK (usd_cent >= 0),
  varia           INTEGER NOT NULL DEFAULT 0 CHECK (varia IN (0, 1)),
  desde           TEXT NOT NULL,
  archivado       INTEGER NOT NULL DEFAULT 0 CHECK (archivado IN (0, 1)),
  borrado         INTEGER NOT NULL DEFAULT 0 CHECK (borrado IN (0, 1)),
  creado_por      TEXT,
  creado_en       TEXT NOT NULL,
  actualizado_en  TEXT NOT NULL,
  modificado_por  TEXT,
  rev             INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recurrentes_rev ON recurrentes (rev);

ALTER TABLE transacciones ADD COLUMN tarjeta_id TEXT NOT NULL DEFAULT '';
ALTER TABLE transacciones ADD COLUMN usd_cent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transacciones ADD COLUMN usado_por TEXT NOT NULL DEFAULT '';
ALTER TABLE transacciones ADD COLUMN recurrente_id TEXT NOT NULL DEFAULT '';
