# Blindaje de chips NFC (anti-reescritura)

**Problema:** un chip sin proteger lo reescribe cualquiera con NFC Tools y desvía el cartel. El servidor no lo puede evitar (si el chip manda a otro dominio, el pedido nunca llega a nosotros). La defensa tiene que estar **en el chip**.

## Dos capas

1. **Clientes que graban solos (hoy, sin app):** NFC Tools → *Leer* (verificar que el link es `app.metricsfield.com/t/<slug>`) → *Otros → Bloquear etiqueta*. Permanente: el chip queda de solo lectura. Como el chip apunta siempre a nuestro link, el destino se sigue cambiando desde el panel. Las pantallas de activación/edición ya lo explican (`components/tap/GrabarChip.tsx`).
2. **Chips grabados por el equipo (contraseña propia):** cada chip NTAG21x recibe una contraseña de escritura derivada de su UID con `CHIP_SECRET` (`lib/chip.ts`). Lectura libre, escritura solo con esa clave. Reversible solo por MetricsField (se puede reescribir el link si hace falta).
   - `POST /api/admin/chip` `{uid, tipo}` (solo sesión de admin, con rate limit y auditoría) devuelve el plan: 4 páginas a escribir en orden (PWD, PACK, ACCESS, AUTH0).
   - AUTHLIM=7: tras 7 claves erróneas el chip deja de aceptar intentos (frena fuerza bruta; sigue legible).
   - Falta el cliente que ejecuta el plan: la app móvil (`react-native-nfc-manager`, comando `PWD_AUTH` 0x1B). Web NFC no puede mandar comandos crudos.

## Antes de producción
- Cargar `CHIP_SECRET` en Vercel (`openssl rand -hex 32`) y **guardarla en un gestor de claves**: si se pierde, los chips blindados no se pueden reescribir.
- **Probar el plan con 2-3 chips de descarte** (leer, escribir sin clave = debe fallar, escribir con clave = debe andar). La configuración se verificó contra el datasheet NTAG21x, no contra un chip físico.
- Los chips **ya entregados y sin bloquear siguen vulnerables** hasta que alguien los bloquee: avisar a los clientes (paso de arriba) o hacerlo en visita.
- Para blindaje total sin contraseñas conviene evaluar NTAG 424 DNA (claves AES por chip y toques firmados).
