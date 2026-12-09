# Google Wallet: de modo prueba a publicado

Hoy el emisor está en **modo demo**: solo las cuentas de Google que sean Admin, Desarrollador o
cuenta de prueba de la consola de Wallet pueden guardar una tarjeta. Para que cualquier cliente pueda
guardarla hay que pedirle a Google el **acceso de publicación**. Esta guía dice qué pide Google, qué
ya cumple el código y qué tiene que hacer una persona en la consola (el pedido lo envía el titular del
emisor, no se puede automatizar).

> Fuentes consultadas por búsqueda web (el dominio de la documentación no estaba accesible desde donde se
> preparó esto, así que **no se leyeron las páginas completas**; releer antes de enviar):
> - Requesting publishing access: <https://developers.google.com/wallet/generic/getting-started/request-publishing-access>
> - Brand guidelines (loyalty): <https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines>
> - LoyaltyClass (REST): <https://developers.google.com/wallet/reference/rest/v1/loyaltyclass>
> - Launch checklist: <https://developers.google.com/wallet/retail/loyalty-cards/test-and-go-live/launch-checklist>

## Qué pide Google (verificado en la documentación)

1. **Perfil de negocio completo** en la consola: datos del negocio y un perfil de pagos (existente o nuevo).
   Sirve para confirmar que la cuenta es de una entidad real.
2. **Al menos una clase de pases creada.** Ya está: la crea el código al guardar la tarjeta del club
   (`lib/wallet/google.ts`, `cuerpoClase`), con `reviewStatus: UNDER_REVIEW`. Google la pasa a `approved`
   por su cuenta; al actualizar una clase ya aprobada hay que seguir mandando `UNDER_REVIEW` (el código lo hace).
3. **Capturas de pantalla de la integración** (cómo se ve la tarjeta en el celular).
4. Apretar el botón de pedir acceso de publicación en la consola. El equipo de Google Wallet revisa el
   emisor y avisa cuando lo aprueba.

**No encontré** en lo que pude leer: cuánto tarda la revisión, motivos de rechazo ni cómo se reenvía un
pedido rechazado. Eso se ve en la propia consola o con el soporte de Google Wallet.

## Qué ya cumple el código

| Punto | Estado |
|---|---|
| Clase de fidelidad con nombre del emisor, nombre del programa y logo | Hecho |
| Color de la tarjeta = el que el dueño elige en el constructor | Hecho (antes era fijo; se corrigió y tiene test) |
| Logo del comercio servido en 660×660 por `/api/loyalty/logo/<id>`, o el de MetricsField si no cargó uno | Hecho |
| Objeto de cada socio con saldo, link "Ver mis puntos" y QR para la caja | Hecho |
| El saldo se refleja solo en la tarjeta guardada | Hecho (probado hasta la base; no con un Wallet real) |

## Antes de enviar el pedido: hay que arreglar o revisar esto

1. **El botón "Guardar en Google Wallet" es de armado propio y la guía de marca de Google lo prohíbe.**
   Dice que hay que usar el botón oficial "Add to Google Wallet" sin alterarlo (ni la tipografía, ni el
   color, ni el radio, ni el relleno), con una altura mínima de 48 dp, y que si hay otros botones en la
   página este tiene que ser igual o más grande. Hoy `app/(loyalty)/l/[codigo]/page.tsx` muestra un botón
   negro propio. **Qué hace falta:** bajar el botón oficial (versión en español) del sitio de marca de Google
   y ponerlo en `public/wallet/`. Después se cambia el `<a>` por la imagen oficial. Es chico, pero conviene
   hacerlo **antes** de mandar las capturas, porque las capturas van a mostrar ese botón.
2. **El logo se recorta en círculo.** Google dice que el logo debe quedar con un margen del 15 % para que
   no se corte, y que el mínimo recomendado para una de las páginas es 660×660 px. Los logos que suben los
   comercios son libres: revisar que el del comercio de prueba se vea bien dentro de un círculo.
3. **Imagen hero (opcional).** Las páginas que encontré se contradicen en el tamaño (1032×812 en una,
   1032×336 con proporción 3:1 o más en otra). Hoy no mandamos hero. Si se suma la tira de sellos
   dentro de la tarjeta, confirmar el tamaño en la página del tipo de pase antes de generarla.
4. **El texto "Puntos".** La tarjeta de Google muestra "Puntos" y el producto habla de "sellos". Con el
   club armado desde el portal (1 punto por visita) son lo mismo, pero conviene unificarlo antes de las
   capturas.

## Paso a paso en la consola (lo hace quien administra el emisor)

> Los nombres exactos de menús pueden variar un poco: se escribieron a partir de la documentación, no de
> mirar la consola.

1. Entrar a la consola de Google Pay y Wallet con la cuenta que administra el emisor.
2. Completar el **perfil de negocio** (nombre, datos del negocio y perfil de pagos).
3. Verificar que la **clase** exista: crear un comercio de prueba con el club activo y guardar su tarjeta
   desde el portal (`Tarjeta del club` → Guardar). Eso crea la clase en Google.
4. Guardar la tarjeta en un Android con una cuenta de prueba y sacar **capturas de pantalla** de:
   - la tarjeta en la lista del Wallet,
   - la tarjeta abierta (frente, con el QR),
   - el dorso o los detalles (con el link "Ver mis puntos y beneficios").
   Usar un comercio con logo propio y con un color distinto del por defecto, para que se vea la personalización.
5. En la consola de Wallet API, pedir el **acceso de publicación** y subir las capturas.
6. Esperar la respuesta de Google. Mientras tanto, el emisor sigue en modo demo y todo lo anterior
   sigue funcionando con las cuentas de prueba.

## Cuando lo aprueben

- Cualquier cliente podrá guardar la tarjeta, no solo las cuentas de prueba.
- Probar con un Gmail que **no** sea de la consola: antes de esto, ese Gmail no podía guardarla.
- Revisar en un Android real: el QR se lee con la cámara del local, el saldo se actualiza solo y
  "Ver mis puntos" abre la tarjeta.
- Mantener las variables `GOOGLE_WALLET_*` cargadas en Producción (ya lo están) y la cuenta de servicio
  con rol de Desarrollador en la consola.

## Qué sigue sin probarse

Nada de esto se probó con un Google Wallet real más allá de la tarjeta de demostración de
`/admin/wallet-prueba` (Google aceptó la clase y el objeto). El QR dentro del pase, el color de fondo
nuevo y el reflejo del saldo en el celular se verifican la primera vez que se guarde una tarjeta de un
comercio real en un Android.
