-- Esquema de Taply. Postgres puro (sin ORM) — pensado para correr igual
-- en local y en Neon (producción). Todas las tablas usan CREATE TABLE IF
-- NOT EXISTS: correr este archivo de nuevo no rompe nada.

CREATE TABLE IF NOT EXISTS comercios (
  id                 TEXT PRIMARY KEY,              -- slug, ej: "barberia-guemes"
  codigo_acceso      TEXT UNIQUE NOT NULL,           -- código privado del portal del cliente
  nombre             TEXT NOT NULL,
  rubro              TEXT NOT NULL,
  zona               TEXT NOT NULL,
  plan               TEXT NOT NULL,                  -- 'Base' | 'Premium'
  estado             TEXT NOT NULL,                  -- 'prospecto' | 'activo' | 'pausado' | 'baja'
  contacto           TEXT NOT NULL DEFAULT '',
  google_review_url  TEXT NOT NULL DEFAULT '',
  busqueda_clave     TEXT NOT NULL DEFAULT '',
  fee                NUMERIC NOT NULL DEFAULT 0,
  tono_marca         TEXT NOT NULL DEFAULT 'cercano', -- usado por el generador de respuestas
  fecha_alta         DATE NOT NULL DEFAULT CURRENT_DATE,
  google_place_id    TEXT NOT NULL DEFAULT '',        -- para sincronizar rating/reseñas por Places API
  google_location    TEXT NOT NULL DEFAULT '',        -- ficha en Business Profile ("accounts/…/locations/…"), se vincula sola
  rating_google       NUMERIC,                        -- último rating traído automáticamente
  resenas_google      INTEGER,                        -- último total de reseñas traído automáticamente
  google_sync_en      TIMESTAMPTZ,                     -- cuándo se sincronizó por última vez
  google_refresh_token TEXT NOT NULL DEFAULT '',       -- OAuth propio del cliente (Business Profile), no de la agencia
  google_conectado_en  TIMESTAMPTZ,                    -- cuándo autorizó su cuenta de Google — sirve para el aviso de reconexión semanal (app en modo Testing)
  auto_responder_positivas BOOLEAN NOT NULL DEFAULT TRUE, -- responder solas las reseñas positivas (requiere Reviews API aprobada — ver GOOGLE_REVIEWS_API_ENABLED)
  auto_responder_umbral    INTEGER NOT NULL DEFAULT 4 CHECK (auto_responder_umbral IN (4, 5)), -- a partir de cuántas estrellas se responde sola
  resenas_sync_en          TIMESTAMPTZ,                -- última sincronización de reseñas vía Google Reviews API
  email_notificaciones     TEXT NOT NULL DEFAULT '',   -- a dónde mandar la alerta de reseña mala y el resumen mensual; vacío = no se manda nada
  tiene_loyalty            BOOLEAN NOT NULL DEFAULT FALSE, -- entitlement del módulo Loyalty — un comercio puede ser Reviews-only, Loyalty-only o pack
  tiene_resenas            BOOLEAN NOT NULL DEFAULT TRUE,  -- servicio de reseñas (migración 022): con tiene_loyalty define si es solo reseñas, solo club o los dos
  tiene_pagina             BOOLEAN NOT NULL DEFAULT FALSE, -- servicio "Menú y links" (migración 023)
  lat                      NUMERIC,                    -- para el control de geolocalización blanda de Loyalty (ver eventos_loyalty)
  lng                      NUMERIC,
  -- Multi-sucursal: NULL = esta fila es una cuenta (comportamiento de
  -- siempre, un solo local). No NULL = esta fila es una sucursal que
  -- cuelga de la cuenta apuntada — codigo_acceso/plan/fee/contacto/
  -- tono_marca/email_notificaciones/auto_responder_* de una sucursal se
  -- ignoran: siempre se leen de la fila raíz vía resolverCuenta() en
  -- lib/db.ts. Todo lo demás (Google Place ID, rating, links, reseñas,
  -- checklist, competidores) vive por fila = por local, sin cambios.
  comercio_padre_id        TEXT REFERENCES comercios(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_comercios_padre ON comercios(comercio_padre_id);

-- Ajustes de la agencia (clave/valor). Uso general para configuración suelta.
CREATE TABLE IF NOT EXISTS ajustes (
  clave           TEXT PRIMARY KEY,
  valor           TEXT NOT NULL,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cuentas de Google admitidas para entrar al panel interno (allowlist del
-- equipo). El login con contraseña sigue funcionando como respaldo, pero
-- solo el login con Google deja identificada a la persona en `auditoria`.
CREATE TABLE IF NOT EXISTS admins (
  email       TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL DEFAULT '',
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cuentas de Google admitidas para entrar al PORTAL de un comercio (allowlist
-- por cliente, no del equipo — ver `admins`). Siempre contra la cuenta raíz
-- (comercio_id nunca es una sucursal, igual que codigo_acceso). Un comercio
-- sin ninguna fila acá sigue abriendo su portal solo con el código, como
-- siempre: el login con Google se activa recién cuando se carga el primer
-- email, así no se traba de golpe a los clientes activos.
CREATE TABLE IF NOT EXISTS portal_usuarios (
  comercio_id  TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  nombre       TEXT NOT NULL DEFAULT '',
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 'dueno' ve todo; 'empleado' solo opera la Caja (migración 021).
  rol          TEXT NOT NULL DEFAULT 'dueno' CHECK (rol IN ('dueno', 'empleado')),
  PRIMARY KEY (comercio_id, email)
);

-- Registro de acciones del equipo dentro del panel — qué se hizo y quién
-- (si entró con Google; si entró con la contraseña compartida queda como
-- "equipo (sin identificar)").
CREATE TABLE IF NOT EXISTS auditoria (
  id           BIGSERIAL PRIMARY KEY,
  admin_email  TEXT NOT NULL DEFAULT '',
  accion       TEXT NOT NULL,
  detalle      TEXT NOT NULL DEFAULT '',
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auditoria_fecha ON auditoria(creado_en DESC);

CREATE TABLE IF NOT EXISTS metricas_mensuales (
  comercio_id      TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  mes              TEXT NOT NULL,                    -- 'YYYY-MM'
  resenas_nuevas   INTEGER NOT NULL DEFAULT 0,
  resenas_total    INTEGER NOT NULL DEFAULT 0,
  rating_promedio  NUMERIC NOT NULL DEFAULT 0,
  visitas_perfil   INTEGER NOT NULL DEFAULT 0,
  llamadas         INTEGER NOT NULL DEFAULT 0,
  clics_como_llegar INTEGER NOT NULL DEFAULT 0,
  citas_chatgpt    INTEGER,
  citas_copilot    INTEGER,
  citas_perplexity INTEGER,
  PRIMARY KEY (comercio_id, mes)
);

-- Métricas de Google Business Profile día por día (migración 017). El sync
-- las trae con hasta 18 meses de historia la primera vez; metricas_mensuales
-- sigue siendo la suma del mes en curso.
CREATE TABLE IF NOT EXISTS metricas_diarias (
  comercio_id          TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  fecha                DATE NOT NULL,                 -- día en la zona horaria de la ficha
  impresiones_maps     INTEGER NOT NULL DEFAULT 0,    -- vistas del perfil en Maps (compu + celular)
  impresiones_busqueda INTEGER NOT NULL DEFAULT 0,    -- vistas del perfil en la Búsqueda (compu + celular)
  llamadas             INTEGER NOT NULL DEFAULT 0,
  como_llegar          INTEGER NOT NULL DEFAULT 0,
  clics_web            INTEGER NOT NULL DEFAULT 0,
  conversaciones       INTEGER NOT NULL DEFAULT 0,
  reservas             INTEGER NOT NULL DEFAULT 0,
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comercio_id, fecha)
);

-- Palabras con las que encontraron la ficha en Google, por mes (migración 017).
CREATE TABLE IF NOT EXISTS busquedas_mensuales (
  comercio_id  TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  mes          TEXT NOT NULL,                         -- 'YYYY-MM'
  palabra      TEXT NOT NULL,
  impresiones  INTEGER,                               -- NULL cuando Google solo informa "menos de <umbral>"
  umbral       INTEGER,                               -- el "menos de N" de Google; NULL si hay número exacto
  PRIMARY KEY (comercio_id, mes, palabra)
);
CREATE INDEX IF NOT EXISTS idx_busquedas_comercio_mes ON busquedas_mensuales(comercio_id, mes);

CREATE TABLE IF NOT EXISTS ventas_nfc (
  id                SERIAL PRIMARY KEY,
  comercio_id       TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  formato           TEXT NOT NULL,                   -- 'Sticker' | 'Tarjeta PVC' | 'Standee' | 'Pack completo'
  cantidad          INTEGER NOT NULL DEFAULT 1,
  precio_unitario   NUMERIC NOT NULL DEFAULT 0,
  fecha             DATE NOT NULL DEFAULT CURRENT_DATE
);
CREATE INDEX IF NOT EXISTS idx_ventas_nfc_comercio ON ventas_nfc(comercio_id);

-- El gestor de links: la URL corta que el comercio nunca cambia
-- (taply.app/t/<slug>) pero cuyo destino se administra desde el panel.
-- comercio_id puede ser NULL: son piezas de hardware pre-generadas en lote
-- (impresas antes de saber a qué cliente van) que todavía esperan en el
-- inventario para asignarse — ver "Hardware" en el panel.
CREATE TABLE IF NOT EXISTS links_nfc (
  id           TEXT PRIMARY KEY,                     -- slug corto, único global: /t/<id> — FIJO una vez impreso
  comercio_id  TEXT REFERENCES comercios(id) ON DELETE SET NULL,
  etiqueta     TEXT NOT NULL DEFAULT '',               -- "mostrador", "mesa 4"... vacío mientras está libre
  tipo         TEXT NOT NULL DEFAULT 'nfc',            -- 'nfc'|'qr'|'ambos' — qué soporte físico es
  lote         TEXT NOT NULL DEFAULT '',                -- identifica la tanda de fabricación/pedido
  destino      TEXT NOT NULL DEFAULT 'resena',         -- 'resena'|'menu'|'instagram'|'promo'|'url_custom' — etiqueta descriptiva, no condiciona el redirect (ver url_destino)
  url_destino  TEXT,                                   -- si tiene valor, el cartel manda SIEMPRE ahí (sin importar destino); vacío = manda a la reseña de Google del comercio
  activo       BOOLEAN NOT NULL DEFAULT TRUE,
  autogestionado BOOLEAN NOT NULL DEFAULT FALSE,        -- true = el propio comprador la activó (canal Mercado Libre, sin comercio_id)
  nombre_negocio TEXT NOT NULL DEFAULT '',              -- solo para piezas autogestionadas: nombre elegido por el comprador
  pin_hash     TEXT,                                    -- solo para piezas autogestionadas: PIN de edición (scrypt, ver lib/pin.ts)
  pin_salt     TEXT,
  nombre_empleado TEXT NOT NULL DEFAULT '',              -- tarjeta personal de un empleado (ej. "Juan Pérez"); vacío = tarjeta de mostrador/mesa. Se usa para buscar menciones en el texto de las reseñas — ver lib/empleados.ts
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_links_nfc_comercio ON links_nfc(comercio_id);

-- Activación de piezas autogestionadas (migración 019): el lugar de Google
-- elegido y, solo si el comprador lo pide en la activación, un contacto para
-- el aviso semanal gratis. Ver db/migrations/019_onboarding_autogestion.sql.
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS google_place_id        TEXT;
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS contacto_email         TEXT NOT NULL DEFAULT '';
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS contacto_whatsapp      TEXT NOT NULL DEFAULT '';
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS novedades_aceptadas_en TIMESTAMPTZ;
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS novedades_baja_en      TIMESTAMPTZ;
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS activado_en            TIMESTAMPTZ;
-- 020: cuenta de Google que maneja la pieza (Mis piezas, ver lib/cuenta-piezas.ts).
ALTER TABLE links_nfc ADD COLUMN IF NOT EXISTS duenio_email TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS links_nfc_duenio_email_idx ON links_nfc (lower(duenio_email)) WHERE duenio_email <> '';

-- Cada tap registrado (solo inserción, nunca se edita).
CREATE TABLE IF NOT EXISTS taps (
  id          BIGSERIAL PRIMARY KEY,
  link_id     TEXT NOT NULL REFERENCES links_nfc(id) ON DELETE CASCADE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS idx_taps_link_fecha ON taps(link_id, creado_en);

-- Tabla histórica: pertenecía al "star-gate" (desvío de 1-3★ a un
-- formulario privado), eliminado del producto. El código ya no lee ni
-- escribe acá — se conserva solo por los datos ya guardados. No borrar
-- sin decisión explícita del dueño (implica DROP con pérdida de datos).
-- La tabla `feedback` guardaba los reclamos privados de quien puntuaba 1-3★
-- cuando existía el star-gate. Esa función se eliminó del producto (es
-- "review gating", Google lo penaliza) y ninguna línea de código la lee ni
-- la escribe. No se declara más acá: una base nueva no debe crearla.
-- Para sacarla de una base existente ver db/migrations/010_limpieza_base.sql,
-- que primero te dice si tiene reclamos históricos para exportar.

-- CRM de reseñas (las que el fundador carga a mano mientras no haya API
-- oficial de Google Business Profile).
CREATE TABLE IF NOT EXISTS resenas (
  id                    SERIAL PRIMARY KEY,
  comercio_id           TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  autor                 TEXT NOT NULL,
  estrellas             INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  texto                 TEXT NOT NULL DEFAULT '',
  plataforma            TEXT NOT NULL DEFAULT 'google', -- 'google'|'otra'
  estado                TEXT NOT NULL DEFAULT 'nueva',   -- 'nueva'|'respondida'|'escalada'|'resuelta'
  respuesta_sugerida    TEXT,
  respuesta_publicada   BOOLEAN NOT NULL DEFAULT FALSE,
  responsable           TEXT,
  notas                 TEXT NOT NULL DEFAULT '',
  fecha                 DATE NOT NULL DEFAULT CURRENT_DATE,
  origen_google_id           TEXT,                     -- resource name en Google ("accounts/…/locations/…/reviews/…"), NULL si se cargó a mano
  publicada_automaticamente  BOOLEAN NOT NULL DEFAULT FALSE, -- true si la respondió sola el sync (reseña positiva + automatización activa)
  creado_en                  TIMESTAMPTZ               -- hora exacta si se conoce (Google o cargada a mano) — NULL en reseñas viejas, solo había DATE
);

-- Único solo entre las reseñas que vienen de Google — evita duplicar si el
-- sync corre dos veces. Las cargadas a mano en el CRM quedan con NULL.
CREATE UNIQUE INDEX IF NOT EXISTS resenas_origen_google_id_idx
  ON resenas (origen_google_id)
  WHERE origen_google_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_resenas_comercio ON resenas(comercio_id, fecha DESC);

-- Audit GEO: registro manual asistido de si la IA recomienda al comercio.
CREATE TABLE IF NOT EXISTS audits_geo (
  id                       SERIAL PRIMARY KEY,
  comercio_id              TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  fecha                    DATE NOT NULL DEFAULT CURRENT_DATE,
  pregunta                 TEXT NOT NULL,
  plataforma               TEXT NOT NULL,               -- 'ChatGPT'|'Claude'|'Perplexity'|'Gemini'|'Otra'
  aparece                  BOOLEAN NOT NULL,
  competidores_mencionados TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_audits_geo_comercio ON audits_geo(comercio_id, fecha DESC);

-- Checklist SEO: un ítem estandarizado por fila. hecho=false hasta marcarlo.
CREATE TABLE IF NOT EXISTS checklist_seo (
  comercio_id     TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  item_key        TEXT NOT NULL,
  hecho           BOOLEAN NOT NULL DEFAULT FALSE,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comercio_id, item_key)
);

-- Competidores cargados a mano (rating/reseñas actualizados manualmente
-- cada semana, o vía Google Places API si hay key configurada).
CREATE TABLE IF NOT EXISTS competidores (
  id               SERIAL PRIMARY KEY,
  comercio_id      TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  nombre           TEXT NOT NULL,
  rating           NUMERIC,
  total_resenas    INTEGER,
  google_place_id  TEXT,
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_competidores_comercio ON competidores(comercio_id);

-- Ubicación para el mapa de la zona (migración 018). Sale de Google Places,
-- que deja guardarla hasta 30 días: ver lib/db/ubicaciones.ts.
ALTER TABLE comercios    ADD COLUMN IF NOT EXISTS lat          DOUBLE PRECISION;
ALTER TABLE comercios    ADD COLUMN IF NOT EXISTS lng          DOUBLE PRECISION;
ALTER TABLE comercios    ADD COLUMN IF NOT EXISTS ubicacion_en TIMESTAMPTZ;
ALTER TABLE competidores ADD COLUMN IF NOT EXISTS lat          DOUBLE PRECISION;
ALTER TABLE competidores ADD COLUMN IF NOT EXISTS lng          DOUBLE PRECISION;
ALTER TABLE competidores ADD COLUMN IF NOT EXISTS ubicacion_en TIMESTAMPTZ;

-- Foto mensual de cada competidor: su rating y total de reseñas "al corte"
-- de cada mes. El snapshot del mes en curso se va pisando (upsert) en cada
-- sincronización; cuando el mes cambia, la fila del mes anterior queda
-- congelada con su último valor. Así se arma el benchmarking histórico sin
-- depender de que alguien anote nada a mano cada 30 días.
CREATE TABLE IF NOT EXISTS competidores_snapshots (
  competidor_id  INTEGER NOT NULL REFERENCES competidores(id) ON DELETE CASCADE,
  comercio_id    TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  nombre         TEXT NOT NULL,                    -- denormalizado para mostrar aunque cambie
  mes            TEXT NOT NULL,                    -- 'YYYY-MM'
  rating         NUMERIC,
  total_resenas  INTEGER,
  capturado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (competidor_id, mes)
);
CREATE INDEX IF NOT EXISTS idx_comp_snap_comercio ON competidores_snapshots(comercio_id, mes);

-- Logo del comercio, para la miniatura de WhatsApp de /t/[slug]. Tabla
-- aparte (no columna en `comercios`) para que ningún SELECT * existente
-- empiece a traer bytes de imagen sin necesitarlos.
CREATE TABLE IF NOT EXISTS comercio_logos (
  comercio_id    TEXT PRIMARY KEY REFERENCES comercios(id) ON DELETE CASCADE,
  datos          BYTEA NOT NULL,
  content_type   TEXT NOT NULL,
  -- Miniatura de WhatsApp ya compuesta (logo + texto, 1200×630), calculada
  -- una sola vez al subir el logo — nunca al vuelo en cada visita del bot
  -- de preview, que resultó demasiado lento. NULL si la composición falló
  -- al subir (queda sirviendo la genérica hasta que se reintente).
  miniatura      BYTEA,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Las tablas `cobros` (cobranza/finanzas) y `prospectos` (pipeline de venta)
-- se eliminaron del producto — panel simplificado a las métricas clave de la
-- cartera. No se declaran acá: una base nueva no debe crearlas.
--
-- Si siguen existiendo en una base vieja, db/migrations/010_limpieza_base.sql
-- las detecta, te dice cuántas filas tienen y trae los DROP comentados con el
-- comando de export al lado. Ojo con `prospectos`: si tiene datos es pipeline
-- de venta real, exportalo antes de borrar nada.

-- ============================================================
-- Loyalty — módulo aditivo detrás de LOYALTY_ENABLED. Si se revierte,
-- Reviews queda exactamente igual. Ver db/migrations/012_loyalty_fundaciones.sql
-- para el detalle de cada decisión (por qué append-only, por qué ip_hash
-- y no IP, por qué clientes_finales es global y no por comercio, etc.).
-- ============================================================

CREATE TABLE IF NOT EXISTS clientes_finales (
  id             TEXT PRIMARY KEY,
  telefono       TEXT UNIQUE NOT NULL,
  nombre         TEXT NOT NULL DEFAULT '',
  email          TEXT NOT NULL DEFAULT '',
  cookie_sesion  TEXT UNIQUE,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS consentimientos (
  id                BIGSERIAL PRIMARY KEY,
  cliente_final_id  TEXT NOT NULL REFERENCES clientes_finales(id) ON DELETE CASCADE,
  comercio_id       TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  version           TEXT NOT NULL,
  datos             BOOLEAN NOT NULL DEFAULT FALSE,
  marketing         BOOLEAN NOT NULL DEFAULT FALSE,
  wallet            BOOLEAN NOT NULL DEFAULT FALSE,
  creado_en         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_consentimientos_cliente ON consentimientos(cliente_final_id, comercio_id);

CREATE TABLE IF NOT EXISTS programas_loyalty (
  comercio_id          TEXT PRIMARY KEY REFERENCES comercios(id) ON DELETE CASCADE,
  google_class_id      TEXT NOT NULL DEFAULT '',
  apple_pass_type_id   TEXT NOT NULL DEFAULT '',
  puntos_bienvenida    INTEGER NOT NULL DEFAULT 100,
  puntos_por_visita    INTEGER NOT NULL DEFAULT 10,   -- máx. una visita cada 20 h por persona y comercio
  activo               BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en            TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  color_marca          TEXT NOT NULL DEFAULT '#10131a',  -- migración 017: color de la tarjeta (#rrggbb)
  icono_sello          TEXT NOT NULL DEFAULT '⭐'        -- migración 017: id del sello (o un emoji viejo, que el código entiende)
);

CREATE TABLE IF NOT EXISTS membresias (
  id                    TEXT PRIMARY KEY,
  cliente_final_id      TEXT NOT NULL REFERENCES clientes_finales(id) ON DELETE CASCADE,
  comercio_id           TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  google_object_id      TEXT NOT NULL DEFAULT '',
  apple_serial_number   TEXT NOT NULL DEFAULT '',
  estado_google         TEXT NOT NULL DEFAULT 'pendiente',
  estado_apple          TEXT NOT NULL DEFAULT 'pendiente',
  creado_en             TIMESTAMPTZ NOT NULL DEFAULT now(),
  apple_actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now(),  -- migración 025: última modificación del pase de Apple
  UNIQUE (cliente_final_id, comercio_id)
);
CREATE INDEX IF NOT EXISTS idx_membresias_comercio ON membresias(comercio_id);

-- Migración 025: actualización automática del pase de Apple Wallet. Apple
-- registra acá qué celulares tienen cada pase para poder avisarles cuando
-- cambia el saldo o el diseño.
CREATE TABLE IF NOT EXISTS apple_dispositivos (
  dispositivo_id  TEXT PRIMARY KEY,
  push_token      TEXT NOT NULL,
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS apple_registros (
  dispositivo_id  TEXT NOT NULL REFERENCES apple_dispositivos(dispositivo_id) ON DELETE CASCADE,
  membresia_id    TEXT NOT NULL REFERENCES membresias(id) ON DELETE CASCADE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (dispositivo_id, membresia_id)
);
CREATE INDEX IF NOT EXISTS idx_apple_registros_membresia ON apple_registros(membresia_id);

CREATE TABLE IF NOT EXISTS misiones (
  id            TEXT PRIMARY KEY,
  comercio_id   TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL,
  puntos        INTEGER NOT NULL DEFAULT 0,
  verificacion  TEXT NOT NULL DEFAULT 'autodeclarada',
  url           TEXT NOT NULL DEFAULT '',               -- a dónde manda "seguir en redes"
  activa        BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_misiones_comercio ON misiones(comercio_id);

CREATE TABLE IF NOT EXISTS beneficios (
  id            TEXT PRIMARY KEY,
  comercio_id   TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  nombre        TEXT NOT NULL,
  costo_puntos  INTEGER NOT NULL,
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  intermedio    BOOLEAN NOT NULL DEFAULT FALSE   -- migración 028: no descuenta sellos, una vez por vuelta
);
CREATE INDEX IF NOT EXISTS idx_beneficios_comercio ON beneficios(comercio_id);
CREATE INDEX IF NOT EXISTS idx_beneficios_comercio_costo ON beneficios(comercio_id, costo_puntos);

CREATE TABLE IF NOT EXISTS movimientos_puntos (
  id            BIGSERIAL PRIMARY KEY,
  membresia_id  TEXT NOT NULL REFERENCES membresias(id) ON DELETE CASCADE,
  delta         INTEGER NOT NULL,
  motivo        TEXT NOT NULL,
  mision_id     TEXT REFERENCES misiones(id) ON DELETE SET NULL,
  idem_clave    TEXT NOT NULL UNIQUE,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor         TEXT NOT NULL DEFAULT ''   -- migración 018: quién hizo el movimiento (mail o "código del portal")
);
CREATE INDEX IF NOT EXISTS idx_movimientos_membresia ON movimientos_puntos(membresia_id, creado_en);

-- Migración 018: el libro de puntos no se edita (un error se corrige con un movimiento
-- compensatorio). Solo se bloquea UPDATE; el borrado por cascada de una baja sigue andando.
CREATE OR REPLACE FUNCTION movimientos_puntos_sin_edicion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'movimientos_puntos no se edita: corregí con un movimiento compensatorio (ajuste_manual)';
END
$$;
DROP TRIGGER IF EXISTS trg_movimientos_puntos_sin_edicion ON movimientos_puntos;
CREATE TRIGGER trg_movimientos_puntos_sin_edicion
  BEFORE UPDATE ON movimientos_puntos
  FOR EACH ROW EXECUTE FUNCTION movimientos_puntos_sin_edicion();
CREATE INDEX IF NOT EXISTS idx_movimientos_mision ON movimientos_puntos(membresia_id, mision_id) WHERE mision_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS canjes (
  id            TEXT PRIMARY KEY,
  membresia_id  TEXT NOT NULL REFERENCES membresias(id) ON DELETE CASCADE,
  beneficio_id  TEXT NOT NULL REFERENCES beneficios(id),
  validado      BOOLEAN NOT NULL DEFAULT FALSE,
  validado_en   TIMESTAMPTZ,
  admin_email   TEXT NOT NULL DEFAULT '',
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now(),
  comercio_id   TEXT REFERENCES comercios(id) ON DELETE CASCADE,
  costo_puntos  INTEGER,                       -- precio al momento de validar
  expira_en     TIMESTAMPTZ                    -- el código de caja vence a los 15 min
);
CREATE INDEX IF NOT EXISTS idx_canjes_membresia ON canjes(membresia_id);
CREATE INDEX IF NOT EXISTS idx_canjes_comercio ON canjes(comercio_id, creado_en);

CREATE TABLE IF NOT EXISTS eventos_loyalty (
  id                 BIGSERIAL PRIMARY KEY,
  comercio_id        TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  cliente_final_id   TEXT REFERENCES clientes_finales(id) ON DELETE SET NULL,
  tipo               TEXT NOT NULL,
  ip_hash            TEXT,
  detalle            TEXT NOT NULL DEFAULT '',
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_eventos_loyalty_comercio_fecha ON eventos_loyalty(comercio_id, creado_en);
CREATE INDEX IF NOT EXISTS idx_eventos_loyalty_cooldown ON eventos_loyalty(cliente_final_id, comercio_id, tipo, creado_en);
CREATE INDEX IF NOT EXISTS idx_eventos_loyalty_tipo ON eventos_loyalty(comercio_id, tipo, creado_en);

-- ---------- Menú y links (migración 023) ----------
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

-- Connect: foto por plato (migración 024). Siempre WebP reprocesado por el servidor.
CREATE TABLE IF NOT EXISTS carta_fotos (
  item_id         TEXT PRIMARY KEY REFERENCES carta_items(id) ON DELETE CASCADE,
  comercio_id     TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  datos           BYTEA NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 400000),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_carta_fotos_comercio ON carta_fotos(comercio_id);

-- ---------- Avisos del club (migración 026) ----------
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

-- ---------- Ajustes del club (migración 027) ----------
CREATE TABLE IF NOT EXISTS club_ajustes (
  comercio_id      TEXT PRIMARY KEY REFERENCES comercios(id) ON DELETE CASCADE,
  aviso_sello      BOOLEAN NOT NULL DEFAULT FALSE,
  aviso_extranamos BOOLEAN NOT NULL DEFAULT FALSE,
  campania_codigo  TEXT CHECK (campania_codigo IS NULL OR campania_codigo ~ '^[a-z0-9-]{2,30}$'),
  campania_sellos  INTEGER NOT NULL DEFAULT 0 CHECK (campania_sellos BETWEEN 0 AND 11),
  actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migración 029: en qué local se hizo cada sello o canje (el club es de la marca). Sin FK a propósito: el libro de
-- puntos bloquea los UPDATE y un ON DELETE SET NULL fallaría. Ver db/migrations/029_club_por_local.sql.
ALTER TABLE movimientos_puntos ADD COLUMN IF NOT EXISTS local_id TEXT;
ALTER TABLE canjes             ADD COLUMN IF NOT EXISTS local_id TEXT;
CREATE INDEX IF NOT EXISTS idx_movimientos_local ON movimientos_puntos (local_id, creado_en) WHERE local_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_canjes_local      ON canjes (local_id, validado_en)          WHERE local_id IS NOT NULL;
