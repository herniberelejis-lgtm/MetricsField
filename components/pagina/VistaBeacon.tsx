"use client";

import { useEffect } from "react";

// Avisa que alguien abrió la página. Se hace desde el navegador a propósito: los robots y las
// previsualizaciones de links (WhatsApp, redes) no ejecutan JavaScript y así no suman visitas.
export default function VistaBeacon({ comercioId, origen }: { comercioId: string; origen: string }) {
  useEffect(() => {
    fetch("/api/pagina/visita", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ c: comercioId, s: origen }),
      keepalive: true,
    }).catch(() => {});
  }, [comercioId, origen]);
  return null;
}
