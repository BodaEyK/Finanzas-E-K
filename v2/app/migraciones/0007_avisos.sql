-- ============================================================
-- Avisos de pago capturados por la app Android (etapa de aprendizaje)
--
-- El celular guarda el texto de los avisos de las apps de pago elegidas
-- (Yape, BCP, Interbank, Sip…) y los sube aquí. Por ahora solo sirven
-- para ver cómo escribe cada app sus avisos; todavía no crean gastos.
-- id lo genera el celular: si el mismo aviso llega dos veces, se ignora.
-- ============================================================

CREATE TABLE IF NOT EXISTS avisos (
  id           TEXT PRIMARY KEY,
  app          TEXT NOT NULL,              -- paquete Android, ej. com.bcp.innovacxion.yapeapp
  titulo       TEXT NOT NULL DEFAULT '',
  texto        TEXT NOT NULL DEFAULT '',
  recibido_en  TEXT NOT NULL,              -- cuándo llegó el aviso al celular (ISO, UTC)
  usuario      TEXT NOT NULL,              -- correo de quien lo subió
  creado_en    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_avisos_recibido ON avisos (recibido_en);
