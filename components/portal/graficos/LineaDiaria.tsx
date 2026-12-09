"use client";

import { useState } from "react";
import { PORTAL, niceTicks } from "@/lib/palette";
import Tooltip from "@/components/charts/Tooltip";
import { useAncho } from "@/components/charts/useAncho";
import { fechaCorta } from "./colores";

// Línea diaria de una sola serie, como pide DESIGN.md §4: trazo recto de 2px, relleno del 8%, pocas
// líneas de grilla, eje Y desde 0 con cifras redondas, 4 a 6 fechas en el eje X sin rotar y un tooltip
// simple (fecha y valor). El color es el del dato; nunca se mezclan tonos en un mismo gráfico.
export default function LineaDiaria({ dias, valores, unidad = "" }: { dias: string[]; valores: number[]; unidad?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [W, refAncho] = useAncho(640);
  const H = 220;
  const M = { top: 16, right: 44, bottom: 26, left: 36 };
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const n = valores.length;
  const ticks = niceTicks(Math.max(...valores, 1), 3);
  const maxY = ticks[ticks.length - 1];
  const xAt = (i: number) => M.left + (n > 1 ? (i / (n - 1)) * plotW : plotW / 2);
  const yAt = (v: number) => M.top + plotH - (v / maxY) * plotH;
  const linea = valores.map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`).join(" ");
  const area = `${linea} L ${xAt(n - 1).toFixed(1)} ${yAt(0)} L ${xAt(0).toFixed(1)} ${yAt(0)} Z`;
  const banda = n > 1 ? plotW / (n - 1) : plotW;
  // Entre 4 y 6 fechas, parejas, sin amontonarse.
  const cantidad = W < 420 ? 4 : 6;
  const idxFechas = Array.from({ length: cantidad }, (_, k) => Math.round((k * (n - 1)) / (cantidad - 1)));
  const total = valores.reduce((a, b) => a + b, 0);

  return (
    <div className="relative" ref={refAncho}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Gráfico de línea de los últimos ${n} días. Total: ${total}${unidad}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={yAt(t)} y2={yAt(t)} stroke={t === 0 ? PORTAL.eje : PORTAL.grilla} strokeWidth={1} />
            <text x={M.left - 8} y={yAt(t) + 4} textAnchor="end" fontSize={11} fill={PORTAL.textoSec} style={{ fontVariantNumeric: "tabular-nums" }}>
              {t}
            </text>
          </g>
        ))}
        {idxFechas.map((i, k) => (
          <text key={`${i}-${k}`} x={xAt(i)} y={H - 6} textAnchor={k === 0 ? "start" : k === cantidad - 1 ? "end" : "middle"} fontSize={11} fill={PORTAL.textoSec}>
            {fechaCorta(dias[i])}
          </text>
        ))}
        {hover !== null && <line x1={xAt(hover)} x2={xAt(hover)} y1={M.top} y2={M.top + plotH} stroke={PORTAL.eje} strokeWidth={1} />}
        <path d={area} fill={PORTAL.dato} opacity={0.08} />
        <path d={linea} fill="none" stroke={PORTAL.dato} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && <circle cx={xAt(hover)} cy={yAt(valores[hover])} r={4} fill={PORTAL.dato} stroke="#FFFFFF" strokeWidth={2} />}
        <circle cx={xAt(n - 1)} cy={yAt(valores[n - 1])} r={4} fill={PORTAL.dato} stroke="#FFFFFF" strokeWidth={2} />
        <text x={xAt(n - 1) + 9} y={yAt(valores[n - 1]) + 4} fontSize={12} fontWeight={600} fill={PORTAL.texto} style={{ fontVariantNumeric: "tabular-nums" }}>
          {valores[n - 1]}
        </text>
        {valores.map((v, i) => (
          <rect
            key={dias[i]}
            x={xAt(i) - banda / 2}
            y={M.top}
            width={banda}
            height={plotH}
            fill="transparent"
            tabIndex={0}
            role="button"
            aria-label={`${fechaCorta(dias[i])}: ${v}${unidad}`}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            style={{ outline: "none" }}
          />
        ))}
      </svg>
      {hover !== null && (
        <Tooltip title={fechaCorta(dias[hover])} leftPct={(xAt(hover) / W) * 100} topPct={(yAt(valores[hover]) / H) * 100} rows={[{ label: "", value: `${valores[hover]}${unidad}`, color: PORTAL.dato }]} />
      )}
    </div>
  );
}
