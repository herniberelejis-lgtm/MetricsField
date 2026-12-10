# Wallet: ubicación, avisos y cómo hacer andar Google

Qué hay hecho, qué se prende a mano y qué falta. Para cada dato dice de dónde sale.

> **Sobre las fuentes.** En esta sesión no se pudieron abrir las páginas de `developers.google.com`
> (el sitio no resuelve desde el entorno de desarrollo). Lo que dice de Google sale de **resúmenes de
> búsqueda**, no de las páginas completas: releerlas antes de apoyarse en un número o en un nombre de menú.
> Lo de Apple y todo lo que está en el código **sí** está probado.

## 1. Por qué a Luis le da "Este pase solo se usa para realizar pruebas"

El emisor de Google está en **modo demo**. En ese modo solo pueden guardar una tarjeta las cuentas de Google
que sean Admin, Desarrollador o **cuenta de prueba** de la consola de Wallet. No es un error del código.

Hay dos caminos:

| Camino | Para qué | Qué hay que hacer |
|---|---|---|
| **Cuentas de prueba** | Que lo prueben Luis y el equipo, ya | En la consola de Google Pay y Wallet → Google Wallet API → administrar → cuentas de prueba, agregar el Gmail de cada persona. Tiene que ser el mismo Gmail con el que usan la app Google Wallet en el celular. |
| **Acceso de publicación** | Que lo use cualquier cliente | Pedirlo en la misma consola. Google lo revisa. Lo que pide (según los resúmenes): perfil de negocio completo, al menos una clase de tarjeta (ya la crea el código) y capturas de pantalla de la integración. Cuánto tarda y por qué rechaza: no pude verlo. |

Al aprobarse el acceso de publicación, según los resúmenes, también desaparece el cartel "[TEST ONLY]" de las tarjetas.
La guía de pasos y lo que ya cumple el código está en `docs/GOOGLE-WALLET-PUBLICACION.md`.

## 2. Tarjeta de Google con sellos, premio y ubicación (apagada por defecto)

Hoy la tarjeta de Google muestra "Puntos 100" y no una tarjeta de sellos como la de Apple. Hay código para que
muestre **"Sellos 3 / 8"**, el **premio** y cuánto falta, la **ubicación del local** y un **aviso con
notificación** cuando se completa la tarjeta. Está **apagado**: no se puede probar contra Google desde el
desarrollo, y un campo que Google rechace no puede romper lo que hoy anda.

**Cómo está protegido:** (1) con la variable sin cargar, el código se comporta exactamente como antes;
(2) los campos nuevos se mandan **después** de crear la tarjeta de siempre, así que si Google los rechaza la
tarjeta se guarda igual; (3) si rechaza la actualización completa, el código vuelve a la actualización simple
de siempre y deja el error en el registro, sin marcar la tarjeta como rota.

**Cómo probarlo:**
1. Cargá `GOOGLE_WALLET_TARJETA_SELLOS=1` en **Preview** (no en Producción), con **Redeploy**.
2. Entrá a `/admin/wallet-prueba` y tocá "Generar tarjeta de prueba": además de la tarjeta de siempre prueba los
   campos nuevos y dice si Google los aceptó o muestra el mensaje exacto del rechazo. No toca ningún cliente.
3. Con una cuenta de prueba, guardá la tarjeta de un comercio que tenga premio cargado.
4. Mirá la tarjeta en el celular: tiene que decir "Sellos" con el progreso y el premio. Sumá un sello desde la
   Caja y mirá que cambie sola. Al completar la tarjeta tiene que llegar una notificación.
5. Si anda, cargala en Producción. Si algo falla, borrá la variable y todo vuelve a como estaba.

**Dudas que solo se resuelven probando:** si Google acepta `merchantLocations` en una tarjeta de fidelidad
(según los resúmenes, ese es el campo que dispara avisos de cercanía; el campo `locations` no los dispara) y cómo
muestra los módulos de texto.

## 3. Geolocalización: cómo funciona y qué hay hecho

El celular avisa al pasar cerca del local **sin que MetricsField sepa dónde está nadie**: le damos al Wallet la
ubicación del local y es el propio sistema operativo el que decide cuándo mostrar la tarjeta. No pedimos permiso
de ubicación ni guardamos nada de ubicación del cliente. Quien no lo quiere lo apaga desde los ajustes del pase.

- **Apple (hecho y probado):** el pase lleva la ubicación del local y un texto para la pantalla bloqueada
  ("Estás cerca de La Gran Feria. Te faltan 5 sellos." o, si ganó, "¡Tu premio te espera en…!"). Apple admite hasta
  10 ubicaciones por pase (según los resúmenes); acá va una, la del local.
- **Google (apagado, ver punto 2):** hasta 10 ubicaciones por tarjeta. Google decide a qué distancia y cuánto
  tiempo hay que estar para avisar, y **Google escribe el texto** del aviso.
- **De dónde salen las coordenadas:** de la geocodificación de la dirección del comercio (la misma del mapa de
  competencia). Si el comercio no tiene coordenadas, o son inválidas (0,0, fuera de rango), el pase sale sin
  ubicación: una coordenada mala rompería el pase entero, por eso se descarta todo lo dudoso.
- **Lo que falta:** que cada local confirme que su ubicación está bien (hoy es la geocodificación automática) y
  soportar varias sucursales en un mismo pase (hoy cada sucursal es un comercio con su pase).

## 4. Avisos (notificaciones) por Wallet

**Ya funciona, sin migraciones:**
- **Apple:** cada vez que cambia el saldo, el pase se actualiza y el iPhone muestra "Tu tarjeta ahora tiene 3 / 8".
- **Google (apagado, ver punto 2):** un aviso con notificación **una sola vez**, cuando el socio completa la
  tarjeta. Google permite 3 avisos con notificación por tarjeta cada 24 horas (según los resúmenes), y no los
  usamos para otra cosa.

**Avisos a un grupo (hecho el 10/12/2026, apagado hasta la revisión legal):** el dueño elige a quiénes y qué dice
desde Clientes → Avisos. El detalle de cómo funciona, los topes y lo que falta está en `docs/LOYALTY-ESTADO.md`
(sección "Avisos a los socios"). Reglas con las que quedó:

1. **Solo a quien aceptó recibir promociones**, verificado por la base en el momento del envío. Los avisos que no
   son promoción (por ejemplo "completaste la tarjeta") no la necesitan y siguen saliendo solos.
2. **Cada aviso queda registrado** (quién, cuándo, a cuántos) en `avisos_club` y `avisos_envios`.
3. **Topes duros** hechos por el servidor: pocos avisos por socio por mes, pocos por local por semana, solo de día.
4. **No hay envío a mano ni masivo sin tope.** La frecuencia es parte del producto: si molesta, el cliente borra
   el pase y se pierde el canal.
5. **Revisión legal pendiente** del texto de consentimiento y de los avisos antes de mandar el primero (Ley 25.326).
   Hasta entonces `LOYALTY_AVISOS_HABILITADOS` queda sin cargar.

**Qué se puede automatizar sin pedirle nada más al cliente:** "te falta 1 sello" (cuando está por completar),
"te extrañamos" (cuando hace tiempo que no viene), cumpleaños (si el cliente lo cargó). Todos con los topes de arriba.
