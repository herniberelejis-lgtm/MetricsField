# Pase de Apple Wallet que se actualiza solo

Hasta ahora el pase de Apple era una foto: mostraba el saldo del momento en que
el cliente lo agregó. Desde la migración 025 el pase **se mantiene al día**:
cuando la Caja suma un sello, cambia el premio o el dueño cambia el color o el
logo, el pase en el iPhone se actualiza solo y muestra una notificación
("Tu tarjeta ahora tiene 3 / 8").

## Cómo funciona

1. El cliente toca **Agregar a Apple Wallet**. El pase (`/l/<comercio>/apple`) sale
   con la dirección de nuestro servicio (`webServiceURL`) y un token propio
   (`authenticationToken`).
2. Al agregarlo, el iPhone llama solo a `POST /api/apple/v1/devices/…/registrations/…`
   y queda anotado qué celular tiene qué tarjeta (`apple_dispositivos`, `apple_registros`).
3. Cuando cambia el saldo o el diseño, `lib/wallet/apple-aviso.ts` sube
   `membresias.apple_actualizado_en` y manda un aviso vacío a Apple (APNs) con el
   Pass Type ID como tópico (`lib/wallet/apns.ts`, mismo certificado que firma el pase).
4. El iPhone pregunta qué cambió (`GET …/registrations/<passType>?passesUpdatedSince=`),
   pide el pase nuevo (`GET /api/apple/v1/passes/<passType>/<serial>`) y lo reemplaza.

El pase nuevo lo arma el mismo código que el de la descarga (`lib/wallet/pase-apple.ts`),
así que nunca difieren. Lleva la **tira de sellos** (`lib/wallet/tira.ts`): los
casilleros de la tarjeta web, llenos y vacíos, con el ícono y el color del local.
Si el premio pasa de 12 sellos o no hay premio, el pase muestra puntos y sin tira.

## Qué dispara un aviso

| Cambio | Dónde se engancha |
|---|---|
| Sello sumado, canje validado, referido, deshacer una operación | `reflejarSaldoEnWallet` (`lib/loyalty.ts`), el mismo punto que ya actualizaba Google |
| Color, sello o premio de la tarjeta | `accionGuardarTarjetaPortal`, `accionGuardarBeneficioPortal`, `accionActivarBeneficioPortal` |
| Logo subido o quitado | `accionSubirLogoPortal`, `accionQuitarLogoPortal` y las del panel del equipo |

Todo es **best-effort**: la base ya tiene el dato; si el aviso falla, el pase se
actualiza la próxima vez que el iPhone consulte. Nada de esto frena la Caja ni tira error.

## Seguridad

- Los endpoints no tienen sesión de MetricsField (Apple los llama sola). Lo que los
  protege es el token del pase: `HMAC-SHA256("apple-pase:<serial>")` con `LOYALTY_PII_KEY`.
  El de un pase no sirve para otro, se compara en tiempo constante y sin la clave no se emite ni se valida.
- Registrar, sacar y pedir el pase exigen el token. La lista de "qué cambió" no lo exige
  (así lo define el protocolo de Apple) y solo devuelve números de serie ya registrados para ese celular.
- Todo lo que manda el celular se valida con listas cerradas (serial, id de celular, push token, marca).
  El Pass Type ID tiene que ser el configurado.
- Límite de pedidos por IP, generoso porque los celulares comparten IP de operadora.
- Si el socio borra su tarjeta, sus registros se borran en cascada.

## Qué hay que saber

- **Los pases que ya están en un iPhone no se actualizan**: se emitieron sin servicio.
  Hay que borrarlos de la Wallet y volver a agregarlos **una sola vez**. Los nuevos ya salen bien.
- **El aviso solo funciona contra el APNs de producción de Apple.** En una preview
  (URL de rama) el pase sale sin servicio, a propósito: Apple no puede llegar a una preview protegida.
  En local (http) tampoco hay servicio: Apple exige https.
- **Migración 025** (`db/migrations/025_apple_actualizacion.sql`): hay que correrla a mano
  en Neon. Sin ella el pase se descarga igual, pero no se actualiza solo y cada sello deja una línea de error en el log.
- El tópico del aviso es el Pass Type ID y el certificado es el mismo del pase. Si el aviso
  no llegara, revisar primero que el certificado no esté vencido (dura un año).
- Google Wallet ya se actualizaba solo. La tira de sellos todavía no está en Google.

## Cómo se probó

`test/apple-servicio.test.ts`, `test/wallet-tira.test.ts`, `test/wallet-apple-actualizable.test.ts`
y `test/apns.test.ts` corren siempre (token, validaciones, dibujo, pase firmado y aviso contra un APNs
falso por HTTP/2). `test/apple.db.test.ts` recorre el circuito completo contra Postgres
(`TEST_DATABASE_URL`): registro, lista, 304, token ajeno, sello de la Caja que aparece en el pase,
aviso, celular dado de baja y aislamiento entre comercios. `scripts/prueba-permisos.mjs` verifica
que un anónimo no pueda registrar, bajar ni listar nada.

**No se probó con un iPhone ni contra el APNs real**: eso se hace con el certificado real, en producción.
