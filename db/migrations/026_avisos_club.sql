-- Loyalty — 026: avisos del club (promos y novedades del dueño a sus socios por la Wallet).
-- Aditiva y repetible (IF NOT EXISTS). No toca ningún dato existente.
--
-- Qué guarda:
--  * avisos_club: cada aviso que mandó un local (qué dijo, a qué segmento, cuántos recibieron).
--  * avisos_envios: a quién llegó cada uno. Sirve para los topes por socio, para saber qué aviso
--    muestra el pase de cada uno y para borrarse junto con el socio (ON DELETE CASCADE).
--
-- Mandar avisos sigue apagado hasta que se cargue LOYALTY_AVISOS_HABILITADOS=true.

CREATE TABLE IF NOT EXISTS avisos_club (
  id             TEXT PRIMARY KEY,
  comercio_id    TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  texto          TEXT NOT NULL,
  segmento       TEXT NOT NULL,
  creado_por     TEXT NOT NULL DEFAULT '',
  destinatarios  INTEGER NOT NULL DEFAULT 0,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  vence_en       TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_avisos_club_comercio ON avisos_club(comercio_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS avisos_envios (
  aviso_id     TEXT NOT NULL REFERENCES avisos_club(id) ON DELETE CASCADE,
  membresia_id TEXT NOT NULL REFERENCES membresias(id) ON DELETE CASCADE,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (aviso_id, membresia_id)
);
CREATE INDEX IF NOT EXISTS idx_avisos_envios_membresia ON avisos_envios(membresia_id, creado_en DESC);
