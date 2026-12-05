-- Inicio de sesión propio: cuentas, sesiones e intentos fallidos.

CREATE TABLE IF NOT EXISTS usuarios (
  email        TEXT PRIMARY KEY,           -- en minúsculas
  nombre       TEXT NOT NULL,
  hash         TEXT NOT NULL,              -- PBKDF2-SHA256, base64
  sal          TEXT NOT NULL,              -- base64, única por usuario
  iteraciones  INTEGER NOT NULL,
  creado_en    TEXT NOT NULL,
  cambiado_en  TEXT NOT NULL
);

-- Se guarda el hash del token, nunca el token: si alguien lee la base,
-- no puede usar las sesiones.
CREATE TABLE IF NOT EXISTS sesiones (
  token_hash   TEXT PRIMARY KEY,
  email        TEXT NOT NULL REFERENCES usuarios(email) ON DELETE CASCADE,
  creada_en    TEXT NOT NULL,
  expira_en    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sesiones_email ON sesiones (email);

-- Intentos fallidos (por correo y por IP) para frenar a quien adivina
CREATE TABLE IF NOT EXISTS intentos_fallidos (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  clave  TEXT NOT NULL,                    -- 'email:...' o 'ip:...'
  en     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intentos_clave_en ON intentos_fallidos (clave, en);

-- Quién hizo el último cambio de cada registro (lo pone el servidor)
ALTER TABLE registros ADD COLUMN modificado_por TEXT;
