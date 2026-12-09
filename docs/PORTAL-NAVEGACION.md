# Portal del cliente: navegación y Inicio

El portal tenía hasta 20 entradas de menú entre reseñas, club y Connect. Ahora, con club o Connect
contratados, son **ocho como mucho y ninguna con submenú**. Quien tiene solo reseñas conserva su menú de
siempre (un test lo fija).

| Entrada | Pestañas | Solo si el local tiene… |
|---|---|---|
| Inicio | — | club o Connect |
| Caja | — | club |
| Clientes | Clientes · Seguimiento | club |
| Reseñas | Reseñas · Calificación · Competidores · Informe | reseñas |
| Connect | Mi página · Carta | Connect |
| Mi club | Tarjeta · Premios | club |
| Carteles | Piezas · Toques | siempre |
| Equipo | — | dueña o dueño con login de Google |

- **Informe** junta lo que eran Resumen, Conclusiones y Resumen del mes. Esos ids siguen funcionando como link
  (`#mes`, `#resumen`, `#conclusiones`) porque la entrada declara un `alias` hacia el panel nuevo.
- La estructura vive en `construirNav` (`app/portal/[codigo]/_lib.tsx`); las pestañas y los alias los
  resuelve `PortalShell`. El empleado sigue viendo solo la Caja.

## Campana de avisos

Todo lo que pide una acción (reseñas sin responder, clientes en riesgo, página sin publicar, cartel sin armar,
permiso de Google por vencer) está en un desplegable en la barra de arriba, con el número de pendientes. Se
cierra con Escape o con un clic afuera, y en celular ocupa el ancho de la pantalla. Antes eran dos lugares
distintos (un panel "Necesita tu atención" en el costado y "Para hoy" en el medio del Inicio). El empleado no
la ve.

## Inicio

Un héroe oscuro con el pulso de los últimos 30 días y las cifras clave con su mini gráfico, y debajo una
tarjeta por tema: calificación (anillo), del toque al socio (embudo), días fuertes (barras) y Connect.
Todos los gráficos son SVG propio (`components/portal/graficos/`), sin librerías, con hover (cruz y tooltip),
vista como tabla y respeto por "reducir movimiento".

- **Colores:** las tres series (azul, naranja, aqua) salen de la paleta categórica validada con
  `scripts/validate_palette.js` de la guía de gráficos, en su paso claro y su paso oscuro (superficie
  `#151A22`). El color sigue a la serie, nunca a su posición. Una sola escala, jamás dos ejes.
- **Datos:** `getSerieDiaria` (`lib/db/serie.ts`) arma las series de 30 días por día, en hora de Córdoba.
  Cada serie es tolerante: si falta una tabla, queda en ceros y el Inicio se ve igual.
- **Honestidad de los datos:** sin período anterior no se inventa un porcentaje (un guion); las series que
  no existen para el local (por ejemplo Connect sin contratar) no se dibujan.
