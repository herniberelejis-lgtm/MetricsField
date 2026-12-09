"use client";

import { useState, useTransition } from "react";
import { accionHistorialSocioPortal } from "@/app/portal/actions";
import type { MovimientoVista } from "@/lib/loyalty-historial";
import { btnPortalSec } from "@/components/ui";

// El registro de un socio: cada sello y a qué se debe, con quién lo cargó. Se carga recién al
// tocar "Ver historial" (no al buscar), así buscar a alguien no trae todo su libro.

function cuando(iso: string): string {
  return new Date(iso).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Argentina/Cordoba" });
}

export default function HistorialSocio({ codigo, comercioId, membresiaId, nombre }: { codigo: string; comercioId: string; membresiaId: string; nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<MovimientoVista[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, start] = useTransition();

  function alternar() {
    if (abierto) return setAbierto(false);
    setAbierto(true);
    setError(null);
    start(async () => {
      const r = await accionHistorialSocioPortal(codigo, comercioId, membresiaId);
      if (r.ok) setFilas(r.movimientos);
      else setError(r.error);
    });
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={alternar} disabled={ocupado} className={btnPortalSec} aria-expanded={abierto} aria-label={`Ver el historial de ${nombre}`}>
        {abierto ? "Ocultar historial" : ocupado ? "Cargando…" : "Ver historial"}
      </button>
      {abierto && (
        <div className="mt-3" aria-live="polite">
          {error && <p className="rounded-xl bg-[#FFF4E8] px-4 py-3 text-sm text-[#8A3F00]">{error}</p>}
          {!error && filas && filas.length === 0 && <p className="text-sm text-slate-600">Todavía no tiene movimientos.</p>}
          {!error && filas && filas.length > 0 && (
            <ul className="divide-y divide-[#EEF0F3] rounded-xl border border-[#E4E6EA] bg-white">
              {filas.map((f) => (
                <li key={f.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{f.titulo}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {cuando(f.fecha)}
                      {f.actor ? ` · lo cargó ${f.actor}` : ""}
                    </p>
                  </div>
                  <b className={`shrink-0 text-sm font-semibold tabular-nums ${f.suma ? "text-[#0B5E40]" : "text-slate-700"}`}>{f.cantidad}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
