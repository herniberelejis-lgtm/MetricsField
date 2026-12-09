"use client";

import { useState } from "react";
import type { Segmento } from "@/lib/loyalty-seguimiento";
import { haceCuanto } from "@/lib/loyalty-seguimiento";

// Grupos de socios para que el dueño los contacte EN PERSONA. El sistema no
// envía mensajes: acá solo se ve a quién conviene hablarle y por qué. Quien dijo
// que no a las promociones aparece marcado, para no escribirle publicidad.

export default function SegmentosClub({ segmentos, meta }: { segmentos: Segmento[]; meta: number }) {
  const [activo, setActivo] = useState(segmentos.find((s) => s.socios.length > 0)?.id ?? segmentos[0].id);
  const seg = segmentos.find((s) => s.id === activo) ?? segmentos[0];
  const sinPromos = seg.socios.filter((s) => !s.aceptaPromos).length;

  return (
    <div>
      <div role="tablist" aria-label="Grupos de socios" className="flex flex-wrap gap-x-6 gap-y-1 border-b border-[#EEF0F3]">
        {segmentos.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={s.id === activo}
            onClick={() => setActivo(s.id)}
            className={`-mb-px min-h-[44px] border-b-2 py-2 text-sm font-medium ${s.id === activo ? "border-[#1F4E80] text-[#1F4E80]" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {s.titulo} <span className="tabular-nums">({s.socios.length})</span>
          </button>
        ))}
      </div>

      <p className="mt-3 text-xs text-slate-600">{seg.criterio}.</p>

      {seg.socios.length === 0 ? (
        <p className="mt-3 rounded-xl bg-[#F4F7FB] px-4 py-3 text-sm text-slate-700">Por ahora no hay nadie en este grupo.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-600">
                <th className="py-2 pr-3 font-medium">Nombre</th>
                <th className="py-2 pr-3 font-medium">Celular</th>
                <th className="py-2 pr-3 font-medium">Sellos</th>
                <th className="py-2 pr-3 font-medium">Última visita</th>
                <th className="py-2 pr-3 text-right font-medium">Visitas</th>
                <th className="py-2 font-medium">Promociones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0F3]">
              {seg.socios.slice(0, 50).map((s) => (
                <tr key={s.membresiaId}>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">{s.nombre}</td>
                  <td className="py-2.5 pr-3 tabular-nums text-slate-700">{s.telefono}</td>
                  <td className="py-2.5 pr-3 tabular-nums text-slate-700">{meta > 0 ? `${s.sellos} de ${meta}` : "—"}</td>
                  <td className="py-2.5 pr-3 text-slate-700">{haceCuanto(s.diasSinVenir)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{s.visitas}</td>
                  <td className="py-2.5">
                    {s.aceptaPromos ? (
                      <span className="rounded-md bg-[#EAF7F0] px-2 py-0.5 text-[11.5px] font-semibold text-[#0B5E40]">Acepta</span>
                    ) : (
                      <span className="rounded-md bg-[#FFF4E8] px-2 py-0.5 text-[11.5px] font-semibold text-[#8A3F00]">No acepta</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {seg.socios.length > 50 && <p className="mt-2 text-xs text-slate-600">Se muestran los primeros 50 de {seg.socios.length}.</p>}
        </div>
      )}
      {sinPromos > 0 && (
        <p className="mt-3 text-xs text-slate-600">
          {sinPromos === 1 ? "Una persona de esta lista dijo" : `${sinPromos} personas de esta lista dijeron`} que no quieren recibir promociones: no les escribas publicidad.
        </p>
      )}
      <p className="mt-2 text-xs text-slate-600">Nombre y celular los escribe cada cliente y no están verificados.</p>
    </div>
  );
}
