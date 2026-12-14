# Loyalty — dónde estamos (15/10/2026)

Este documento es el resumen en limpio de **qué es Loyalty, qué construimos, qué
probamos, qué falta y qué tenés que hacer vos**. Para el diseño completo del
producto (modelo de negocio, antifraude, decisiones) está
`docs/LOYALTY-PRODUCTO-COMPLETO.md`.

## En una frase

El club de beneficios con **Google Wallet** está construido de punta a punta,
revisado por un audit de seguridad y con todos los arreglos hechos, pero
**todavía no está prendido en ningún ambiente**: faltan unos pasos tuyos (base
de datos, variables en Vercel, Google) y una decisión (cómo verificar el
teléfono).

- Código: en el PR #153 hacia `desarrollo`, CI en verde, sin conflictos.
- Producción: no hay nada prendido. Todo está detrás de `LOYALTY_ENABLED` y de un
  interruptor por comercio, así que en producción es código dormido.
- Apple Wallet (iPhone): queda para después, a propósito.

---

## 1. Cómo funciona, desde cada punto de vista

### El cliente final (el que va al local)

1. Toca el cartel NFC o escanea el QR del local (una pieza configurada como
   "Club de beneficios").
2. Cae en `/l/<comercio>`. La primera vez se registra con nombre, celular y
   aceptando el uso de sus datos. Recibe puntos de bienvenida.
3. Se le crea la tarjeta de Google y ve el botón **Guardar en Google Wallet**.
4. En cada visita, el local le suma el sello desde la Caja: un empleado, con su
   cuenta de Google, escanea con la cámara el QR de la tarjeta del socio (o lo busca
   por nombre o celular). Tocar el cartel solo abre la
   tarjeta: no suma nada, porque ese link lo puede abrir cualquiera desde su casa.
5. Puede ganar más puntos con misiones: opinar en Google, seguir al local en
   redes, o invitar a un amigo nuevo (tope de 20 invitaciones).
6. Cuando le alcanza, pide un canje: se genera un código de 6 letras que vence
   a los 15 minutos. Se lo muestra al cajero.
7. En cualquier momento puede borrar su tarjeta y sus datos de ese local con un
   botón.

### El comercio (portal `/portal/<su código>`)

