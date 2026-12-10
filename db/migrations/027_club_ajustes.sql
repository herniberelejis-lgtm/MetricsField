-- Loyalty — 027: ajustes del club que elige la dueña o el dueño desde el portal.
-- Aditiva y repetible (IF NOT EXISTS). No toca ningún dato existente.
--
-- Qué guarda (una fila por local; sin fila = todo apagado):
--  * aviso_sello: después de cada sello, un aviso en la tarjeta de Google ("Te faltan 3 para tu café").
--    En Apple el aviso sale siempre (el pase ya lo trae).
--  * aviso_extranamos: los lunes a las 9, un aviso "te extrañamos" a los socios que no vienen hace más de
--    30 días y aceptaron promociones. Además necesita LOYALTY_AVISOS_HABILITADOS=true.
--  * campania_codigo / campania_sellos: el link de campaña (/l/<local>?c=<codigo>) que regala sellos
--    extra al registrarse desde un anuncio. Sin código, no hay campaña.
--
-- Sin esta migración el club anda igual: todo esto queda apagado y el portal avisa al guardar.

CREATE TABLE IF NOT EXISTS club_ajustes (
  comercio_id      TEXT PRIMARY KEY REFERENCES comercios(id) ON DELETE CASCADE,
  aviso_sello      BOOLEAN NOT NULL DEFAULT FALSE,
  aviso_extranamos BOOLEAN NOT NULL DEFAULT FALSE,
  campania_codigo  TEXT CHECK (campania_codigo IS NULL OR campania_codigo ~ '^[a-z0-9-]{2,30}$'),
  campania_sellos  INTEGER NOT NULL DEFAULT 0 CHECK (campania_sellos BETWEEN 0 AND 11),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
