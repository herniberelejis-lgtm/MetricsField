-- Loyalty — 028: premios intermedios ("a los 5 sellos, 20 % off; a los 10, el servicio gratis").
-- Aditiva y repetible. No toca ningún dato existente: todos los premios actuales quedan como finales.
--
-- Un premio intermedio NO descuenta sellos: se entrega una sola vez por vuelta de tarjeta (hasta que el
-- socio canjea un premio final) y lo entrega el local escaneando el QR. Lo arma la dueña o el dueño desde
-- el constructor de la tarjeta. Sin esta migración, el constructor avisa al guardar uno.

ALTER TABLE beneficios ADD COLUMN IF NOT EXISTS intermedio BOOLEAN NOT NULL DEFAULT FALSE;