- Pestaña **Club de beneficios**: valida los códigos de canje en caja (los
  puntos se descuentan recién ahí), ve los socios con su saldo y última visita,
  y las métricas de 30 días (visitas, canjes, cuántos tocaron "Guardar en
  Google Wallet").
- El comercio **no** configura el club: lo arma el equipo (para el piloto).

### El equipo (panel `/admin`)

- `/admin/clientes/<id>/loyalty`: prender el club de un comercio, fijar puntos
  de bienvenida y por visita, crear beneficios y misiones. Al guardar, se crea
  o actualiza la clase de Google Wallet con el nombre y el logo del comercio.
- Links NFC/QR: destino nuevo **Club de beneficios**.
- **Liberar un teléfono**: si alguien registró un número que no era suyo, el
  equipo lo busca, ve de quién es la tarjeta y, confirmando, la borra para que
  el dueño real se pueda registrar (queda en la auditoría).
- `/admin/wallet-prueba`: página de diagnóstico de Google Wallet.

---

## 2. Qué construimos

| Pieza | Qué incluye | Estado |
|---|---|---|
| Base de datos | 9 tablas nuevas (socios, tarjetas, puntos, canjes, misiones, consentimientos, eventos…) + columnas nuevas | Hecho. **Falta correrlo en Neon** |
| Registro y tarjeta | Alta con consentimiento versionado (Ley 25.326), puntos de bienvenida, tarjeta de Google al instante | Hecho |
| Visitas | Solo suma un tap real del cartel (token firmado de 15 min) y máximo 1 cada 20 h, controlado en la base | Hecho |
| Misiones | Opinar en Google (premia opinar, nunca la calificación), seguir en redes, referidos | Hecho |
| Canje | Código de 6 letras, vence a los 15 min, se valida en el portal del local | Hecho |
| Panel de admin | Configuración del club, beneficios, misiones, liberar teléfonos | Hecho |
| Portal del comercio | Pestaña con socios, métricas y validación de canjes | Hecho |
| Google Wallet | Clase y tarjetas, saldo que se actualiza solo, logo 660×660 del comercio | Hecho y **probado con una tarjeta real en un Android** |
| Privacidad | Sección "Club de beneficios" en `/privacy#loyalty`, baja con un botón | Hecho. **Falta revisión legal** |
| Pruebas | 133 tests automáticos + 64 casos cruzados contra la app real (preview) y 61 (producción) | Hecho |
| Apple Wallet | El código del pase `.pkpass` está; falta la cuenta de Apple Developer | Pendiente a propósito |

### Reglas que quedaron fijas

- **La base propia es la verdad.** Google Wallet es una copia. Si Google falla,
  los puntos no se pierden: la tarjeta se marca con error y se vuelve a intentar
  cuando el cliente abre su página.
- **Sin desvío de reseñas.** La misión "opinar en Google" manda a todos al mismo
  link público; nunca filtra por calificación.
- **El teléfono no es una contraseña.** Registrar un número que ya existe no te
  da la tarjeta de esa persona (ver sección 5).

---

## 3. Qué probamos y qué no

**Probado**
- Alta completa en un navegador real: formulario → tarjeta con 100 puntos →
  código de canje.
- Una tarjeta real de Google Wallet creada y guardada en un Android de prueba.
- Que un comercio no pueda tocar los canjes, misiones ni socios de otro; que un
  doble canje descuente una sola vez; que un código vencido no sirva; que sumar
  sin tocar el cartel no funcione.
- Dos auditorías de seguridad y las re-verificaciones de los arreglos.

**No probado todavía**
- Nada de esto corrió en producción ni con datos reales.
- iPhone (no hay Apple Wallet todavía; el cliente en iPhone igual ve su tarjeta
  web con los puntos).
- Un comercio real usándolo en caja.
- Google Wallet con clientes que no sean cuentas de prueba. Google aprobó el acceso de
  publicación el 11/12/2026 (ver docs/GOOGLE-WALLET-PUBLICACION.md); falta probarlo con una cuenta común.

---

## 4. Seguridad: hasta dónde llegó el audit

Corrimos de nuevo la skill de Cloudflare (perfil rápido) sobre todo el código,
incluido Loyalty. Todo en un sandbox sin red y con datos ficticios.

- **Resultado:** 6 problemas confirmados (todos de severidad baja), 2 pistas
  que dependen de datos de producción y 1 hueco de cobertura (Loyalty con un
  comercio pausado o dado de baja). Los 3 problemas serios del primer audit ya
  estaban resueltos.
- **Arreglado:** gasto doble de puntos al canjear; carteles reclamables después
  de borrar un cliente; tope de competidores salteable; consultas repetidas y
  pagas a Google; nombre del reseñador publicado en respuestas automáticas;
  tope de intentos del PIN por cartel; cuentas demo de solo lectura en
  producción; ciclo de vida de Loyalty (pausado/baja); varios endurecimientos
  chicos.
- **Cada arreglo tiene una prueba** que falla con el código viejo y pasa con el
  nuevo.
- **Riesgos aceptados:** el link dentro de la tarjeta de Wallet no vence (si
  vence, se rompen los pases ya emitidos); quien se da de baja y se re-registra
  cobra de nuevo los puntos de bienvenida.
- **No cerrado:** el teléfono sin verificar (sección 5).
- El audit fue **rápido**: no garantiza que el resto del sistema esté limpio.

---

## 5. La decisión pendiente: verificar el teléfono

### El problema

Hoy el teléfono es lo que identifica a cada cliente, pero **nadie comprueba que
el número sea suyo**. Si el sistema te dejara "entrar" solo escribiendo el
número, cualquiera podría escribir el de otra persona y ver su tarjeta, sus
puntos y pedir canjes. Por eso, cuando alguien escribe un número que ya tiene
tarjeta, el sistema **no lo deja entrar**: le dice que abra su tarjeta desde
Google Wallet.

Consecuencias:
- Alguien podría registrar el número de otro y dejarlo afuera (hoy lo resuelve
  el equipo desde el panel, a mano).
- Si un cliente cambia de celular o borra los datos del navegador y **no
  guardó la tarjeta en Wallet**, no tiene forma de volver a entrar.

### Dónde exactamente se verificaría

En **dos puntos** del cliente final, siempre en `/l/<comercio>`:

1. **Al registrarse:** después de escribir nombre y celular, antes de crear la
   tarjeta, el cliente recibe un código y lo escribe. Recién ahí se crea.
2. **Al "volver a entrar":** botón "Ya tengo tarjeta" → escribe su celular →
   recibe un código → escribe el código → queda adentro (sesión de 1 año).

Con eso, tu idea ("si ya estás registrado, simplemente hacés login") queda
resuelta bien: nadie entra a una tarjeta sin demostrar que controla ese número.

### Opciones

| Opción | Cómo funciona | Costo | Contras |
|---|---|---|---|
| **A. Código por WhatsApp** | Mandamos un código de 6 dígitos al WhatsApp | Paga por mensaje, hay que contratar un proveedor (WhatsApp Business o similar) y aprobar la plantilla | Setup y costo recurrente. Es lo más natural en Argentina y deja el número **verificado** para promos |
| **B. Código por SMS** | Igual, por SMS | Paga por mensaje (proveedor tipo Twilio) | Más caro y con peor entrega que WhatsApp |
| **C. Entrar con Google** | "Ya tengo tarjeta → Entrar con Google" | Gratis, usamos el login de Google que ya tenemos | La identidad pasa a ser la cuenta de Google; el teléfono queda como dato de contacto **sin verificar** |
| **D. Link por email** | Mandamos un link al email | Gratis con el SMTP que ya existe | Hay que volver el email obligatorio; en el mostrador es más lento |

**Mi recomendación:** para el piloto con 2 o 3 comercios, lo de hoy alcanza
(recuperar con el link de la tarjeta de Wallet + que el equipo libere un
teléfono). Para lanzar de verdad, **A (WhatsApp)** si querés números
verificados para mandar promos, o **C (Google)** si preferís cero costo.
Decime cuál y lo construyo.

---

## 6. Lo que falta — tu lista, paso a paso

Orden sugerido. Los pasos 1 a 4 te dejan probar todo en Preview sin tocar
producción.

### Paso 1 — Base de datos (Neon)

Los cambios de esquema no se aplican solos: hay que correrlos a mano. Las dos
migraciones **solo agregan cosas** (no borran nada) y se pueden correr dos veces
sin problema.

1. Entrá a `console.neon.tech` → proyecto de MetricsField → **SQL Editor**.
   Fijate en qué *branch* de Neon estás: tiene que ser el que usa tu ambiente.
2. Primero chequeá qué falta. Pegá esto y ejecutá:
   ```sql
   SELECT to_regclass('public.programas_loyalty') AS tabla_012,
          (SELECT count(*) FROM information_schema.columns
            WHERE table_name = 'programas_loyalty'
              AND column_name = 'puntos_por_visita') AS col_016;
   ```
   - `tabla_012` vacío (null) → falta la migración 012.
   - `col_016` en 0 → falta la migración 016.
3. En GitHub, rama `claude/repo-context-hi4dov`, abrí
   `db/migrations/012_loyalty_fundaciones.sql`, copiá **todo** el contenido,
   pegalo en el SQL Editor y ejecutá. Después hacé lo mismo con
   `db/migrations/016_loyalty_google.sql` (siempre en ese orden).
4. Si Preview y Producción usan **bases distintas**, repetí en la otra. Para
   saberlo: Vercel → Settings → Environment Variables → `DATABASE_URL` y mirá si
   tiene Production y Preview tildados en la misma variable (no hace falta abrir
   el valor).

### Paso 2 — Dos consultas de solo lectura (producción)

En el mismo SQL Editor, sobre la base de **producción**:

1. **Códigos de portal publicados en el repo.** Ejecutá:
   ```sql
   SELECT id, codigo_acceso, estado FROM comercios
   WHERE codigo_acceso IN ('demo2026','demo2026-g','demo2026-c','bg7k2m4p',
     'rn9x3c5v','cg2h8j6l','ta5q1w9e','vc4r7t2y','gg8u3i6o','en1a5s9d');
   ```
   - Sin filas: perfecto, no hay nada que hacer.
   - Con filas que son **cuentas de ejemplo**: en el panel, abrí el cliente →
     botón **Regenerar código** (o pasalo a estado "baja"). Excepción:
     `demo2026` es el que muestra la landing; ese dejalo, ahora es de solo
     lectura en producción.
   - Con filas que son **clientes reales** (si algún seed se usó de verdad):
     regenerá el código y mandales el link nuevo.
2. **Carteles huérfanos.** Abrí `db/consultas/links-huerfanos.sql`, copiá el
   `SELECT` y ejecutalo. Si sale algo, pasame la lista y lo revisamos antes de
   tocar nada (no borres nada en masa).

### Paso 3 — Variables en Vercel

`vercel.com` → proyecto **metricsfield** → **Settings** → **Environment
Variables**.

1. **Revisá que existan en Production** (solo que estén; no hace falta ver el
   valor): `LOYALTY_PII_KEY`, `LOYALTY_IP_PEPPER`, `UPSTASH_REDIS_REST_URL`,
   `UPSTASH_REDIS_REST_TOKEN`, `NEXT_PUBLIC_BASE_URL`, `TOKEN_ENCRYPTION_KEY`.
   - Si falta `LOYALTY_PII_KEY` o `LOYALTY_IP_PEPPER`, generá cada una con
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
     y cargala. **Sin la primera, Loyalty no abre** (falla cerrado a propósito);
     sin la segunda, en producción no se guarda la IP.
2. **Para probar en Preview:**
   - Editá `LOYALTY_PII_KEY` y `LOYALTY_IP_PEPPER` y tildá también **Preview**.
   - Creá `LOYALTY_ENABLED` con valor `true`, tildando **solo Preview**.
   - Las tres `GOOGLE_WALLET_*` ya están en Preview.
   - Asegurate de que `NEXT_PUBLIC_BASE_URL` **no** esté tildada en Preview: si
     lo está, los links dentro de la tarjeta apuntan a `app.metricsfield.com`,
     donde Loyalty está apagado.
3. Volvé a desplegar el Preview: **Deployments** → el último de la rama →
   **⋯** → **Redeploy**.

### Paso 4 — Probarlo en Preview (unos 15 minutos)

1. Abrí la preview de la rama (el link "Preview" que deja Vercel en el PR #153)
   y entrá a `/admin` con la contraseña compartida.
2. Elegí un cliente de prueba → **Club de beneficios** → tildá el club, poné 100
   de bienvenida y 10 por visita, marcá "activo" → **Guardar**. Debe decir que la
   tarjeta de Google quedó actualizada.
3. Agregá un beneficio ("Café — 50 puntos") y una misión ("Opinar en Google — 20").
4. En **Links NFC/QR** creá o editá un link del cliente con destino **Club de
   beneficios**.
5. Desde tu Android (tu cuenta ya está como cuenta de prueba en la consola de
   Wallet), abrí `/t/<ese-link>`: registrate, guardá la tarjeta en Wallet.
6. Pedí un canje en la tarjeta, copiá el código de 6 letras, entrá al portal de
   ese cliente (`/portal/<su código>`) → pestaña **Club de beneficios** → validá.
   Los puntos tienen que bajar, también en la tarjeta del celular.
7. Probá "Borrar mi tarjeta y mis datos" al final de la tarjeta web.

Nota: la preview está protegida por Vercel, por eso Google no puede leer el logo
ahí y se usa el ícono de MetricsField. En producción se usa el logo del comercio.

### Paso 5 — Google Wallet para clientes reales

Hoy Wallet está en **modo demo**: solo las cuentas de prueba pueden guardar
tarjetas. En `pay.google.com/business/console` → **Google Wallet API**:

1. Completá el **Perfil de Negocio** (razón social, dirección, sitio).
2. Pedí el **acceso de publicación**. Google revisa cómo se ve la tarjeta y
   tarda unos días. (Los nombres exactos de los botones pueden variar.)
3. Mientras tanto, agregá como cuentas de prueba los mails de los dueños de los
   comercios piloto para que puedan probar.
4. Cuando lo aprueben y quieras lanzar: cargá las tres `GOOGLE_WALLET_*` también
   en Production y poné `LOYALTY_ENABLED=true` en Production.

### Paso 6 — Legal

Que alguien con criterio legal revise el texto de `/privacy#loyalty` y el
consentimiento del registro (Ley 25.326, leyenda de la AAIP).

### Paso 7 — Piloto

Elegir 2 o 3 comercios, cargarles logo, beneficios y misiones, y verlos usar el
club en caja. Es lo más importante de todo y no es de código: confirmar que un
dueño real diga "esto lo necesito".

### Paso 8 — Mergear

Cuando el Paso 4 salga bien: mergear el PR #153 a `desarrollo`. A `main` solo
cuando esté todo lo de arriba (migraciones en la base de producción incluidas).

---

## 7. Lo que falta — de código

| Qué | Por qué importa | Depende de |
|---|---|---|
| Verificación del teléfono / "login de nuevo" | Cierra el último problema de seguridad y el caso "cambié de celular" | Tu decisión (sección 5) |
| Apple Wallet (iPhone) | Sin esto, los iPhone no tienen tarjeta en Wallet | Cuenta Apple Developer (~99 USD/año) |
| Actualización automática del pase de Apple | **Hecha, falta probarla en un iPhone real**: sellos y diseño se actualizan solos (ver `docs/APPLE-ACTUALIZACION.md`) | Correr la migración 025 en Neon y borrar/volver a agregar los pases ya guardados |
| Vencimiento / rotación del link de la tarjeta | Hoy no vence | Decisión: hay compromiso con los pases ya emitidos |
| Antifraude nivel 2 (ubicación, etc.) | Solo si el fraude aparece como problema medido | Datos del piloto |
| Modo offline en caja | Solo si algún comercio tiene mala conexión | Qué comercios se elijan |
| Configuración del club desde el portal | Hoy la hace el equipo | Si los comercios lo piden |

---

## 8. Dónde está cada cosa en el código

- Landing del cliente final y sus acciones: `app/(loyalty)/l/[codigo]/`
- Base de datos de Loyalty: `lib/db/loyalty.ts`
- Orquestación con Google Wallet: `lib/loyalty.ts`, `lib/wallet/google.ts`
- Credenciales del cliente final (cookie, tokens): `lib/loyalty-firma.ts`
- Panel de admin: `app/admin/clientes/[id]/loyalty/page.tsx` y las acciones
  `accion…Loyalty` en `app/actions.ts`
- Portal del comercio: `app/portal/[codigo]/_components/PanelLoyalty.tsx` y
  `app/portal/actions.ts`
- Migraciones: `db/migrations/012_loyalty_fundaciones.sql`,
  `016_loyalty_google.sql`
- Pruebas: `test/loyalty-*.test.ts`, `scripts/prueba-permisos.mjs`
- Reporte del audit: en el scratchpad de la sesión,
  `security-audit/MetricsField/run-2/REPORT.md`


---

## Actualización 09/12/2026 — constructor de tarjeta del dueño

Dentro del portal de cada comercio (`/portal/<código>`, pestaña **Tarjeta del club**) el
dueño ahora arma su propia tarjeta sin pasar por el equipo:

- **Imagen:** sube o cambia el logo (PNG/JPG/WEBP hasta 2 MB; el formato se verifica por los
  bytes del archivo), elige color y sello (íconos de línea, sin emojis).
- **Premio:** nombre, cuántos sellos hacen falta (2 a 12) y sellos de regalo al registrarse.
  Modelo: 1 visita = 1 sello = 1 punto. El premio de la meta es el beneficio activo más barato.
- **Vista previa en vivo** de la tarjeta web, con un deslizador para verla con N sellos.
- **Probar:** lista de lo que falta (premio, logo, cartel que lleve al club, Google Wallet,
  Apple Wallet) y el código QR de cada pieza para registrarse como cliente desde el celular.
- Al guardar se actualiza la clase de Google Wallet; si Google falla, queda guardado en la
  base y se avisa.

Sin cambios de esquema nuevos (la migración 017 ya está corrida; ahora también está en
`db/schema.sql`). Los emojis guardados antes se siguen entendiendo.

**Falta para Apple Wallet:** el Pass Type ID y los certificados (variables `APPLE_*`), probar un
pase real en un iPhone y, después, la tira de sellos dentro del pase.


### Seguimiento del club (portal del dueño)

Pestaña **Seguimiento del club** en `/portal/<código>`, solo lectura:

- Métricas del mes (socios, visitas, volvieron, canjes) y "del toque al socio" (toques al cartel,
  registros, toques en Guardar en Wallet).
- Frecuencia de visita, premios más canjeados y visitas por día de la semana.
- **A quiénes contactar:** cerca del premio, en riesgo (venían y no vienen hace más de 30 días),
  nuevos de la semana y mejores clientes (8 o más visitas), con nombre, celular, sellos y si
  aceptaron promociones.

**Avisos a los socios (decisión del dueño, 10/12/2026 — reemplaza la del 09/12, que era "los avisos los hace
el dueño en persona").** Los segmentos siguen sirviendo para que el dueño sepa a quién hablarle, y ahora
además puede mandar un aviso por la Wallet desde la pestaña **Clientes → Avisos**:

- **Apagado por defecto.** Con `LOYALTY_AVISOS_HABILITADOS` sin cargar (o distinta de `true`), la pestaña solo
  explica cómo va a funcionar y el servidor rechaza cualquier envío. Se prende cuando termine la revisión legal
  del texto de consentimiento y de los avisos (Ley 25.326).
- **Solo a quien aceptó promociones.** La base vuelve a mirar el ÚLTIMO consentimiento de cada socio dentro de
  la transacción del envío; lo que calculó la pantalla es una vista previa.
- **Topes hechos por el servidor:** 2 avisos por socio cada 30 días, con 7 días de separación; 2 avisos por
  local por semana; solo de 9:00 a 20:59 (Córdoba). Con candado por local: dos envíos a la vez no se pasan.
- **El texto:** de 8 a 110 letras, sin links, sin MAYÚSCULAS gritadas, sin pedir ni premiar reseñas.
- **Cómo llega:** Apple — el pase lleva un campo "Novedades" con `changeMessage`, y el iPhone muestra el texto
  en la pantalla bloqueada cuando el pase se actualiza (solo los pases que ya se actualizaron después de
  este cambio tienen el campo; el resto lo recibe en su próxima actualización). Google — un mensaje con
  notificación en la tarjeta (`addMessage`, 3 por tarjeta cada 24 hs permitidos por Google; usamos mucho menos).
- **Registro:** `avisos_club` (qué se dijo y a cuántos) y `avisos_envios` (a quién llegó), migración 026. Se
  borran junto con el socio. Cada envío y cada rechazo quedan en `eventos_loyalty`.
- **Lo que NO está hecho:** avisos automáticos (cumpleaños, "te extrañamos", "te falta 1 sello"), programar un
  envío para después, medir cuántos volvieron después de un aviso, y que el socio se dé de baja de las
  promociones sin borrar su tarjeta (hoy solo puede borrarse del club o no aceptar al registrarse).

### Caja (mostrador) y su seguridad

Pestaña **Caja** en `/portal/<código>`: entregar premios en dos pasos (consultar el código, ver de quién
es y confirmar), sumar 1 o 2 sellos por compra con buscador, y ver y deshacer lo de hoy.

Lo que protege la caja:

- **Topes:** hasta 2 sellos por operación, 5 por socio por día y 300 por local por día, verificados
  dentro de la transacción con candados (diez cajeros a la vez no pueden pasarse del tope). Se cuentan
  netos de lo que se deshizo.
- **Canje en dos pasos:** consultar no consume el código; el cajero ve cliente y premio antes de
  entregar. Una captura de la tarjeta no vale: solo vale lo que dice el sistema. El código es de un
  solo uso, de ese local, vence a los 15 minutos y se genera con `crypto.randomInt`.
- **Registro de quién:** cada movimiento guarda el actor (mail con login de Google, o "código del
  portal" si no hay). Los códigos inválidos quedan anotados y, pasado un umbral por hora, la pantalla
  avisa y el canje se frena un rato.
- **Libro de puntos inmutable:** un trigger de la base (migración 018) impide `UPDATE` sobre
  `movimientos_puntos`. Un error se corrige con un ajuste compensatorio; "deshacer" no borra nada.
- **Datos personales:** el buscador devuelve el celular enmascarado (`··· 5592`), con mínimo de 3
  letras o 4 dígitos, comodines de `LIKE` escapados y parámetros siempre enlazados.
- Se eliminó la vía anterior que permitía sumar hasta 500 puntos por operación.

**Migración 018 (hay que correrla a mano en Neon antes de usar la caja):**
`db/migrations/018_loyalty_caja.sql`. Sin ella, sumar sellos y deshacer devuelven un mensaje claro y la
pantalla avisa; validar canjes sigue andando.

**Roles del portal y login obligatorio (migración 021, también a mano en Neon):**
`db/migrations/021_loyalty_roles_portal.sql` agrega `portal_usuarios.rol` (`dueno` o `empleado`).
- La Caja (sumar sellos, validar canjes, deshacer) **no se opera solo con el código del portal**: hace falta
  una cuenta de Google cargada en `portal_usuarios`. Un local sin cuentas cargadas ve el aviso y no puede operar.
- **Dueña/dueño** ve todo (reseñas, Google, carteles, base de clientes, premios, tarjeta y Caja).
- **Empleado** solo ve la Caja. No recibe la base de clientes ni los teléfonos, no cambia carteles ni premios,
  y solo deshace lo que cargó él.
- **La dueña administra su propio equipo** desde la pestaña **Equipo** del portal: suma cuentas de Google
  con su rol, pasa a alguien de empleado a dueña/o y viceversa, y quita cuentas (con confirmación). La
  primera cuenta de cada local la sigue cargando el equipo de MetricsField desde `/admin/clientes/<id>`:
  un portal sin cuentas abre solo con el código, y si ahí se pudiera sumar gente, cualquiera con el código
  se agregaría como dueño.
- Reglas del equipo: tiene que quedar al menos una dueña o un dueño; nadie se quita a sí mismo ni se cambia
  su propio rol (lo hace otra dueña); tope de 15 cuentas; cada cambio queda en la auditoría con el mail de
  quien lo hizo. Quien se quita deja de entrar en el acto, aunque conserve la cookie.
- Sin la 021 el portal sigue andando: todos los que ya estaban en la lista son dueños, y cargar un empleado
  avisa que falta correr la migración.

Prueba: `test/caja.db.test.ts` corre contra un Postgres real (carreras, topes, aislamiento entre
locales, inmutabilidad) y se activa con `TEST_DATABASE_URL`; en el CI común se salta.

**Límites conocidos:** con un único código de portal no se sabe qué persona opera (se resuelve con el
ingreso de Google del equipo); no hay roles todavía (un cajero ve lo mismo que el dueño); el texto legal
de `/privacy#loyalty` sigue sin revisión legal.

## Actualización 09/12/2026 — panel unificado: servicios por comercio

Cada comercio tiene contratados **reseñas, club o los dos**, y el portal se adapta.

- **Dónde se elige:** `/admin/clientes/<id>` → "Servicios contratados" (tres opciones). Solo en la cuenta, no en una sucursal. Queda en la auditoría (`guardar_servicios`).
- **Migración 022 (a mano en Neon):** `db/migrations/022_servicios_por_comercio.sql` agrega `comercios.tiene_resenas` (DEFAULT TRUE). Es aditiva y se puede correr dos veces. Todo cliente existente queda con las reseñas, así que su portal no cambia. Sin la 022 el portal sigue andando igual y el panel del equipo avisa que falta correrla al intentar guardar.
- **Qué ve cada plan:**
  - *Solo reseñas:* el portal de siempre.
  - *Reseñas y club:* "Inicio" (cómo viene cada servicio y qué hacer hoy), el grupo "Club de clientes" (Caja, Clientes, Ofertas, Tarjeta del club, Seguimiento) y el grupo "Reseñas y Google" (resumen, reseñas, conclusiones, calificación, competidores, mes, dispositivos, escaneos).
  - *Solo club:* Inicio con el club, el grupo del club y "Carteles y chips". Los paneles de reseñas no se envían al navegador, ni el botón "Conectar con Google".
- **Red de seguridad:** si el club no está disponible en ese momento (módulo apagado, programa pausado), un comercio "solo club" ve las reseñas: el portal nunca queda vacío.
- **Equipo:** la dueña carga empleados desde "Equipo" del portal, y el equipo de MetricsField desde la misma pantalla del cliente. Un empleado ve solo la Caja, en cualquier plan.
- **Un cliente nuevo con club** arranca con 1 visita = 1 sello y sin sellos de regalo al registrarse (la decisión de la bienvenida sigue abierta).
- **Pruebas:** `test/servicios.test.ts`, `test/portal-nav.test.ts` y casos nuevos en `scripts/prueba-permisos.mjs` (solo club no recibe paneles de reseñas; sin sesión nadie cambia los servicios).

## Misiones y tope de la Caja (diciembre 2026)

- **Panel de misiones** en el portal de la dueña (Mi club → Misiones): crear, pausar y ver cuántos socios
  cumplió cada una. Seguir en Instagram, TikTok, Facebook o YouTube (link validado), traer a un amigo y
  opinar en Google (esta última nace pausada y pide leer el aviso de Google para activarla).
- **El cajero confirma** las que no se comprueban solas, desde la Caja, al buscar o escanear al socio:
  una sola vez por socio, a su nombre, con tope de 100 confirmaciones por día por local. El botón de la
  tarjeta del cliente ya no suma puntos: abre el destino y le pide que le muestre la pantalla al cajero.
- **Tope de sellos de la Caja:** 2 por operación y 5 por socio por día (antes 2; originalmente 3 por
  día). Se subió a 5 porque las misiones suman puntos por otro camino y un cliente activo puede juntar
  varios sellos el mismo día. El tope cuenta solo los sellos por compra de la Caja: lo que dan las
  misiones y los referidos no entra en esa cuenta. La constante es `MAX_SELLOS_SOCIO_DIA` en
  `lib/loyalty-caja.ts`.

## Canje con el QR del socio, registro de premios e historial (diciembre 2026)

Antes, para cobrar un premio el cliente tenía que generar un código de 6 letras. Ahora alcanza con el QR de
su tarjeta (el mismo del pase de Apple y de Google): el cajero lo escanea, ve quién es y entrega el premio.

- **Entrega con el QR:** en la Caja, al escanear o buscar a un socio al que ya le alcanza para un premio,
  aparece "Tiene un premio para entregar". El cajero elige el premio, ve qué se descuenta, confirma, y el
  pase del socio se actualiza solo (Apple y Google). Queda a nombre del cajero. El código de 6 letras sigue
  funcionando como segunda vía.
- **Una sola vez, y la tarjeta vuelve a 0:** el premio se descuenta del saldo adentro de la transacción,
  con el candado del local y el del socio. Con saldo para un premio, diez cajeros a la vez entregan uno.
  Cada operación lleva su identificador: un doble toque o un reintento no descuenta dos veces. Entregar con
  el QR anula los códigos que el cliente tuviera pendientes, así no se cobra por los dos caminos. Si el
  socio tenía de más, lo que sobra queda para el próximo premio.
- **Controles contra trampa:** tope de 2 premios por socio por día y 100 por local (`MAX_CANJES_SOCIO_DIA`
  y `MAX_CANJES_LOCAL_DIA` en `lib/loyalty-caja.ts`), premio y socio siempre del mismo local, premio activo.
- **Aviso al cajero antes de entregar** (`lib/loyalty-canje.ts`): si es el primer premio del socio, cuántos
  canjeó y cuándo fue el último. Pide una casilla de verificación extra si ya se le entregó uno hoy, si el
  último fue hace menos de un día o si la cuenta se registró hace menos de 24 horas.
- **Registro aparte:** "Premios entregados" en la Caja (qué, a quién, cuándo, quién lo entregó y si fue con
  QR o con código). "Compras de hoy" ya no lo mezcla. Un premio no se puede deshacer.
- **Historial por socio** (`lib/loyalty-historial.ts`): cada movimiento con su motivo (compra, misión,
  referido, premio, bienvenida, corrección). El personal lo ve con quién lo cargó ("Ver historial" en la
  Caja); el cliente lo ve en su tarjeta sin datos del personal.

Pruebas: `test/loyalty-canje.test.ts`, `test/loyalty-historial.test.ts`, `test/canje-qr.db.test.ts` (base real:
una sola vez, concurrencia, aislamiento entre locales, topes, inmutabilidad) y casos nuevos en
`scripts/prueba-permisos.mjs`. Sin migraciones.

Lo que no cubre: deshacer un premio entregado por error. Hoy no se puede; si hace falta, lo corrige el equipo
de MetricsField con un ajuste manual que deje constancia.

## La tarjeta se pone verde al ganar (diciembre 2026)

Cuando el socio completa la tarjeta (le alcanza para el premio) la tarjeta pasa a un verde fijo
(`COLOR_PREMIO_LISTO`, `#15803d`, 5:1 de contraste con texto blanco), sea cual sea el color del local. Al
entregar el premio el saldo baja y vuelve sola al color de la marca.

- **Tarjeta web** y **vista previa del constructor** (llevando el control "Probar con" hasta el final).
- **Pase de Apple:** el fondo, las letras y los casilleros cambian de color con el mismo pase que se
  actualiza solo al sumar un sello o entregar un premio.
- **Google Wallet (10/12/2026):** también se pone verde. Google define el color en la clase (una por local)
  y no deja cambiarlo por tarjeta, así que cada local tiene una **clase gemela verde**
  (`<issuer>.<comercio>.premio`, mismo nombre y logo) y la tarjeta del socio se pasa a esa al completar y
  vuelve a la del local al entregar el premio (`colorDePremioEnGoogle` en `lib/loyalty.ts`, en cada
  actualización del saldo). Es best-effort: si Google lo rechaza, la tarjeta queda con el color normal y el
  saldo igual se actualiza. Los locales que ya tenían clase reciben la verde la primera vez que un socio
  completa, o al guardar la tarjeta en el portal. **Falta verlo en un Android real:** `/admin/wallet-prueba`
  ya prueba este camino y avisa si Google lo acepta (la tarjeta de prueba se guarda verde).

La regla vive en `colorDeTarjeta` / `calcularSellos(...).completa` (`lib/loyalty-sellos.ts`) y la usan la
tarjeta web, el pase de Apple y Google: no repitas la condición en otro lado.

## La Caja dividida en dos: sellar y canjear (diciembre 2026)

Antes había un solo escáner: al leer el QR del socio salían los botones de sumar sellos y, más abajo, el premio.
Así el canje no se encontraba. Ahora son **dos pantallas y dos escáneres**, cada una con su botón:

- **Sellar una compra** (azul): escáner o búsqueda; suma 1 o 2 sellos y confirma misiones. Si el socio ya puede
  cobrar un premio, avisa que lo entregue desde "Canjear un premio".
- **Canjear un premio** (verde): escáner o búsqueda; muestra solo el premio, con el aviso de si es el primero o si
  ya canjeó otros, y pide confirmación. Si todavía no le alcanza, dice cuántos sellos tiene. El código de 6 letras
  sigue estando, plegado dentro de la misma pantalla.
- **Arriba del portal** hay dos botones, "Sellar" y "Canjear premio" (en el celular, dos botones flotantes). Cada
  uno abre la Caja y activa solo el escáner que corresponde: un pedido de escaneo lo toma un único escáner.

Quién hace qué sigue igual: solo el personal identificado con Google, a su nombre, con los mismos topes.

**Sobre separar en "dos bases de datos":** ya están separados los registros (los sellos en `movimientos_puntos`, los
premios entregados en `canjes`, cada uno con su pantalla: "Compras de hoy" y "Premios entregados"). Dos **bases**
distintas no: entregar un premio tiene que mirar el saldo y descontarlo en una sola operación; con dos bases no se
puede garantizar, y alguien podría cobrar el mismo saldo dos veces (justo la trampa que se quiere evitar).

## Misiones: pulido (diciembre 2026)

- **Nueva misión "Subir una historia y etiquetarnos"** (Instagram, Facebook o TikTok; YouTube no tiene
  historias). La confirma el cajero mirando la historia en el celular del socio. Es publicidad gratis: cada
  una es un cliente que le muestra el local a sus amigos. A la tarjeta del cliente le dice a quién etiquetar
  ("Subí una historia en Instagram y etiquetá a @lagranferia").
- **Editar una misión:** puntos y link. Antes no se podía y, como se permite una sola misión de cada tipo y
  no se pueden borrar, un valor mal puesto no tenía arreglo. Solo la dueña, solo las de su local; lo ya
  acreditado no cambia (el libro de puntos no se edita) y cada edición queda anotada con quién la hizo.
- **Sellos en vez de puntos:** el panel, la tarjeta del cliente, la Caja y el aviso de confirmación muestran
  lo que suma cada misión en sellos ("+1 sello"), con la equivalencia al escribir el valor.
- **Panel de la dueña con los estilos del portal**, sugerencias de misiones (al elegir una propone el valor de
  un sello), explicación de quién confirma cada tipo y "así la ve tu cliente".
- **Caja:** al confirmar una misión le dice al cajero qué pedirle al socio que muestre (la historia
  publicada, que ya sigue al local, la opinión en Google).
- **Tarjeta del cliente:** cada misión dice la red y el @usuario; el "Hecha" usa un ícono propio en vez de un
  símbolo de texto, para que se vea igual en todos los celulares.

Pruebas: `test/loyalty-misiones.test.ts`, `test/misiones.db.test.ts` (edición, aislamiento entre locales,
historia de punta a punta) y casos nuevos en `scripts/prueba-permisos.mjs`. Sin migraciones: `misiones.tipo`
es texto libre y no hace falta tocar la base.

## Ubicación en el pase y tarjeta de Google con sellos (diciembre 2026)

- **Pase de Apple con ubicación:** si el comercio tiene coordenadas válidas, el iPhone muestra el pase en la
  pantalla bloqueada al pasar cerca del local, con un texto que dice cuánto falta (o que el premio lo espera).
  Lo detecta el propio celular: no recibimos la ubicación de nadie. Probado con base real.
- **Tarjeta de Google con sellos, premio, ubicación y aviso de premio listo:** hecho pero **apagado**
  (`GOOGLE_WALLET_TARJETA_SELLOS=1`), porque no se puede probar contra Google desde el desarrollo. Con la
  variable sin cargar, Google se comporta como siempre; los campos nuevos nunca pueden romper lo que anda.
- Todo el detalle, las dudas que solo se resuelven probando y lo que falta para los avisos a un grupo:
  `docs/WALLET-UBICACION-Y-AVISOS.md`.


## Tope aparte de misiones y deshacer un premio entregado (diciembre 2026)

- **Tope de misiones confirmadas por la Caja:** 2 por socio por día y 100 por local por día
  (`MAX_MISIONES_SOCIO_DIA`, `MAX_MISIONES_LOCAL_DIA` en `lib/loyalty-caja.ts`). Es aparte del tope de
  sellos por compra (5 por socio por día). Con 2 el tope se nota de verdad: el panel ofrece tres misiones que
  confirma la Caja (redes, historia y reseña), y cada una se cobra una sola vez por socio. Solo cuentan las
  que confirmó un cajero; el referido se acredita solo y no entra. Pasa por el mismo candado de la Caja:
  dos cajeros a la vez no se pasan. Un rechazo por tope queda en `eventos_loyalty` (`mision_rechazada`).
- **Deshacer un premio entregado por error:** solo la dueña o el dueño, solo premios de hoy y de su local,
  una sola vez por premio. El libro de puntos sigue siendo de solo `INSERT`: se agrega un movimiento
  compensatorio (`ajuste_manual`, clave `deshacer-premio:<id del canje>`) que devuelve los sellos y queda a
  nombre de quien lo deshizo. Un premio deshecho no cuenta para el tope diario de premios ni para el aviso
  "ya canjeó otros", y el pase de Apple y la tarjeta de Google se actualizan solos. En el historial del
  cliente aparece como "Premio corregido". No hace falta migración: la marca de "deshecho" es la
  existencia de ese movimiento.
- Pruebas: `test/loyalty-caja.test.ts`, `test/loyalty-historial.test.ts`, `test/canje-qr.db.test.ts`
  (una sola vez, otro local, otro día, tope diario, historial) y `test/misiones.db.test.ts` (tope por socio,
  repetir una ya cobrada, dos cajeros a la vez), más seis casos en `scripts/prueba-permisos.mjs`.

## Avisos automáticos, link de campaña, cartel para imprimir y métricas (10/12/2026)

Ideas tomadas de lo que vende la competencia (Loyalz Club). **Migración 027 (a mano en Neon):**
`db/migrations/027_club_ajustes.sql` crea `club_ajustes` (una fila por local). Sin ella el club anda igual:
todo esto queda apagado y el portal avisa al guardar.

- **Aviso después de cada sello** (portal → Avisos → Avisos automáticos): en Google, un mensaje con
  notificación "¡Sumaste un sello! Te faltan 3 para…" o "¡Completaste tu tarjeta!". Es de servicio (no
  promo): no pide el consentimiento de promociones. Uno por socio cada 20 horas como mucho; completar la
  tarjeta avisa siempre. En iPhone ya salía solo (el pase muestra "Tu tarjeta ahora tiene…"). Apagado por
  defecto en cada local. Código: `avisoSelloEnGoogle` en `lib/loyalty.ts`.
- **Te extrañamos**: los lunes a las 9 (va dentro del cron `resumen-semanal`, porque el plan de Vercel limita
  los crons y el diario corre de madrugada), a quienes no vienen hace 31 a 120 días. Es publicidad: necesita
  `LOYALTY_AVISOS_HABILITADOS=true`, solo a quien aceptó promociones, uno cada 60 días como mucho y cuenta
  para los topes por socio de los avisos. No gasta el cupo semanal del dueño (segmento `auto-extranamos`).
  Código: `enviarExtranamosDeTodos` en `lib/loyalty-avisos-envio.ts`.
- **Link de campaña** (portal → Tarjeta del club): `/l/<local>?c=<código>` regala sellos extra al registrarse
  desde un anuncio o volante. Una campaña a la vez, nunca hace nacer la tarjeta completa, una sola vez por
  tarjeta (`idem_clave = campania:<membresía>`), y el portal muestra cuántos se sumaron por esa campaña en 30
  días. Igual que la bienvenida: quien se da de baja y vuelve, cobra de nuevo (riesgo aceptado).
- **Cartel para imprimir**: `/portal/<código>/cartel/<local>` (botón en "Tu link y QR del club"), A4 con el
  logo, la promo en grande ("Juntá 8 sellos y llevate un café"), el QR y los tres pasos. Con `?c=` lleva el
  link de la campaña. Solo dueña/dueño.
- **Seguimiento**: top 10 de clientes por visitas y nuevos contra recurrentes de los últimos 30 días.

Reglas puras y sus tests: `lib/loyalty-automaticos.ts`, `test/loyalty-automaticos.test.ts`. Permisos (empleado y
otro local no cambian ajustes ni ven el cartel): casos nuevos al final de `scripts/prueba-permisos.mjs`.

## Premio intermedio (10/12/2026)

"A los 5 sellos, 20 % off; a los 10, el servicio gratis." Lo arma la dueña o el dueño en el constructor de la
tarjeta (portal → Tarjeta del club → "Premio intermedio", opcional). **Migración 028 (a mano en Neon):**
`db/migrations/028_premio_intermedio.sql` agrega `beneficios.intermedio`. Sin ella el club anda igual y el
constructor avisa al guardar un intermedio.

- **No descuenta sellos.** La tarjeta sigue sumando hacia el premio final; el canje queda con costo 0.
- **Una vez por vuelta de tarjeta:** vuelve a estar disponible recién después de que el socio canjea un premio
  final (no deshecho). Lo controla `canjearPremioCaja` dentro de la transacción, con los mismos candados y topes
  que cualquier premio (cuenta para el tope de 2 premios por socio por día).
- **Solo con el QR**, desde "Canjear un premio" de la Caja: el código de 6 letras no sirve para un intermedio.
- **Nunca es la meta:** `getBeneficios` trae los finales primero, así todo lo que toma `[0]` como premio de la
  tarjeta (web, Apple, Google, Caja, avisos, campaña) sigue tomando el final.
- Deshacerlo (la dueña, el mismo día) no devuelve sellos (no descontó) y lo deja disponible otra vez.
- Tarjeta web: su casillero lleva el regalo y una línea dice a cuántos sellos está. Apple y Google muestran la
  meta final como siempre.

Pruebas: `test/loyalty-panel.test.ts` (la regla del constructor) y casos al final de `scripts/prueba-permisos.mjs`
(no descuenta, no se repite en la vuelta, vuelve después del premio final, no llega sin los sellos).

## Revisión de la Caja y el canje (10/12/2026)

Revisión línea por línea de sumar sellos, confirmar misiones, entregar premios (QR y código), deshacer y buscar
socios. Lo que se arregló:

- **El canje con código de 6 letras no aplicaba el tope del día** (2 premios por socio, 100 por local), que sí
  aplicaba el canje con QR: por ese camino se podían entregar premios sin límite. Ahora `validarCanje` toma el
  mismo candado del local (en el mismo orden que el QR, sin riesgo de traba) y cuenta los mismos topes.
- **Un código de un premio que el dueño pausó se seguía aceptando** durante sus 15 minutos. Ahora se rechaza al
  consultarlo y al validarlo.
- Antes, en esta misma tanda: la tarjeta del socio daba 404 con varios clientes en la misma red (límite por IP).

Lo que se revisó y está bien: candados y orden entre sellar, canjear, misiones y deshacer; idempotencia de cada
operación; aislamiento entre locales; topes de sellos y misiones dentro de la transacción; búsqueda con comodines
escapados y celular enmascarado; empleado que solo deshace lo suyo y no deshace premios.

Riesgo conocido, sin cambiar: quien se da de baja y vuelve a registrarse puede volver a cobrar la bienvenida y las
misiones (las misiones las confirma un cajero, que lo ve). Casos nuevos en `scripts/prueba-permisos.mjs`.
