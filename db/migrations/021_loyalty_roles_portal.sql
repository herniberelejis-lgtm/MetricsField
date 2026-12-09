-- Roles del portal: dueña/dueño (ve todo) y empleado (solo opera la Caja).
-- Aditiva y se puede correr dos veces. Las filas que ya existen quedan como
-- 'dueno': nadie pierde acceso a lo que hoy ve.
ALTER TABLE portal_usuarios
  ADD COLUMN IF NOT EXISTS rol TEXT NOT NULL DEFAULT 'dueno';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'portal_usuarios_rol_valido'
  ) THEN
    ALTER TABLE portal_usuarios
      ADD CONSTRAINT portal_usuarios_rol_valido CHECK (rol IN ('dueno', 'empleado'));
  END IF;
END
$$;
