# Connect

Tercer servicio de MetricsField, junto a Reseñas y Club. Cada local tiene una página pública
(`/p/<comercio>`) con botones (WhatsApp, Instagram, reservas, mapa, tienda…) y una carta editable,
que la dueña cambia cuando quiere sin reimprimir el cartel. Se contrata por local desde el panel del
equipo, en "Servicios contratados" (`comercios.tiene_pagina`). Sin contratar, nada de esto se ve.

Nace del prototipo de Luis (repo aparte, Supabase). Se reconstruyó adentro de MetricsField para tener
**un solo panel, una sola base y un solo login**; del prototipo se tomó el diseño de producto.

## Qué hay

| Pieza | Dónde |
|---|---|
| Reglas puras (https-only, orígenes, bots, precios) con tests | `lib/pagina.ts`, `test/pagina.test.ts` |
| Acceso a datos (guardado transaccional, estadísticas) | `lib/db/pagina.ts` |
| Sesión pseudónima de la página (cookie `mfp_s`, 30 min) | `lib/pagina-sesion.ts` |
| Página pública | `app/p/[comercio]/page.tsx`, `components/pagina/PaginaPublica.tsx` |
| Clic en un botón (cuenta y redirige) | `app/p/[comercio]/r/[linkId]/route.ts` |
| Visita (la manda el navegador) | `app/api/pagina/visita/route.ts`, `components/pagina/VistaBeacon.tsx` |
| Logo del local | `app/p/[comercio]/logo/route.ts` |
| Editor de la página y de la carta (portal) | `components/pagina/EditorPagina.tsx`, `EditorCarta.tsx` |
| Acciones del portal | `app/portal/actions.ts` (`accionGuardarPaginaPortal`, `accionGuardarCartaPortal`, `accionPublicarPaginaPortal`) |
| Resumen en el Inicio | `app/portal/[codigo]/_components/PanelInicio.tsx` |
| Esquema | `db/migrations/023_pagina_menu_links.sql` (y `db/schema.sql`) |

Un cartel NFC/QR puede apuntar a la página: destino "Connect" en Links NFC/QR. Lleva
`?src=pieza` para que las visitas de los carteles se distingan de las de Instagram o de un QR suelto.

## Reglas que no se rompen

- **Solo https.** El botón guarda una URL `https://…`; `http:`, `javascript:` y compañía se rechazan
  en la acción y también en la base (`CHECK`).
- **Sin redirección abierta.** El clic manda **solo** al destino guardado del botón. El único dato que
  viene de afuera es el id; el destino jamás sale de un parámetro. Y el botón tiene que ser del
  comercio de la ruta: el id de otro local no sirve con la ruta de uno propio.
- **Aislamiento entre locales lo hace el código**, no la base: toda consulta filtra por `comercio_id`
  y las acciones resuelven el comercio con `comercioAutorizado` (rol dueña/dueño, local de ese portal).
- **Editar es solo de la dueña.** Un empleado no recibe el editor ni puede llamar a las acciones.
- **Guardado atómico.** Perfil y botones se guardan en una sola transacción: o queda todo o no cambia
  nada. Un id de botón de otro comercio nunca se pisa.
- **Una página sin publicar no existe** para el público (404): ni se ve, ni suma visitas, ni suma clics.
- **Sin datos personales.** La sesión es un código al azar que vence a los 30 minutos. No se guarda IP,
  ni teléfono, ni cuenta.
- **Los robots no cuentan.** Se filtran por user agent y por los pedidos de precarga (`Sec-Purpose`).
- **El logo se sirve validado:** hay que comprobar que el archivo sea realmente una imagen.

## Fotos de los platos

Cada plato puede tener una foto (migración `024_carta_fotos.sql`, tabla aparte para que listar la carta
no arrastre imágenes). Se sube desde Connect → Carta, sobre un plato ya guardado.

- **Se reprocesa siempre:** el navegador la achica (máx. 1400 px) y el servidor la decodifica, la recorta a
  4:3 (800×600), descarta los metadatos (incluida la ubicación GPS del celular) y la vuelve a guardar como
  WebP. Lo que llega nunca se guarda tal cual, así que un archivo disfrazado de imagen no pasa.
- **Límites:** 900 KB de entrada, 400 KB guardados, 80 fotos por local y 40 subidas cada 10 minutos.
- **Quién:** solo la dueña o el dueño, y solo sobre platos de su local (la consulta filtra por los dos ids).
- **Dónde se ve:** la ruta pública (`/p/<local>/foto/<plato>`) solo sirve páginas publicadas; el editor usa una
  ruta del portal (`/portal/<código>/foto/<local>/<plato>`) con las mismas guardas del portal, para ver las
  fotos antes de publicar.
- **Sin la migración 024:** la carta se ve igual, sin fotos, y subir una foto avisa que falta correrla.

## Qué miden (y qué no)

Visitas, clics por botón, de dónde llegó la persona (Instagram, QR, cartel, directo) y "visitas con
clic" (las que tocaron un botón en los 30 minutos siguientes, con la misma sesión). **Miden interés,
no ventas**: un clic en "WhatsApp" no es un pedido. El portal lo dice así, sin porcentajes inventados.

## Para usarlo

1. Correr `db/migrations/023_pagina_menu_links.sql` en Neon (aditiva, se puede correr dos veces).
   Hasta entonces, prender el servicio devuelve un aviso claro y no se rompe nada.
2. En `/admin/clientes/<id>`, "Servicios contratados": tildar Connect.
3. La dueña entra al portal con Google, arma sus botones y su carta en "Connect" y publica.
4. En Links NFC/QR, crear un link con destino Connect.

## Cómo se probó

- `test/pagina.test.ts` y los casos de navegación en `test/portal-nav.test.ts`.
- `scripts/prueba-permisos.mjs`: la dueña de A no edita la página ni la carta de B, un empleado no
  edita, sin sesión no se guarda ni se publica, un borrador no cuenta visitas ni clics, el clic no
  acepta destinos por parámetro, ni el botón de A sirve con la ruta de B. Se verificó que sacar la
  exigencia de rol dueña pone en rojo el caso del empleado.
- Recorrido en un navegador real sobre un build de producción (37 comprobaciones): editar, publicar,
  visita, recarga, robot, clic con la sesión de la visita, carta, celular a 390 px y empleado.

## Pendiente

- **Fotos de platos:** es un servicio aparte (hay que fotografiar los platos). La estructura de la
  carta ya tiene lugar para sumarlas.
- **Nombre comercial:** "linktree" es marca de otra empresa. En el producto se llama "Connect".
- **Precio:** alinear las hipótesis del prototipo de Luis con los $35.000/mes del servicio completo.
- **Sin pruebas con tráfico real.** Todo lo anterior es con datos de prueba.
