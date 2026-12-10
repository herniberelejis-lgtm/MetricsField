// Pedido de "abrir el escáner" desde cualquier lugar del portal (botón del encabezado, botón
// flotante del celular, Inicio). El escáner vive dentro de la Caja: si esa pantalla todavía no
// está abierta, el pedido queda anotado y lo toma apenas aparece; si ya está, lo toma al instante.

export const EVENTO_ESCANEAR = "portal:escanear";

/** Para qué se escanea: sumar el sello de una compra, o entregar un premio. Son dos pantallas y dos
 * escáneres distintos, así nadie entrega un premio queriendo sellar ni al revés. */
export type ModoEscaneo = "sellar" | "canjear";

type ConPedido = Window & { __mfEscanearPendiente?: ModoEscaneo | null };

export function pedirEscaneo(modo: ModoEscaneo = "sellar"): void {
  if (typeof window === "undefined") return;
  (window as ConPedido).__mfEscanearPendiente = modo;
  window.dispatchEvent(new CustomEvent(EVENTO_ESCANEAR, { detail: modo }));
}

/** true una sola vez por pedido y solo para el escáner del mismo modo: quien lo toma, lo consume. */
export function tomarPedidoDeEscaneo(modo: ModoEscaneo): boolean {
  if (typeof window === "undefined") return false;
  const w = window as ConPedido;
  if (w.__mfEscanearPendiente !== modo) return false;
  w.__mfEscanearPendiente = null;
  return true;
}

/** Ícono de visor: cuatro esquinas y una línea al medio. Mismo trazo que el resto de los íconos. */
export const TRAZO_ESCANEAR = "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10";
