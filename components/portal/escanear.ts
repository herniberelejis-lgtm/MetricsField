// Pedido de "abrir el escáner" desde cualquier lugar del portal (botón del encabezado, botón
// flotante del celular, Inicio). El escáner vive dentro de la Caja: si esa pantalla todavía no
// está abierta, el pedido queda anotado y lo toma apenas aparece; si ya está, lo toma al instante.

export const EVENTO_ESCANEAR = "portal:escanear";

type ConPedido = Window & { __mfEscanearPendiente?: boolean };

export function pedirEscaneo(): void {
  if (typeof window === "undefined") return;
  (window as ConPedido).__mfEscanearPendiente = true;
  window.dispatchEvent(new CustomEvent(EVENTO_ESCANEAR));
}

/** true una sola vez por pedido: quien lo toma, lo consume. */
export function tomarPedidoDeEscaneo(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as ConPedido;
  const hay = Boolean(w.__mfEscanearPendiente);
  w.__mfEscanearPendiente = false;
  return hay;
}

/** Ícono de visor: cuatro esquinas y una línea al medio. Mismo trazo que el resto de los íconos. */
export const TRAZO_ESCANEAR = "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10";
