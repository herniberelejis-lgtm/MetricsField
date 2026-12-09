-- Loyalty — 018: la Caja deja rastro de QUIÉN hizo cada movimiento, y el libro de
-- puntos pasa a ser inmutable también a nivel base de datos.
-- Va DESPUÉS de 012, 016 y 017. Correr a mano en el SQL Editor de Neon: no se
-- auto-aplica. Es aditivo e idempotente (se puede correr dos veces) y no toca
-- ninguna fila existente.
--
-- actor : quién hizo el movimiento. El mail de la persona que entró con Google, o
--         "código del portal" si no hay login. Las filas viejas quedan en ''.
ALTER TABLE movimientos_puntos ADD COLUMN IF NOT EXISTS actor TEXT NOT NULL DEFAULT '';

-- Inmutabilidad: una fila de movimientos_puntos se inserta y no se edita nunca.
-- Un error se corrige con un movimiento compensatorio (motivo 'ajuste_manual'),
-- no pisando el anterior. Esto frena un UPDATE aunque venga de un bug o de un
-- acceso indebido a la aplicación. El borrado por cascada (baja de un socio,
-- pedido de supresión de datos, Ley 25.326) sigue funcionando: solo se bloquea UPDATE.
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
