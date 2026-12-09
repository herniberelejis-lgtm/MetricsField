"use client";

import { useState } from "react";
import ChartCard from "@/components/charts/ChartCard";
import LineaDiaria from "./LineaDiaria";
import { fechaCorta } from "./colores";

// El gráfico de arriba del Inicio: una sola línea por vez, con una pestaña por cada cosa que el local
// tiene contratada (DESIGN.md §4: "cada métrica es una pestaña del gráfico"). La pestaña elegida se
// marca con una línea de 2px, sin fondos de color.
export type SerieElegible = { id: string; etiqueta: string; titulo: string; valores: number[] };

export default function SerieInicio({ dias, series }: { dias: string[]; series: SerieElegible[] }) {
  const [id, setId] = useState(series[0]?.id);
  const s = series.find((x) => x.id === id) ?? series[0];
  if (!s) return null;
  const total = s.valores.reduce((a, b) => a + b, 0);
  return (
    <ChartCard
      title={s.titulo}
      subtitle={`Últimos ${dias.length} días · ${total.toLocaleString("es-AR")} en total`}
      table={{ head: ["Día", s.etiqueta], rows: dias.map((d, i) => [fechaCorta(d), String(s.valores[i])]) }}
    >
      {series.length > 1 && (
        <div role="tablist" aria-label="Qué mostrar en el gráfico" className="-mt-1 mb-3 flex gap-5 overflow-x-auto border-b border-[#EEF0F3]">
          {series.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={x.id === s.id}
              onClick={() => setId(x.id)}
              className={`min-h-[44px] shrink-0 border-b-2 text-[13px] font-medium ${x.id === s.id ? "border-[#1F4E80] text-slate-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}
            >
              {x.etiqueta}
            </button>
          ))}
        </div>
      )}
      <LineaDiaria dias={dias} valores={s.valores} />
    </ChartCard>
  );
}
