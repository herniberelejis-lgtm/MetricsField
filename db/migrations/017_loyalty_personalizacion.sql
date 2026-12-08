-- Loyalty — personalización de la tarjeta de cada comercio (color y sello).
-- Va DESPUÉS de 012 y 016. Correr a mano en el SQL Editor de Neon: no se
-- auto-aplica. Es aditivo (ADD COLUMN IF NOT EXISTS), no toca filas
-- existentes y se puede correr dos veces.
--
-- color_marca : color principal de la tarjeta (#rrggbb).
-- icono_sello : emoji que se estampa en cada visita (☕ 🍕 ⭐ …).
ALTER TABLE programas_loyalty ADD COLUMN IF NOT EXISTS color_marca TEXT NOT NULL DEFAULT '#10131a';
ALTER TABLE programas_loyalty ADD COLUMN IF NOT EXISTS icono_sello TEXT NOT NULL DEFAULT '⭐';
