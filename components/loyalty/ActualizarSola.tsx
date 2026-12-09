"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// La tarjeta del socio se arma en el servidor y no se mueve sola. Cuando el local le carga un sello en
// la Caja, la pantalla del cliente (que suele quedar abierta en el mostrador) tiene que enterarse sin
// que recargue a mano: se vuelve a pedir al volver a la pestaña o a la app, y cada tanto mientras está
// a la vista. El refresco cada tanto se corta a los 15 minutos para no cargar el servidor con una
// pantalla olvidada; al volver a mirarla se actualiza igual.

const VIDA_DEL_REFRESCO_MS = 15 * 60_000;

export default function ActualizarSola({ intervaloMs = 20_000 }: { intervaloMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refrescar = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refrescar);
    window.addEventListener("focus", refrescar);
    const hasta = Date.now() + VIDA_DEL_REFRESCO_MS;
    const reloj =
      intervaloMs > 0
        ? window.setInterval(() => {
            if (Date.now() > hasta) window.clearInterval(reloj);
            else refrescar();
          }, intervaloMs)
        : undefined;
    return () => {
      document.removeEventListener("visibilitychange", refrescar);
      window.removeEventListener("focus", refrescar);
      if (reloj !== undefined) window.clearInterval(reloj);
    };
  }, [router, intervaloMs]);
  return null;
}
