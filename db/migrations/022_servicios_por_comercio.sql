-- Servicios por comercio: reseñas, club o los dos.
-- Aditiva y se puede correr dos veces. Todo comercio existente queda con las reseñas
-- (DEFAULT TRUE), así que el portal de los clientes de hoy no cambia.
-- El club ya tenía su propio interruptor (tiene_loyalty, migración 012).

ALTER TABLE comercios ADD COLUMN IF NOT EXISTS tiene_resenas BOOLEAN NOT NULL DEFAULT TRUE;
