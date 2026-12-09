-- Menú y links: una página pública por comercio (/p/<comercio>) con botones y carta editable.
-- Aditiva y se puede correr dos veces. Ningún comercio la tiene hasta que el equipo se la contrata
-- (tiene_pagina DEFAULT FALSE), así que no cambia nada de lo que ven los clientes de hoy.

ALTER TABLE comercios ADD COLUMN IF NOT EXISTS tiene_pagina BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS paginas (
  comercio_id     TEXT PRIMARY KEY REFERENCES comercios(id) ON DELETE CASCADE,
  titulo          TEXT NOT NULL DEFAULT '' CHECK (length(titulo) <= 45),
  subtitulo       TEXT NOT NULL DEFAULT '' CHECK (length(subtitulo) <= 90),
  descripcion     TEXT NOT NULL DEFAULT '' CHECK (length(descripcion) <= 180),
  tema            TEXT NOT NULL DEFAULT 'claro' CHECK (tema IN ('claro', 'oscuro')),
  color           TEXT NOT NULL DEFAULT '#1F4E80' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  publicada_en    TIMESTAMPTZ,                       -- NULL = borrador, no se ve en público
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pagina_links (
  id           TEXT PRIMARY KEY,
  comercio_id  TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  etiqueta     TEXT NOT NULL CHECK (length(etiqueta) BETWEEN 1 AND 60),
  subtitulo    TEXT NOT NULL DEFAULT '' CHECK (length(subtitulo) <= 90),
  categoria    TEXT NOT NULL DEFAULT 'otro'
               CHECK (categoria IN ('menu', 'whatsapp', 'maps', 'reservas', 'resenas', 'instagram', 'tienda', 'otro')),
  url          TEXT NOT NULL CHECK (url ~ '^https://[^/\\ ]' AND length(url) <= 500),   -- solo https
  posicion     INTEGER NOT NULL DEFAULT 0,
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pagina_links_comercio ON pagina_links(comercio_id, posicion);

CREATE TABLE IF NOT EXISTS carta_secciones (
  id           TEXT PRIMARY KEY,
  comercio_id  TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  nombre       TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 45),
  posicion     INTEGER NOT NULL DEFAULT 0,
  activa       BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_carta_secciones_comercio ON carta_secciones(comercio_id, posicion);

CREATE TABLE IF NOT EXISTS carta_items (
  id           TEXT PRIMARY KEY,
  seccion_id   TEXT NOT NULL REFERENCES carta_secciones(id) ON DELETE CASCADE,
  comercio_id  TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  nombre       TEXT NOT NULL CHECK (length(nombre) BETWEEN 1 AND 60),
  descripcion  TEXT NOT NULL DEFAULT '' CHECK (length(descripcion) <= 180),
  precio       INTEGER CHECK (precio IS NULL OR precio BETWEEN 0 AND 10000000),   -- pesos enteros; NULL = "Consultar"
  disponible   BOOLEAN NOT NULL DEFAULT TRUE,
  posicion     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_carta_items_seccion ON carta_items(seccion_id, posicion);
CREATE INDEX IF NOT EXISTS idx_carta_items_comercio ON carta_items(comercio_id);

-- Visitas y clics. Sin datos personales: la sesión es un código al azar que vence a los 30 minutos.
-- link_id sin clave foránea a propósito: si se borra un botón, sus clics quedan como histórico.
CREATE TABLE IF NOT EXISTS eventos_pagina (
  id           BIGSERIAL PRIMARY KEY,
  comercio_id  TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  tipo         TEXT NOT NULL CHECK (tipo IN ('vista', 'clic')),
  link_id      TEXT,
  origen       TEXT NOT NULL DEFAULT 'directo',
  sesion       TEXT,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eventos_pagina_comercio_fecha ON eventos_pagina(comercio_id, creado_en);
