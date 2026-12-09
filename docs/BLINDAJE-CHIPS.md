# Blindaje de chips NFC (anti-reescritura)

**Problema:** un chip sin proteger lo reescribe cualquiera con NFC Tools y desvía el cartel. El servidor no lo puede evitar (si el chip manda a otro dominio, el pedido nunca llega a nosotros). La defensa tiene que estar **en el chip**.

## Dos capas

1. **Clientes que graban solos (hoy, sin app):** NFC Tools → *Leer* (verificar que el link es `app.metricsfield.com/t/<slug>`) → *Otros → Bloquear etiqueta*. Permanente: el chip queda de solo lectura. Como el chip apunta siempre a nuestro link, el destino se sigue cambiando desde el panel. Las pantallas de activación/edición ya lo explican (`components/tap/GrabarChip.tsx`).
2. **Chips grabados por el equipo (contraseña propia):** cada chip NTAG21x recibe una contraseña de escritura derivada de su UID con `CHIP_SECRET` (`lib/chip.ts`). Lectura libre, escritura solo con esa clave. Reversible solo por MetricsField (se puede reescribir el link si hace falta).
   - `POST /api/admin/chip` `{uid, tipo}` (solo sesión de admin, con rate limit y auditoría) devuelve `credenciales` (`pwd` de 4 bytes y `pack` de 2, en hex). También devuelve `plan` como referencia, pero **no se debe volcar a ciegas**.
   - **Quien ejecuta el blindaje es `protegerChip` de `lib/chip-protocolo.ts`** (puro: solo `Uint8Array`, se copia tal cual a la app, que le pasa su `transceive`). Lo que hace de más que un volcado fijo:
     - pregunta el modelo al chip (`GET_VERSION`) y **no escribe nada** si no es el que se pidió (las páginas de configuración de cada modelo están en lugares distintos);
     - lee la configuración y cambia solo los bits suyos (el volcado fijo pisaba el byte MIRROR, que en el NTAG215/216 trae de fábrica el bit de modulación fuerte);
     - escribe en orden PWD, PACK, ACCESS y **AUTH0 al final**: si falla antes, el chip queda con escritura libre, no a medias;
     - ante un chip ya protegido hace **un solo** intento de clave (cada fallo lo acerca al bloqueo);
     - `verificarProteccion` (con el chip apoyado de nuevo) comprueba: se lee libre, escribir sin clave se rechaza, la clave lo abre.
   - AUTHLIM=7: tras 7 claves erróneas el chip deja de aceptar claves **para siempre** (frena fuerza bruta). Costo: cualquiera con NFC Tools puede gastar esos 7 intentos a propósito y dejar el chip sin poder reescribirse nunca más. El chip seguiría leyéndose y apuntando a nuestro link (no se puede desviar), pero ni nosotros podríamos cambiarlo. 7 es el máximo que admite el chip; con 0 no hay límite.
   - Está probado contra un **chip simulado** con lo que dice la hoja de datos de NXP (`test/helpers/ntag-simulado.ts`, `test/chip-protocolo.test.ts`), incluyendo sabotajes. **No está probado con un chip físico.**

### Qué falta en la app móvil (no está hecho)

La app (`claude/app-movil`, sin mergear) graba el link con una sesión NDEF (`mobile/src/nfc.ts`, `writeNdefMessage`) y no sabe nada de contraseñas. Para blindar hace falta:
- Una sesión `NfcTech.NfcA` con `nfcAHandler.transceive` (los comandos crudos `0x60`, `0x30`, `0xA2`, `0x1B`). No se puede en la misma sesión que NDEF: hay que prever **dos apoyos**, uno para grabar el link y otro para proteger y verificar.
- Que el equipo se identifique como admin para pedir `POST /api/admin/chip`: hoy la app es del dueño del comercio y no tiene sesión de admin (a propósito: las contraseñas no deben llegar a los dueños).
- Decisión de producto: ¿los chips los blinda solo el equipo (entregados ya grabados y protegidos) o también los dueños que graban solos? Para lo segundo habría que sumar un endpoint que entregue la clave de ese chip a quien demuestre ser dueño del link.

## Antes de producción
- Cargar `CHIP_SECRET` en Vercel (`openssl rand -hex 32`) y **guardarla en un gestor de claves**: si se pierde, los chips blindados no se pueden reescribir.
- **Probar con 2-3 chips de descarte** (nunca con uno entregado a un cliente). Una prueba sin la app, a mano, con NFC Tools (versión gratuita o PRO, dos celulares ayudan):
  1. *Leer*: anotar el tipo (NTAG213/215/216) y el UID. Grabar un link de prueba.
  2. *Otros → Establecer contraseña* con una clave de prueba (no la de producción). Dejar la protección **solo de escritura**.
  3. Con el otro celular o apoyando de nuevo: *Leer* tiene que andar sin clave. *Escribir* sin clave tiene que fallar. *Escribir* con la clave tiene que andar.
  4. Probar fallar la clave varias veces **solo en el último chip de descarte**: a los 7 intentos el chip no vuelve a aceptar claves (es el comportamiento esperado, y es irreversible).
  Eso confirma el comportamiento del chip real. La prueba del código de `protegerChip` contra un chip físico necesita la app.
- Los chips **ya entregados y sin bloquear siguen vulnerables** hasta que alguien los bloquee: avisar a los clientes (paso de arriba) o hacerlo en visita.
- Para blindaje total sin contraseñas conviene evaluar NTAG 424 DNA (claves AES por chip y toques firmados).
