"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { accionDeshacerPortal, type ResultadoPanel } from "@/app/portal/actions";
import { btnPortalSec } from "@/components/ui";

export type FilaVista = { id: number; hora: string; socio: string; texto: string; actor: string; reversible: boolean; deshecho: boolean; /** Nombre del local donde se hizo (si la marca tiene varios). */ local?: string };

// Lo que pasó hoy en la caja. Una suma por compra se puede deshacer el mismo día:
// no se borra nada, se registra un ajuste que la compensa, con el nombre de quien lo hizo.

export default function CajaMovimientos({ codigo, comercioId, filas }: { codigo: string; comercioId: string; filas: FilaVista[] }) {
  const router = useRouter();
  const [aviso, setAviso] = useState<ResultadoPanel | null>(null);
  const [confirmar, setConfirmar] = useState<number | null>(null);
  const [ocupado, start] = useTransition();

  const conLocal = filas.some((f) => Boolean(f.local));
  if (filas.length === 0) return <p className="rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Todavía no hubo movimientos hoy.</p>;

  return (
    <div>
      <div aria-live="polite">
        {aviso && <p className={`mb-3 rounded-xl px-4 py-3 text-sm ${aviso.ok ? "bg-[#EAF7F0] text-[#0B5E40]" : "bg-[#FFF4E8] text-[#8A3F00]"}`}>{aviso.ok ? aviso.mensaje : aviso.error}</p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-600">
              <th className="py-2 pr-3 font-medium">Hora</th>
              <th className="py-2 pr-3 font-medium">Socio</th>
              <th className="py-2 pr-3 font-medium">Movimiento</th>
              {conLocal && <th className="py-2 pr-3 font-medium">Local</th>}
              <th className="py-2 pr-3 font-medium">Quién</th>
              <th className="py-2 text-right font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF0F3]">
            {filas.map((f) => (
              <tr key={f.id} className={f.deshecho ? "text-slate-500" : ""}>
                <td className="py-2.5 pr-3 tabular-nums text-slate-700">{f.hora}</td>
                <td className="py-2.5 pr-3 font-medium text-slate-900">{f.socio}</td>
                <td className="py-2.5 pr-3 text-slate-700">
                  <span className={f.deshecho ? "line-through" : ""}>{f.texto}</span>
                  {f.deshecho && <span className="ml-2 rounded-md bg-[#EEF0F3] px-2 py-0.5 text-[11.5px] font-semibold text-slate-700">Deshecho</span>}
                </td>
                {conLocal && <td className="py-2.5 pr-3 text-xs text-slate-600">{f.local || "—"}</td>}
                <td className="py-2.5 pr-3 text-xs text-slate-600">{f.actor || "—"}</td>
                <td className="py-2.5 text-right">
                  {f.reversible &&
                    (confirmar === f.id ? (
                      <span className="inline-flex gap-2">
                        <button
                          type="button"
                          disabled={ocupado}
                          className={btnPortalSec}
                          onClick={() =>
                            start(async () => {
                              const r = await accionDeshacerPortal(codigo, comercioId, f.id);
                              setAviso(r);
                              setConfirmar(null);
                              if (r.ok) router.refresh();
                            })
                          }
                        >
                          {ocupado ? "…" : "Sí, deshacer"}
                        </button>
                        <button type="button" disabled={ocupado} className="text-xs text-slate-600 underline" onClick={() => setConfirmar(null)}>
                          No
                        </button>
                      </span>
                    ) : (
                      <button type="button" className={btnPortalSec} onClick={() => setConfirmar(f.id)}>
                        Deshacer
                      </button>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
