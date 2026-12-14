-- Migración 029 — el club es de la marca y se usa en varios locales: registrar EN QUÉ LOCAL se hizo cada
-- sello o canje.
--
-- Aditiva y segura: dos columnas nuevas, sin tocar ni borrar nada. Lo que ya existe queda con local_id NULL
-- (se muestra como "sin local asignado"). Se puede correr dos veces sin problema.
--
-- OJO, a propósito NO hay clave foránea hacia comercios: el libro de puntos bloquea los UPDATE con un
-- trigger, y una FK "ON DELETE SET NULL" haría un UPDATE al borrar un local y fallaría. Es solo una etiqueta.
--
-- El código funciona con o sin esta migración: sin ella, los sellos y canjes se registran igual, solo que
-- sin el local (y el panel avisa que falta correrla).

ALTER TABLE movimientos_puntos ADD COLUMN IF NOT EXISTS local_id TEXT;
ALTER TABLE canjes             ADD COLUMN IF NOT EXISTS local_id TEXT;

CREATE INDEX IF NOT EXISTS idx_movimientos_local ON movimientos_puntos (local_id, creado_en) WHERE local_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_canjes_local      ON canjes (local_id, validado_en)          WHERE local_id IS NOT NULL;
