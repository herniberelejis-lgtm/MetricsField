"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionDeshacerPremioPortal, type ResultadoPanel } from "@/app/portal/actions";
import { btnPortalSec } from "@/components/ui";

// Deshacer un premio entregado por error. Solo lo ve la dueña o el dueño y solo para premios de hoy:
// no se borra nada, el servidor agrega un ajuste que devuelve los sellos a la tarjeta.

export default function DeshacerPremio({ codigo, comercioId, canjeId, cliente }: { codigo: string; comercioId: string; canjeId: string; cliente: string }) {
  const router = useRouter();
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState<ResultadoPanel | null>(null);
  const [ocupado, start] = useTransition();

  return (
    <div className="mt-2 text-right">
      {confirmar ? (
        <span className="inline-flex items-center gap-2">
          <span className="text-xs text-slate-600">¿Devolverle los sellos a {cliente}?</span>
          <button
            type="button"
            disabled={ocupado}
            className={btnPortalSec}
            onClick={() =>
              start(async () => {
                const r = await accionDeshacerPremioPortal(codigo, comercioId, canjeId);
                setAviso(r);
                setConfirmar(false);
                if (r.ok) router.refresh();
              })
            }
          >
            {ocupado ? "…" : "Sí, deshacer"}
          </button>
          <button type="button" disabled={ocupado} className="text-xs text-slate-600 underline" onClick={() => setConfirmar(false)}>
            No
          </button>
        </span>
      ) : (
        <button type="button" className={btnPortalSec} onClick={() => setConfirmar(true)}>
          Deshacer
        </button>
      )}
      <div aria-live="polite">
        {aviso && <p className={`mt-1.5 text-xs ${aviso.ok ? "text-[#0B5E40]" : "text-[#8A3F00]"}`}>{aviso.ok ? aviso.mensaje : aviso.error}</p>}
      </div>
    </div>
  );
}
