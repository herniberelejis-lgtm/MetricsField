-- Loyalty — 025: actualización automática del pase de Apple Wallet.
-- Aditiva y repetible (IF NOT EXISTS). No toca ningún dato existente.
--
-- Apple avisa a este servidor qué celulares tienen cada pase (registro) y
-- nosotros les mandamos un aviso silencioso cuando cambia el saldo o el
-- diseño; el celular vuelve a pedir el pase y se actualiza solo.

-- Un celular (la "biblioteca de pases" de Apple) y su token de push.
CREATE TABLE IF NOT EXISTS apple_dispositivos (
  dispositivo_id  TEXT PRIMARY KEY,
  push_token      TEXT NOT NULL,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Qué tarjetas (membresías) tiene guardadas cada celular. Si se borra la
-- membresía o el celular, el registro se va con ellos.
CREATE TABLE IF NOT EXISTS apple_registros (
  dispositivo_id  TEXT NOT NULL REFERENCES apple_dispositivos(dispositivo_id) ON DELETE CASCADE,
  membresia_id    TEXT NOT NULL REFERENCES membresias(id) ON DELETE CASCADE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (dispositivo_id, membresia_id)
);
CREATE INDEX IF NOT EXISTS idx_apple_registros_membresia ON apple_registros(membresia_id);

-- Marca de "última modificación" del pase. Sube cuando cambia el saldo o el
-- diseño; Apple la usa para saber si tiene que pedir el pase de nuevo.
ALTER TABLE membresias ADD COLUMN IF NOT EXISTS apple_actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now();
