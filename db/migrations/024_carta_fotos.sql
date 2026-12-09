-- Connect: foto por plato en la carta. Aditiva y se puede correr dos veces.
-- La foto vive en su propia tabla (no en carta_items) para que listar la carta nunca arrastre los
-- bytes de las imágenes. Se borra sola con el plato. Siempre WebP ya reprocesado por el servidor
-- (se decodifica y se vuelve a codificar: lo que llega nunca se guarda tal cual).

CREATE TABLE IF NOT EXISTS carta_fotos (
  item_id         TEXT PRIMARY KEY REFERENCES carta_items(id) ON DELETE CASCADE,
  comercio_id     TEXT NOT NULL REFERENCES comercios(id) ON DELETE CASCADE,
  datos           BYTEA NOT NULL CHECK (octet_length(datos) BETWEEN 1 AND 400000),
  actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_carta_fotos_comercio ON carta_fotos(comercio_id);
